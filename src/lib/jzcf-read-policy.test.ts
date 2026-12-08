import test from 'node:test'
import assert from 'node:assert/strict'
import { runWithMemberDatabase, directMemberDatabaseUrl } from './coin-game-database.server.ts'
import { hourlyApiResponse, hourlyRead } from './hourly-api-cache.server.ts'

test('Jzcf account and settlement select the coin-game database without leaking to other requests', async () => {
  const config = { COIN_GAMES_SUPABASE_DIRECT: '1', SUPABASE_DATABASE_URL: 'postgres://fixture' }
  for (const method of ['GET', 'POST']) {
    assert.equal(await runWithMemberDatabase(new Request('https://test.local/api/jzcf', { method }), async () => {
      await new Promise(resolve => setImmediate(resolve)); return directMemberDatabaseUrl(config)
    }), config.SUPABASE_DATABASE_URL)
  }
  assert.equal(directMemberDatabaseUrl(config), undefined)
  assert.deepEqual(await Promise.all([
    runWithMemberDatabase(new Request('https://test.local/api/jzcf'), async () => { await new Promise(resolve => setImmediate(resolve)); return directMemberDatabaseUrl(config) }),
    runWithMemberDatabase(new Request('https://test.local/api/member'), () => directMemberDatabaseUrl(config)),
  ]), [config.SUPABASE_DATABASE_URL, undefined])
})

test('Jzcf reads cache per session, refresh explicitly, and only successful live transactions invalidate', async () => {
  const cookie = 'ucg999_member=jzcf-policy-' + crypto.randomUUID()
  const req = (query = '', method = 'GET') => new Request('https://test.local/api/jzcf' + query, { method, headers: { cookie }, ...(method === 'POST' ? { body: '{"action":"deposit"}' } : {}) })
  let calls = 0, balance = 100
  const read = (query = '') => hourlyApiResponse(req(query), async () => { calls++; return Response.json({ member: { id: 'a', coinBalance: balance } }) })
  assert.equal(hourlyRead(req()), true); assert.equal(hourlyRead(req('', 'POST')), false)
  await Promise.all([read(), read()]); assert.equal(calls, 1)
  balance = 90; await read(); assert.equal(calls, 1)
  await read('?refresh=1'); assert.equal(calls, 2)
  await hourlyApiResponse(req('', 'POST'), async () => Response.json({ error: 'retry' }, { status: 409 }))
  await read(); assert.equal(calls, 2)
  for (let i = 0; i < 2; i++) await hourlyApiResponse(req('', 'POST'), async () => Response.json({ balance: --balance }))
  assert.equal((await (await read()).json()).member.coinBalance, 88); assert.equal(calls, 3)
  await hourlyApiResponse(new Request('https://test.local/api/jzcf', { headers: { cookie: cookie + '-other' } }), async () => { calls++; return Response.json({ member: null }) })
  assert.equal(calls, 4)
})
