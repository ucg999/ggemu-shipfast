import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { newLocalPokerSession, loadLocalPoker, localPokerExitPlan } from './poker-local-wallet.ts'

function setup() {
  const requests: any[] = [], window: any = {}
  vm.runInNewContext(fs.readFileSync('public/shared/local-member-wallet.js', 'utf8'), {
    window, localStorage: { length: 0 }, fetch: async (_: string, init: any) => { const body = JSON.parse(init.body); requests.push(body); return Response.json({ balance: 100 + body.delta, amount: body.returned }) },
  })
  return { wallet: window.UcgLocalMemberWallet, requests }
}
const id = '00000000-0000-4000-8000-000000000001'
const refund = '00000000-0000-4000-8000-000000000002'
const round = () => ({ offlineMember: true, source: 'member', memberId: 'a', baseMemberBalance: 100, deposit: { id }, refund: { id: refund } })

test('local native deposits and unchanged exits require no server reads or settlement', async () => {
  const t = setup(), row = round(), save = async () => {}
  const input = { action: 'deposit', requestId: id, expectedMember: 'a', count: 20 }
  assert.equal((await t.wallet.post('msaiche', input, [row], save)).balance, 80)
  assert.equal((await t.wallet.post('msaiche', input, [row], save)).balance, 80)
  await t.wallet.post('msaiche', { action: 'cashout', requestId: refund, expectedMember: 'a', count: 20 }, [row], save)
  assert.equal(t.requests.length, 0)
})

test('native changed exit sends only net result once and legacy records retain their old recovery path', async () => {
  const t = setup(), row = round(), save = async () => {}
  await t.wallet.post('msaiche', { action: 'deposit', requestId: id, expectedMember: 'a', count: 20 }, [row], save)
  const input = { action: 'cashout', requestId: refund, expectedMember: 'a', count: 15 }
  await t.wallet.post('msaiche', input, [row], save)
  await t.wallet.post('msaiche', input, [row], save)
  assert.equal(t.requests.length, 1); assert.equal(t.requests[0].delta, -5)
  assert.equal(await t.wallet.post('msaiche', input, [{ ...row, offlineMember: false }], save), null)
})

test('golden purchase is local, retry-safe, and included in the single exit debit', async () => {
  const t = setup(), row = { ...round(), goldenRequestId: id }, save = async () => {}
  const input = { action: 'golden', requestId: id, expectedMember: 'a' }
  await t.wallet.post('ougonhaib1', input, [row], save); await t.wallet.post('ougonhaib1', input, [row], save)
  assert.equal(t.requests.length, 0); assert.equal(t.wallet.available(row), 90)
  await t.wallet.post('ougonhaib1', { action: 'cashout', requestId: refund, expectedMember: 'a', count: 0 }, [row], save)
  assert.equal(t.requests.length, 1); assert.equal(t.requests[0].delta, -10)
})

test('poker reserves locally and opening without playing does not charge the member', () => {
  const initial = newLocalPokerSession(100, id)
  assert.throws(()=>loadLocalPoker(initial, 30, 10), /浏览币不足/)
  const funded = loadLocalPoker(initial, 30, 30)
  assert.equal(funded.browserCharged, 30); assert.equal(funded.next.availableMember, 100)
  assert.deepEqual(localPokerExitPlan(funded.next), { delta: 0, browserReturned: 30 })
  const legacy={...funded.next,memberFunded:20,browserFunded:10,availableMember:80}
  assert.deepEqual(localPokerExitPlan(legacy), { delta: 0, browserReturned: 10 })
  assert.deepEqual(localPokerExitPlan({ ...legacy, played: true, balance: 45 }), { delta: -20, browserReturned: 45 })
})
