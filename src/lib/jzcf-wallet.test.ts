import { test } from 'node:test'
import assert from 'node:assert/strict'
import { depositJzcfCoins, returnJzcfCoins, JZCF_MAX_CASHOUT } from './jzcf-wallet.server.ts'
import { depositMsaicheCoins } from './msaiche-wallet.server.ts'
import { walletFixture, testMember as member } from './fixtures/jzcf-wallet-db.ts'

test('four explicit denominations are 1:1 and a short balance is deposited once', async t => {
  const s = walletFixture(1118); t.after(() => s.sqlite.close())
  for (const count of [1, 10, 100, 1000]) assert.equal((await depositJzcfCoins(s.db, member, crypto.randomUUID(), count)).amount, count)
  const request = crypto.randomUUID()
  assert.deepEqual(await depositJzcfCoins(s.db, member, request, 10), { receipt: request, amount: 7, balance: 0, duplicate: false })
  assert.equal((await depositJzcfCoins(s.db, member, request, 10)).amount, 7)
  await assert.rejects(depositJzcfCoins(s.db, member, crypto.randomUUID(), 1), /游戏币不足/)
  assert.equal(s.balance(), 0); assert.equal(s.ledger().length, 5)
})

test('concurrent retries debit once and concurrent new requests never overdraw', async t => {
  const s = walletFixture(1300); t.after(() => s.sqlite.close()); const request = crypto.randomUUID()
  const rows = await Promise.all(Array.from({ length: 12 }, () => depositJzcfCoins(s.db, member, request, 1000)))
  assert.equal(rows.filter(row => !row.duplicate).length, 1); assert(rows.every(row => row.amount === 1000))
  const next = await Promise.allSettled(Array.from({ length: 6 }, () => depositJzcfCoins(s.db, member, crypto.randomUUID(), 1000)))
  assert.equal(next.filter(row => row.status === 'fulfilled').length, 1)
  assert.equal(s.balance(), 0); assert.equal(s.ledger().length, 2)
})

test('concurrent cashout retries credit winnings once and retire every receipt', async t => {
  const s = walletFixture(); t.after(() => s.sqlite.close()); const tickets = [crypto.randomUUID(), crypto.randomUUID()]
  for (const id of tickets) await depositJzcfCoins(s.db, member, id, 100)
  const request = crypto.randomUUID()
  const rows = await Promise.all(Array.from({ length: 10 }, () => returnJzcfCoins(s.db, member, request, tickets, 1200)))
  assert.equal(rows.filter(row => !row.duplicate).length, 1); assert.equal(s.balance(), 3500)
  assert.equal((await returnJzcfCoins(s.db, member, request, tickets, 500)).amount, 1200)
  await assert.rejects(returnJzcfCoins(s.db, member, crypto.randomUUID(), tickets, 1200), /已退币/)
  await assert.rejects(depositJzcfCoins(s.db, member, tickets[0], 100), /已结清/)
  assert.equal(s.ledger().length, 3)
})

test('distinct concurrent cashout IDs cannot spend the same receipt twice', async t => {
  const s = walletFixture(); t.after(() => s.sqlite.close()); const ticket = crypto.randomUUID()
  await depositJzcfCoins(s.db, member, ticket, 100)
  const rows = await Promise.allSettled(Array.from({ length: 8 }, () => returnJzcfCoins(s.db, member, crypto.randomUUID(), [ticket], 300)))
  assert.equal(rows.filter(row => row.status === 'fulfilled').length, 1); assert.equal(s.balance(), 2700)
})

test('foreign member and other-game receipts cannot authorize jzcf cashout', async t => {
  const s = walletFixture(); t.after(() => s.sqlite.close()); const ticket = crypto.randomUUID(), foreign = { id: 'other', displayName: '其他会员' }
  s.sqlite.prepare('INSERT INTO members(id,coin_balance) VALUES(?,?)').run(foreign.id, 100)
  await depositJzcfCoins(s.db, member, ticket, 100)
  await assert.rejects(returnJzcfCoins(s.db, foreign, crypto.randomUUID(), [ticket], 500), /不匹配/)
  assert.equal(s.balance(foreign.id), 100)
  const otherGameTicket = crypto.randomUUID()
  await depositMsaicheCoins(s.db, member, otherGameTicket, 100)
  await assert.rejects(returnJzcfCoins(s.db, member, crypto.randomUUID(), [otherGameTicket], 500), /不匹配/)
  await assert.rejects(returnJzcfCoins(s.db, member, crypto.randomUUID(), [ticket, otherGameTicket], 500), /不匹配/)
  assert.equal(s.balance(), 2300)
  await returnJzcfCoins(s.db, member, crypto.randomUUID(), [ticket], 100)
  assert.equal(s.balance(), 2400)
})

