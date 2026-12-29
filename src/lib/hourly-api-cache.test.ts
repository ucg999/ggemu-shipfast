import test from 'node:test'
import assert from 'node:assert/strict'
import { hourlyApiResponse, hourlyRead } from './hourly-api-cache.server.ts'

const req = (name: string, cookie = '', init: RequestInit = {}) => new Request('https://test.local/api/' + name, { ...init, headers: { cookie, ...init.headers } })
const value = async (response: Response) => response.json() as Promise<any>

test('hourly snapshots coalesce readers, expire at one hour and isolate sessions and query parameters', async () => {
  const now = Date.now; let clock = now(); Date.now = () => clock
  try {
    let calls = 0
    const load = async () => Response.json({ reads: ++calls, serverNow: Date.now() })
    const a = req('member', 'ucg999_member=cache-a')
    const results = await Promise.all([hourlyApiResponse(a, load), hourlyApiResponse(a, load)])
    assert.deepEqual(await value(results[0]), await value(results[1])); assert.equal(calls, 1)
    clock += 3_599_000
    assert.equal((await value(await hourlyApiResponse(a, load))).reads, 1)
    assert.equal((await value(await hourlyApiResponse(a, load))).serverNow, clock)
    await hourlyApiResponse(req('member', 'ucg999_member=cache-b'), load); assert.equal(calls, 2)
    await hourlyApiResponse(req('raiden?game=a&visits=1'), load)
    await hourlyApiResponse(req('raiden?game=b&visits=1'), load); assert.equal(calls, 4)
    clock += 1001
    assert.equal((await value(await hourlyApiResponse(a, load))).reads, 5)
  } finally { Date.now = now }
})

test('manual refresh replaces the normal cache and an older pending read cannot overwrite it', async () => {
  const a = req('member', 'ucg999_member=manual-a')
  let release!: () => void
  const old = hourlyApiResponse(a, () => new Promise(resolve => { release = () => resolve(Response.json({ value: 'old' })) }))
  while (!release) await new Promise(resolve => setImmediate(resolve))
  assert.equal((await value(await hourlyApiResponse(req('member?refresh=1', 'ucg999_member=manual-a'), async () => Response.json({ value: 'new' })))).value, 'new')
  release(); await old
  assert.equal((await value(await hourlyApiResponse(a, async () => assert.fail('unexpected reload')))).value, 'new')
})

test('transactions always run live and invalidate private reads, while heart writes keep hourly snapshots', async () => {
  const cookie = 'ucg999_member=write-a'; let balance = 10
  const read = () => hourlyApiResponse(req('member', cookie), async () => Response.json({ balance }))
  assert.equal((await value(await read())).balance, 10)
  await hourlyApiResponse(req('raiden?game=coin-dahuaxy', cookie, { method: 'POST', body: '{"action":"visit"}' }), async () => Response.json({ ok: true }))
  balance = 9; assert.equal((await value(await read())).balance, 10)
  let writes = 0
  const pay = () => hourlyApiResponse(req('raiden?game=dahuaxy', cookie, { method: 'POST', body: '{"action":"deposit"}' }), async () => { writes++; return Response.json({ ok: true }) })
  await pay(); await pay(); assert.equal(writes, 2)
  assert.equal((await value(await read())).balance, 9)
})

test('authentication failures and live poker state never become cached display data', async () => {
  let calls = 0
  for (let i = 0; i < 2; i++) await hourlyApiResponse(req('member', 'ucg999_member=error-a'), async () => { calls++; return Response.json({ error: 'offline' }, { status: 503 }) })
  assert.equal(calls, 2)
  assert.equal(hourlyRead(req('poker-king')), false)
  assert.equal(hourlyRead(req('poker-king?rankings=1')), true)
})

test('login handlers can consume the request body and keep the successful session cookie', async () => {
  const request = req('member', '', { method: 'POST', body: JSON.stringify({ action: 'login' }) })
  const result = await hourlyApiResponse(request, async () => {
    assert.equal((await request.json()).action, 'login')
    return Response.json({ member: { id: 'login-test' } }, { headers: { 'Set-Cookie': '__Host-ucg999_member=test; Secure; HttpOnly; Path=/' } })
  })
  assert.equal(result.status, 200)
  assert.match(result.headers.get('Set-Cookie')!, /__Host-ucg999_member=test/)
  assert.equal((await result.json()).member.id, 'login-test')
})

test('consumed validation failures and empty-body logout preserve the handler response', async () => {
  for (const [method, body] of [['POST', '{}'], ['DELETE', undefined]] as const) {
    const request = req('member', '', { method, body })
    const result = await hourlyApiResponse(request, async () => {
      await request.text()
      return Response.json({ error: 'invalid_action' }, { status: 400 })
    })
    assert.equal(result.status, 400)
  }
})

test('owner statistics always reach the authenticated handler', async () => {
  let calls = 0
  const request = req('owner-site-stats')
  assert.equal(hourlyRead(request), false)
  for (const expected of [1, 2]) {
    const fresh = await hourlyApiResponse(request, async () => Response.json({ today: ++calls }))
    assert.equal((await fresh.json()).today, expected)
  }
})

test('a timed VIP session cannot be served from the hourly cache past its deadline', async () => {
  const original = Date.now
  let clock = original()
  Date.now = () => clock
  try {
    const deadline = clock + 500
    const request = req('member', 'ucg999_member=expiring-vip')
    const load = () => hourlyApiResponse(request, async () => Response.json({
      member: clock < deadline ? { isVip: true, vipUntilMs: deadline } : { isVip: false },
    }))
    assert.equal((await value(await load())).member.isVip, true)
    clock = deadline
    assert.equal((await value(await load())).member.isVip, false)
  } finally { Date.now = original }
})
