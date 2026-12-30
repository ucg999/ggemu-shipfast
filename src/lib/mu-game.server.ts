import { injectMuBootstrap } from './mu-bootstrap'
import { MuPresence } from './mu-presence'
import { muAction, muStatus, muWallet, VipError } from './mu-vip.server'
import { leaderboardDb, memberDb, memberSessionTokenHash, sha256 } from './member-auth.server'

// Guest sessions can load the solo game. Only authenticated accounts can signal or sync.
// Require a game page session even when playing anonymously.
const hunts=new Map<string,{scope:string;created:number;last:number;receipt:string;victories?:number[]}>()
const recent = new Map<string, { scope: string; id: string; until: number }>()
const muPresence = new MuPresence()
async function account(request: Request, fresh: boolean) {
  const hash = await memberSessionTokenHash(request)
  if (!hash) return null
  const hit = recent.get(hash)
  if (!fresh && hit && hit.until > Date.now()) return hit
  const row = await memberDb().prepare(
    'SELECT m.id FROM member_sessions s JOIN members m ON m.id = s.member_id WHERE s.id = ? AND s.expires_at > CURRENT_TIMESTAMP'
  ).bind(hash).first<{ id: string }>()
  if (!row) { recent.delete(hash); return null }
  const scope = await sha256('mu-v1:' + row.id)
  if (recent.size >= 512) recent.clear()
  recent.set(hash, { scope, id: row.id, until: Date.now() + 15000 })
  return {scope,id:row.id}
}

