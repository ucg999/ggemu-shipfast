import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import { depositJzcfCoins, returnJzcfCoins } from './jzcf-wallet.server.ts'
import { walletFixture, testMember } from './fixtures/jzcf-wallet-db.ts'

function setup(development = false) {
  const fixture = walletFixture(), calls = { productionDb: 0, origin: 0 }
  let member: { id: string; displayName: string; coinBalance: number } | null = null
  const source = readFileSync(new URL('../routes/api.jzcf.ts', import.meta.url), 'utf8')
    .replace(/^import .*\r?\n/gm, '').replace('export const Route', 'const Route')
    .replaceAll('import.meta.env.DEV', String(development))
    .replace("await import('#/lib/raiden-local.server')", 'previewDatabaseModule') + '\nRoute'
  const route = vm.runInNewContext(stripTypeScriptTypes(source), {
    createFileRoute: () => (route: unknown) => route, Response, Number,
    assertSameOrigin(request: Request) { calls.origin++; if (request.headers.get('origin') !== 'https://example.com') throw new Response('denied', { status: 403 }) },
    getMemberFromRequest: async () => member,
    memberDb: () => { calls.productionDb++; return fixture.db }, previewDatabaseModule: { localRaidenDb: fixture.db },
    depositJzcfCoins, returnJzcfCoins,
  })
  return {
    ...fixture, calls,
    login: (id = testMember.id) => { member = { id, displayName: '真实登录身份', coinBalance: 987654 } },
    get: () => route.server.handlers.GET({ request: new Request('https://example.com/api/jzcf') }) as Promise<Response>,
    post: (body: unknown, origin = 'https://example.com', raw = false) => route.server.handlers.POST({ request: new Request('https://example.com/api/jzcf', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: raw ? String(body) : JSON.stringify(body) }) }) as Promise<Response>,
  }
}

test('unauthenticated and switched-account calls cannot debit or return', async t => {
  const s = setup(); t.after(() => s.sqlite.close())
  assert.deepEqual(await (await s.get()).json(), { member: null })
  for (const action of ['deposit', 'cashout']) assert.equal((await s.post({ action })).status, 401)
  s.login()
  for (const action of ['deposit', 'cashout']) assert.equal((await s.post({ action, expectedMember: 'other' })).status, 409)
  assert.equal(s.calls.productionDb, 0); assert.equal(s.ledger().length, 0)
})

test('route passes denomination and receipts to the dedicated wallet with no-cache responses', async t => {
  const s = setup(); t.after(() => s.sqlite.close()); s.login()
  const requestId = crypto.randomUUID(), expectedMember = testMember.id
  const response = await s.post({ action: 'deposit', expectedMember, requestId, count: 10 })
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), { receipt: requestId, amount: 10, balance: 2490, duplicate: false })
  assert.equal((await s.post({ action: 'cashout', expectedMember, requestId: crypto.randomUUID(), tickets: [requestId], count: 40 })).status, 200)
  assert.equal(s.balance(), 2530)
  assert.deepEqual(s.ledger().map(row => row.reason), ['jzcf_deposit_returned', 'jzcf_return'])
})

test('DEV preserves real login identity but only initializes and mutates local coins', async t => {
  const s = setup(true); t.after(() => s.sqlite.close()); const expectedMember = 'real-login-identity'; s.login(expectedMember)
  const response = await s.get(); assert.deepEqual(await response.json(), { member: { id: expectedMember, displayName: '真实登录身份', coinBalance: 1000 } })
  const requestId = crypto.randomUUID()
  assert.equal((await s.post({ action: 'deposit', expectedMember, requestId, count: 100 })).status, 200)
  assert.equal((await (await s.get()).json()).member.coinBalance, 900)
  assert.equal((await s.post({ action: 'cashout', expectedMember, requestId: crypto.randomUUID(), tickets: [requestId], count: 120 })).status, 200)
  assert.equal((await (await s.get()).json()).member.coinBalance, 1020)
  assert.equal(s.calls.productionDb, 0)
})

test('invalid actions, missing counts, malformed JSON and foreign origins fail without balances changing', async t => {
  const s = setup(true); t.after(() => s.sqlite.close()); s.login()
  for (const body of [null, {}, { action: 'rank' }, { action: 'balance' }]) assert.equal((await s.post(body)).status, 400)
  assert.equal((await s.post('{broken', undefined, true)).status, 400)
  assert.equal((await s.post({ action: 'deposit', expectedMember: testMember.id, requestId: crypto.randomUUID() })).status, 409)
  await assert.rejects(s.post({ action: 'deposit' }, 'https://foreign.example'), (error: unknown) => error instanceof Response && error.status === 403)
  assert.equal(s.balance(), 2500); assert.equal(s.ledger().length, 0); assert.equal(s.calls.productionDb, 0)
})
