import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guardRequestCost } from './request-cost-guard.server.ts'

const base = 'https://ucg999.com'
test('scanner paths are rejected before any rate limiter or database; game assets stay untouched', async () => {
  let calls = 0
  const bindings = { API_IP_LIMIT: { async limit() { calls++; return { success: true } } } }
  for (const path of ['/.env', '/.git/config', '/wp-admin/', '/xmlrpc.php']) assert.equal((await guardRequestCost(new Request(base + path), bindings))?.status, 404)
  for (const path of ['/zh-CN/coin-challenge', '/fc-player/assets/game.nes', '/assets/game.js', '/api/image?url=test']) assert.equal(await guardRequestCost(new Request(base + path), bindings), null)
  assert.equal(calls, 0)
})
test('exhausted API burst returns retry instructions before account lookup', async () => {
  const result = await guardRequestCost(new Request(base + '/api/wanted', { headers: { 'cf-connecting-ip': '192.0.2.1' } }), {
    API_IP_LIMIT: { async limit() { return { success: false } } },
  })
  assert.equal(result?.status, 429)
  assert.equal(result?.headers.get('Retry-After'), '60')
})
test('image proxy abuse is covered by the broad ceiling without using account read quotas', async () => {
  const request = new Request(base + '/api/image?url=test', { headers: { 'cf-connecting-ip': '192.0.2.1' } })
  const response = await guardRequestCost(request, { API_IP_LIMIT: { async limit() { return { success: false } } } })
  assert.equal(response?.status, 429)
})
test('account writes use their generous separate allowance and cookie values are hashed', async () => {
  let writeKey = '', reads = 0, auth = 0
  const headers = { 'cf-connecting-ip': '192.0.2.1', cookie: '__Host-ucg999_member=private-session' }
  assert.equal(await guardRequestCost(new Request(base + '/api/member', { method: 'PUT', headers, body: '{"action":"spend"}' }), {
    API_READ_LIMIT: { async limit() { reads++; return { success: false } } },
    API_WRITE_LIMIT: { async limit({ key }) { writeKey = key; return { success: true } } },
    AUTH_BURST_LIMIT: { async limit() { auth++; return { success: false } } },
  }), null)
  assert.equal(reads, 0); assert.equal(auth, 0)
  assert.match(writeKey, /^[a-f0-9]{64}$/)
  assert.ok(!writeKey.includes('private-session'))
})
test('oversized/chunked JSON is blocked while FC save payloads retain their larger allowance', async () => {
  const large = 'x'.repeat(80_000)
  assert.equal((await guardRequestCost(new Request(base + '/api/wanted', { method: 'POST', body: large }), {}))?.status, 413)
  const save = new Request(base + '/api/fc-save', { method: 'POST', body: large })
  assert.equal(await guardRequestCost(save, {}), null)
  assert.equal((await save.text()).length, 80_000)
  const json = new Request(base + '/api/coin-jackpot', { method: 'POST', body: '{"action":"finish"}' })
  assert.equal(await guardRequestCost(json, {}), null)
  assert.equal(await json.text(), '{"action":"finish"}')
})

test('short microphone uploads have a bounded allowance without enlarging unrelated JSON routes', async () => {
  assert.equal(await guardRequestCost(new Request(base+'/api/ai-companion-transcribe',{method:'POST',body:'x'.repeat(700000)}),{}),null)
  assert.equal((await guardRequestCost(new Request(base+'/api/ai-companion-transcribe',{method:'POST',body:'x'.repeat(1100000)}),{}))?.status,413)
  assert.equal((await guardRequestCost(new Request(base+'/api/ai-companion-voice',{method:'POST',body:'x'.repeat(80000)}),{}))?.status,413)
})
test('cabinet chunks stay IP limited without consuming database read allowance', async () => {
  let calls = 0
  const bindings = {
    API_IP_LIMIT: { async limit() { return { success: ++calls <= 187 } } },
    API_READ_LIMIT: { async limit() { return { success: false } } },
  }
  const get = (path: string) => guardRequestCost(new Request(base + path, { headers: {
    'cf-connecting-ip': '192.0.2.1', cookie: '__Host-ucg999_member=test',
  } }), bindings)
  const chunk = '/api/dcity/data/r2/1234567890abcdef12345678.bin'
  for (let i = 0; i < 186; i++) assert.equal(await get(chunk), null)
  assert.equal((await get('/api/dcity/session'))?.status, 429)
  assert.equal((await get(chunk))?.status, 429)
  assert.equal(calls, 188)
})

test('MU purchase proofs and save limits match their endpoint limits',async()=>{
 for(const [path,max] of [['/api/mu/vip',220000],['/api/mu/save',105000],['/api/wanted',65536]] as const){
  const check=(n:number)=>guardRequestCost(new Request(base+path,{method:'POST',headers:{'content-length':String(n)}}),{})
  assert.equal(await check(max),null)
  assert.equal((await check(max+1))?.status,413)
 }
})