export async function serveMu(request: Request, path: string) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN',
  })
  const fail = (status: number) => new Response(null, { status, headers })
  const signal = path === 'signal'
  const cloud = path === 'save'
  if(path==='presence'){
    const url=new URL(request.url)
    if(request.method!=='POST')return fail(405)
    if(request.headers.get('origin')!==url.origin)return fail(403)
    const session=hunts.get(request.headers.get('x-mu-hunt')||'')
    if(!session||session.scope!==request.headers.get('x-mu-account'))return fail(403)
    if(!request.headers.get('content-type')?.startsWith('application/json'))return fail(415)
    if(Number(request.headers.get('content-length'))>128)return fail(413)
    try{
      const text=await request.text();if(text.length>128)return fail(413)
      const body=JSON.parse(text)
      if(typeof body.visitor!=='string'||!/^[a-f0-9-]{36}$/.test(body.visitor))return fail(400)
      const identity=['guest','local-preview'].includes(session.scope)?'guest:'+body.visitor:'member:'+session.scope
      return Response.json({online:muPresence.touch(identity),refreshMs:120000},{headers})
    }catch{return fail(400)}
  }
  if (path === 'heroes') {
    const url = new URL(request.url)
    try {
      const { wildHeroes, wildVersion, wildVictory, defeatWild, recordHero } = await import('./mu-heroes.server')
      if (request.method === 'GET') {
        if(url.searchParams.has('wildVersion'))return Response.json(await wildVersion(leaderboardDb()),{headers})
        const rawMap = url.searchParams.get('map'), rawAfter = url.searchParams.get('after')
        const map = rawMap === null ? undefined : Number(rawMap)
        const after = rawAfter === null ? -1 : Number(rawAfter)
        if ((map !== undefined && ![0,2,3].includes(map)) || !Number.isInteger(after) || after < -1 || after >= 1600) return fail(400)
        return Response.json(url.searchParams.get('wild')==='1' ? await wildHeroes(leaderboardDb(), after) : [], { headers })
      }
      if (request.method !== 'POST' || request.headers.get('origin') !== url.origin) return fail(403)
      const victory=url.searchParams.has('victory')
      if(victory||url.searchParams.has('defeat')){
        if(!request.headers.get('content-type')?.startsWith('application/json')||Number(request.headers.get('content-length'))>256)return fail(400)
        const scope=(await account(request,true))?.scope??(import.meta.env.DEV?'local-preview':'guest')
        const session=hunts.get(request.headers.get('x-mu-hunt')||'')
        if(!session||session.scope!==scope||Date.now()-session.created<3000)return fail(403)
        if(request.headers.get('x-mu-account')!==scope)return fail(403)
        const body=await request.json()
        if(victory){
          const now=Date.now()
          session.victories=(session.victories??[]).filter(t=>now-t<3000)
          if(session.victories.length>=6)return fail(429)
          session.victories.push(now)
          return Response.json(await wildVictory(leaderboardDb(),body),{headers})
        }
        if(session.receipt!==body?.receipt&&Date.now()-session.last<500)return fail(429)
        session.last=Date.now();session.receipt=body?.receipt
        return Response.json(await defeatWild(leaderboardDb(),body),{headers})
      }
      const user = await account(request, true)
      if (!user) return fail(401)
      if (request.headers.get('x-mu-account') !== user.scope) return fail(403)
      if (!request.headers.get('content-type')?.startsWith('application/json')) return fail(415)
      const size = Number(request.headers.get('content-length'))
      // Current character saves are 4860 bytes (6480 Base64 characters).
      // Keep a bounded envelope for names and appearance, including actual body size.
      if (!size || size > 8192) return Response.json({error:'转生存档过大，请刷新游戏后重试'}, {headers,status:413})
      const body = await request.text()
      if (new TextEncoder().encode(body).length > 8192) return Response.json({error:'转生存档过大，请刷新游戏后重试'}, {headers,status:413})
      return Response.json(await recordHero(leaderboardDb(), user.scope, JSON.parse(body)), { headers })
    } catch (e) {
      if (e instanceof VipError) return Response.json({error:e.message}, {headers,status:409})
      return fail(503)
    }
  }
  const vip = path === 'vip'
  if ((vip || cloud) && !['GET','POST'].includes(request.method)) return fail(405)
  if (!vip && !cloud && signal !== (request.method === 'POST')) return fail(405)
  const url = new URL(request.url)
  if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return fail(403)
  if (!vip && !cloud && !signal && path !== 'session' && !/^(?:gear\/)?[\w-][\w.-]*\.(?:html|js|css|wasm|data|png|jpg|webp|svg|ico|woff2)$/.test(path)) return fail(404)
  try {
    const preview = import.meta.env.DEV && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
    const member = vip || cloud || signal || path === 'index.html' || path === 'session' ? await account(request, true) : null
    if (!member && (vip || signal || cloud)) return fail(401)
    const scope = member?.scope ?? (preview ? 'local-preview' : 'guest')
    if (vip && member) {
      if(request.headers.get('x-mu-account')!==scope)return fail(403)
      if(request.method==='GET')return Response.json(await muWallet(leaderboardDb(),memberDb(),member),{headers})
      if(!request.headers.get('content-type')?.startsWith('application/json'))return fail(415)
      const length=Number(request.headers.get('content-length'))
      if(!length||length>220000)return fail(413)
      const text=await request.text()
      if(text.length>220000)return fail(413)
      const body=JSON.parse(text)
      return Response.json(await muAction(leaderboardDb(),memberDb(),member,body),{headers})
    }
    if (cloud) return await cloudSave(request,scope,headers)
    const level=member&&(path==='session'||path==='index.html')?await muStatus(leaderboardDb(),memberDb(),member):{tier:0,expiry:0}
    if (path === 'session') {
      const key=crypto.randomUUID()
      if(hunts.size>=8192)hunts.delete(hunts.keys().next().value!)
      hunts.set(key,{scope,created:Date.now(),last:0,receipt:''})
      return Response.json({scope,...level,huntKey:key},{headers})
    }
    // Only forward game data. The private loopback service never receives website cookies.
    const service = 'http://127.0.0.1:8096'
    const init: RequestInit = { redirect: 'error' }
    if (signal) {
      if (!request.headers.get('content-type')?.startsWith('application/json') || Number(request.headers.get('content-length')) > 26000) return fail(400)
      const body = await request.text()
      if (body.length > 26000 || JSON.parse(body).accountScope !== scope) return fail(403)
      Object.assign(init, { method: 'POST', body, headers: { Origin: service, 'Content-Type': 'application/json' } })
    }
    const res = await fetch(service + '/' + path, init)
    headers.set('Content-Type', res.headers.get('content-type') || 'application/octet-stream')
    if (path === 'index.html' && res.ok) {
      const key=crypto.randomUUID()
      if(hunts.size>=8192)hunts.delete(hunts.keys().next().value!)
      hunts.set(key,{scope,created:Date.now(),last:0,receipt:''})
      const html = injectMuBootstrap(await res.text(), '<script>window.addEventListener(\'beforeunload\',function(e){e.preventDefault();e.returnValue=true});window.muAccount="' + scope + '";window.muHuntKey="' + key + '";window.muMembership=' + JSON.stringify(level) + '</script>')
      const clock = '<script>window.muMemberId=' + JSON.stringify(member?.id ?? null) + '</script><script type="module" src="/shared/mu-member-playtime.js?v=1"></script>'
      return new Response(html.replace('</html>', clock + '</html>'), { headers })
    }
    return new Response(res.body, { status: res.status, headers })
  } catch (error) {
    if(error instanceof VipError)return Response.json({error:error.message},{headers,status:400})
    return fail(503)
  }
}

