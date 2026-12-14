import { leaderboardDb, memberDb, memberSessionTokenHash, sha256 } from './member-auth.server'

// This endpoint requires a real cookie and session, even in local development.
const recent = new Map<string, { scope: string; until: number }>()
async function account(request: Request, fresh: boolean) {
  const hash = await memberSessionTokenHash(request)
  if (!hash) return null
  const hit = recent.get(hash)
  if (!fresh && hit && hit.until > Date.now()) return hit.scope
  const row = await memberDb().prepare(
    'SELECT m.id FROM member_sessions s JOIN members m ON m.id = s.member_id WHERE s.id = ? AND s.expires_at > CURRENT_TIMESTAMP'
  ).bind(hash).first<{ id: string }>()
  if (!row) { recent.delete(hash); return null }
  const scope = await sha256('mu-v1:' + row.id)
  if (recent.size >= 512) recent.clear()
  recent.set(hash, { scope, until: Date.now() + 15000 })
  return scope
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
  if (!cloud && signal !== (request.method === 'POST')) return fail(405)
  const url = new URL(request.url)
  if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return fail(403)
  if (!cloud && !signal && path !== 'session' && !/^(?:gear\/)?[\w-][\w.-]*\.(?:html|js|css|wasm|data|png|jpg|webp|svg|ico|woff2)$/.test(path)) return fail(404)
  try {
    const preview = import.meta.env.DEV && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
    const scope = (await account(request, cloud || path === 'index.html' || path === 'session'))
      ?? (preview && !cloud ? 'local-preview' : null)
    if (!scope) {
      if (path === 'index.html') {
        const room = url.searchParams.get('room') ?? ''
        headers.set('Location', '/zh-CN/online-games' + (/^\d{6}$/.test(room) ? '?room=' + room : ''))
        return fail(302)
      }
      return fail(401)
    }
    if (cloud) return await cloudSave(request, scope, headers)
    if (path === 'session') return Response.json({ scope }, { headers })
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
      const html = (await res.text()).replace('<script src="profile.js">', '<script>window.muAccount="' + scope + '"</script><script src="profile.js">')
      return new Response(html, { headers })
    }
    return new Response(res.body, { status: res.status, headers })
  } catch {
    return fail(503)
  }
}

type MuSlot = { payload: string; previous: string | null; revision: number; saved_at: string; previous_at: string | null }
let storageReady: Promise<void> | undefined

async function cloudSave(request: Request, scope: string, headers: Headers) {
  const reply = (value: object, status = 200) => Response.json(value, { status, headers })
  if (request.headers.get('x-mu-account') !== scope) return reply({ error: '账号已切换，请重新进入游戏' }, 403)
  const db = leaderboardDb()
  storageReady ??= db.prepare(`CREATE TABLE IF NOT EXISTS member_mu_saves (
    account_scope TEXT PRIMARY KEY, payload TEXT NOT NULL, previous TEXT,
    revision INTEGER NOT NULL, saved_at TEXT NOT NULL, previous_at TEXT
  )`).run().then(() => undefined).catch(error => { storageReady = undefined; throw error })
  await storageReady
  if (request.method === 'GET') {
    const row = await db.prepare('SELECT payload, previous, revision, saved_at, previous_at FROM member_mu_saves WHERE account_scope = ?')
      .bind(scope).first<MuSlot>()
    return reply(row ?? { revision: 0 })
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
        .bind(scope, payload, now).run()
    : await db.prepare(`UPDATE member_mu_saves SET previous=payload, previous_at=saved_at, payload=?, saved_at=?, revision=revision+1
        WHERE account_scope=? AND revision=?`).bind(payload, now, scope, revision).run()
  if (!result.meta.changes) return reply({ error: '其他设备已更新存档，请重新打开账号存档查看' }, 409)
  return reply({ revision: revision + 1, saved_at: now })
}
