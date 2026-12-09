import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

test('email authentication and first-registration coin invitations use the original member session and one-time codes', async () => {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const dir = mkdtempSync(join(tmpdir(), 'ggemu-email-auth-'))
  const filename = join(dir, 'auth.sqlite')
  process.env.TEST_DB_PATH = filename
  process.env.VPS_ENV = 'test'
  const fixture = new DatabaseSync(filename)
  for (const file of ['0002_create_members','0009_member_password_recovery','0012_member_player_numbers','0036_member_invitation_registrations','0042_member_invitation_exchanges','0051_unique_member_login_email']) {
    fixture.exec(readFileSync(join(root, 'migrations', file+'.sql'), 'utf8'))
  }
  fixture.prepare('INSERT INTO member_number_sequence(id) VALUES(100)').run()
  const envUrl = pathToFileURL(join(root,'scripts/vps/environment.ts')).href
  const code = 'UCG-TESTX-ABCDE'
  const hash = createHash('sha256').update(code).digest('hex')
  const hooks = registerHooks({
    resolve(id, ctx, next) {
      if (id === '@tanstack/react-router') return {url:'data:text/javascript,export const createFileRoute=()=>route=>route',shortCircuit:true}
      if (id === 'cloudflare:workers') return {url:'data:text/javascript,'+encodeURIComponent(
        'import {env as testEnv} from '+JSON.stringify(envUrl)+';export const env={...testEnv,RESEND_API_KEY:"isolated-test",MEMBER_RECOVERY_FROM:"test@example.invalid"}'),shortCircuit:true}
      if (id.endsWith('member-invitation-codes.server')) return {url:'data:text/javascript,export const MEMBER_INVITATION_CODE_HASHES=new Set(["'+hash+'"])',shortCircuit:true}
      if (id.startsWith('#/')) id=pathToFileURL(join(root,'src',id.slice(2))).href
      if (id.startsWith('.') || id.startsWith('file:')) {
        const url=new URL(id,ctx.parentURL)
        if(!existsSync(fileURLToPath(url)) && existsSync(fileURLToPath(url)+'.ts')) id=url.href+'.ts'
      }
      return next(id,ctx)
    },
    load(url,ctx,next) {
      if(url.endsWith('/member-auth.server.ts'))return {format:'module-typescript',source:readFileSync(fileURLToPath(url),'utf8').replaceAll('import.meta.env.DEV','false'),shortCircuit:true}
      return next(url,ctx)
    },
  })
  const originalFetch=globalThis.fetch
  const mailbox=new Map<string,string>()
  globalThis.fetch=async (input,init)=>{
    assert.equal(String(input),'https://api.resend.com/emails')
    const mail=JSON.parse(String(init?.body));mailbox.set(mail.to[0],mail.text.match(/\d{6}$/)[0])
    return Response.json({id:'fixture'})
  }
  try {
    const {Route}=await import('../routes/api.member.ts')
    const url='https://auth-fixture.invalid/api/member'
    let client=0
    const post=(action:string,body:Record<string,unknown>,cookie='')=>Route.server.handlers.POST({request:new Request(url,{method:'POST',headers:{origin:new URL(url).origin,cookie,'cf-connecting-ip':'fixture-'+ ++client},body:JSON.stringify({action,...body})})})
    const email='new@example.invalid'
    assert.equal((await post('email-code-send',{email})).status,200)
    const otp=mailbox.get(email)
    assert.ok(otp)
    assert.equal((await post('email-code-send',{email})).status,429)
    const login=(more={})=>post('email-code-login',{email,emailCode:otp,...more})
    assert.equal((await login({emailCode:otp==='000000'?'111111':'000000'})).status,401)
    const awaiting=await (await login()).json();assert.equal(awaiting.needsInvitation,true)
    const requestId=randomUUID()
    fixture.prepare('DELETE FROM member_invitation_code_pool').run()
    fixture.prepare('INSERT INTO member_invitation_code_pool(invitation_hash,invitation_code) VALUES(?,?)').run(hash,code)
    assert.equal((await post('reserve-invitation',{email,requestId,ticket:'wrong'})).status,403)
    const receipt=await (await post('reserve-invitation',{email,requestId,ticket:awaiting.exchangeTicket})).json()
    assert.equal(receipt.price,100);assert.equal(receipt.active,false)
    assert.equal((await login({invitationCode:code})).status,409)
    assert.equal((await (await post('activate-invitation',{requestId})).json()).active,true)
    const registered=await login({invitationCode:code})
    assert.equal(registered.status,201,registered.ok?'':await registered.clone().text())
    const data=await registered.json();assert.ok(registered.headers.get('set-cookie')?.includes('HttpOnly'))
    assert.equal((await login({invitationCode:code})).status,401)
    fixture.prepare('UPDATE members SET coin_balance=321 WHERE id=?').run(data.member.id)
    assert.equal((await post('email-code-send',{email:email.toUpperCase()})).status,200)
    const again=()=>post('email-code-login',{email,emailCode:mailbox.get(email)})
    const parallel=await Promise.all([again(),again()])
    assert.deepEqual(parallel.map(x=>x.status).sort(),[200,401])
    const old=await parallel.find(x=>x.status===200)!.json()
    assert.equal(old.member.id,data.member.id);assert.equal(old.member.coinBalance,321)
    assert.equal(fixture.prepare('SELECT COUNT(*) n FROM member_invitation_registrations').get()?.n,1)
    const pendingEmail='unverified@example.invalid'
    fixture.prepare('UPDATE member_recovery_emails SET pending_email=? WHERE member_id=?').run(pendingEmail,old.member.id)
    await post('email-code-send',{email:pendingEmail})
    const fresh=await post('email-code-login',{email:pendingEmail,emailCode:mailbox.get(pendingEmail)})
    assert.equal((await fresh.json()).needsInvitation,true);assert.equal(fresh.headers.get('set-cookie'),null)

    const { hashPassword } = await import('./member-auth.server.ts')
    const password = 'legacy-pass'
    const credentials = await hashPassword(password)
    fixture.prepare('INSERT INTO members(id, username, display_name, player_number, coin_balance, password_hash, password_salt, password_iterations) VALUES(?,?,?,?,?,?,?,?)')
      .run('legacy-id', 'legacy_user', '老玩家', 777, 234, credentials.hash, credentials.salt, credentials.iterations)
    const passwordLogin = () => post('login', { username: 'legacy_user', password })
    const signedIn = await passwordLogin()
    assert.equal((await signedIn.json()).suggestEmailBinding, true)
    const cookie = signedIn.headers.get('set-cookie')!.split(';')[0]
    const address = 'legacy@example.invalid'
    const binding = { currentPassword: password, email: address }
    assert.equal((await post('email-bind-send', { ...binding, email: '  '+email.toUpperCase()+'  ' }, cookie)).status, 409)
    assert.throws(() => fixture.prepare('INSERT INTO member_recovery_emails(member_id,email) VALUES(?,?)')
      .run('legacy-id',' '+email.toUpperCase()+' '), /UNIQUE/)
    assert.equal((await post('email-bind-send', binding, cookie)).status, 200)
    assert.equal((await (await passwordLogin()).json()).suggestEmailBinding, true)
    assert.equal((await post('email-bind-confirm', { ...binding, code: mailbox.get(address) }, cookie)).status, 200)
    assert.equal((await post('email-bind-send', { ...binding, email: 'replacement@example.invalid' }, cookie)).status, 409)
    assert.equal((await (await passwordLogin()).json()).suggestEmailBinding, false)
    assert.equal((await post('email-code-send', { email: address })).status, 200)
    const returning = await post('email-code-login', { email: address, emailCode: mailbox.get(address) })
    assert.equal(returning.status, 200)
    const { member: original } = await returning.json()
    assert.equal(original.id, 'legacy-id')
    assert.equal(original.coinBalance, 234)
  } finally {globalThis.fetch=originalFetch;hooks.deregister();fixture.close()}
})