type MuSlot = { payload: string; previous: string | null; revision: number; saved_at: string; previous_at: string | null }
let storageReady: Promise<void> | undefined

async function cloudSave(request: Request, scope: string, headers: Headers) {
  const reply = (value: object, status = 200) => Response.json(value, { status, headers })
  if (request.headers.get('x-mu-account') !== scope) return reply({ error: '账号已切换，请重新进入游戏' }, 403)
  const db = leaderboardDb()
  const saveScope = new URL(request.url).searchParams.get('realm') === 'pocket' ? scope + ':pocket' : scope
  storageReady ??= db.prepare(`CREATE TABLE IF NOT EXISTS member_mu_saves (
    account_scope TEXT PRIMARY KEY, payload TEXT NOT NULL, previous TEXT,
    revision INTEGER NOT NULL, saved_at TEXT NOT NULL, previous_at TEXT
  )`).run().then(() => undefined).catch(error => { storageReady = undefined; throw error })
  await storageReady
  if (request.method === 'GET') {
    const row = await db.prepare('SELECT payload, previous, revision, saved_at, previous_at FROM member_mu_saves WHERE account_scope = ?')
      .bind(saveScope).first<MuSlot>()
    const cooldown=await db.prepare('SELECT until_ms FROM mu_imports WHERE owner=?').bind(scope).first<{until_ms:number}>()
    return reply({...(row ?? {revision:0}),waitMs:Math.max(0,(cooldown?.until_ms||0)-Date.now())})
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({ error: '请求格式错误' }, 415)
  const reader = request.body?.getReader()
  if (!reader) return reply({ error: '缺少存档' }, 400)
  const decoder = new TextDecoder()
  let text = '', size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > 105000) { await reader.cancel(); return reply({ error: '存档过大' }, 413) }
    text += decoder.decode(value, { stream: true })
  }
  let payload: string, revision: number
  try {
    const data = JSON.parse(text + decoder.decode())
    payload = data.payload
    revision = data.revision
    if (!Number.isSafeInteger(revision) || revision < 0 || typeof payload !== 'string' || payload.length > 100000) throw Error()
    const box = JSON.parse(payload)
    if (box.magic !== 'MUSAV1' || box.version !== 1 || box.encrypted !== true || box.algorithm !== 'AES-GCM-256'
      || typeof box.iv !== 'string' || atob(box.iv).length !== 12 || typeof box.payload !== 'string') throw Error()
    const bytes = Uint8Array.from(atob(box.payload), ch => ch.charCodeAt(0))
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    if (bytes.length < 1000 || Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') !== box.checksum) throw Error()
  } catch { return reply({ error: '存档校验失败，账号存档未更改' }, 400) }
  const now = new Date().toISOString()
  const result = revision === 0
    ? await db.prepare('INSERT INTO member_mu_saves (account_scope,payload,revision,saved_at) VALUES (?,?,1,?) ON CONFLICT(account_scope) DO NOTHING')
        .bind(saveScope, payload, now).run()
    : await db.prepare(`UPDATE member_mu_saves SET previous=payload, previous_at=saved_at, payload=?, saved_at=?, revision=revision+1
        WHERE account_scope=? AND revision=?`).bind(payload, now, saveScope, revision).run()
  if (!result.meta.changes) return reply({ error: '其他设备已更新存档，请重新打开账号存档查看' }, 409)
  return reply({ revision: revision + 1, saved_at: now })
}