test('cashout accepts the native 65535 limit, and zero retires a losing session', async t => {
  const s = walletFixture(100); t.after(() => s.sqlite.close()); const ticket = crypto.randomUUID()
  await depositJzcfCoins(s.db, member, ticket, 1)
  assert.equal((await returnJzcfCoins(s.db, member, crypto.randomUUID(), [ticket], JZCF_MAX_CASHOUT)).amount, 65535)
  const lost = crypto.randomUUID(); await depositJzcfCoins(s.db, member, lost, 10)
  await returnJzcfCoins(s.db, member, crypto.randomUUID(), [lost], 0)
  assert.equal(s.balance(), 65624)
  await assert.rejects(returnJzcfCoins(s.db, member, crypto.randomUUID(), [lost], 1))
})

test('invalid denomination, UUID, amount, duplicate or excessive tickets do not write', async t => {
  const s = walletFixture(); t.after(() => s.sqlite.close()); const id = crypto.randomUUID()
  for (const count of [0, -1, 2, 999, 1001, 1.5, NaN, Infinity, '10', undefined]) await assert.rejects(depositJzcfCoins(s.db, member, id, count as number))
  for (const request of ['', 'a'.repeat(36), '-'.repeat(36), undefined]) await assert.rejects(depositJzcfCoins(s.db, member, request as string, 1))
  for (const amount of [-1, 65536, 1.5, NaN, Infinity, '1', undefined]) await assert.rejects(returnJzcfCoins(s.db, member, id, [id], amount as number))
  for (const receipts of [[], [id, id], ['invalid'], Array.from({ length: 257 }, () => crypto.randomUUID()), undefined]) await assert.rejects(returnJzcfCoins(s.db, member, id, receipts as string[], 1))
  assert.equal(s.balance(), 2500); assert.equal(s.ledger().length, 0)
})

test('account-cap refusal keeps receipt spendable and exact cap is accepted later', async t => {
  const s = walletFixture(999999); t.after(() => s.sqlite.close()); const ticket = crypto.randomUUID(), request = crypto.randomUUID()
  await depositJzcfCoins(s.db, member, ticket, 1)
  await assert.rejects(returnJzcfCoins(s.db, member, request, [ticket], 2), /空间不足/)
  assert.equal(s.balance(), 999998); assert.equal(s.ledger().length, 1)
  await returnJzcfCoins(s.db, member, request, [ticket], 1)
  assert.equal(s.balance(), 999999)
})

test('deposit failure rolls back balance and ledger; same request can retry', async t => {
  const s = walletFixture(); t.after(() => s.sqlite.close()); const request = crypto.randomUUID()
  const failing = s.failOnce(/INSERT INTO member_coin_transactions/)
  await assert.rejects(depositJzcfCoins(failing, member, request, 100), /injected/)
  assert.equal(s.balance(), 2500); assert.equal(s.ledger().length, 0)
  await depositJzcfCoins(failing, member, request, 100)
  assert.equal(s.balance(), 2400); assert.equal(s.ledger().length, 1)
})

test('cashout failure after credit rolls back the whole transaction and recovers once', async t => {
  const s = walletFixture(); t.after(() => s.sqlite.close()); const ticket = crypto.randomUUID(), request = crypto.randomUUID()
  await depositJzcfCoins(s.db, member, ticket, 100)
  const failing = s.failOnce(/UPDATE member_coin_transactions SET reason/)
  await assert.rejects(returnJzcfCoins(failing, member, request, [ticket], 300), /injected/)
  assert.equal(s.balance(), 2400); assert.equal(s.ledger().length, 1)
  await returnJzcfCoins(failing, member, request, [ticket], 300)
  await returnJzcfCoins(failing, member, request, [ticket], 300)
  assert.equal(s.balance(), 2700); assert.equal(s.ledger().length, 2)
})

test('missing members and adapters without transactions fail closed', async t => {
  const s = walletFixture(); t.after(() => s.sqlite.close()); const id = crypto.randomUUID(), missing = { id: 'missing', displayName: '' }
  await assert.rejects(depositJzcfCoins(s.db, missing, id, 1), /登录/)
  await assert.rejects(returnJzcfCoins(s.db, missing, id, [id], 1), /登录/)
  const noTransaction = { ...s.db, transaction: undefined }
  await assert.rejects(depositJzcfCoins(noTransaction, member, id, 1), /事务/)
  await assert.rejects(returnJzcfCoins(noTransaction, member, id, [id], 1), /事务/)
  assert.equal(s.ledger().length, 0)
})
