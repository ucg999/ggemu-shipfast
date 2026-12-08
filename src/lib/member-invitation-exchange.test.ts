import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { activateInvitationExchange, findInvitationExchange, INVITATION_EXCHANGE_PRICE, isInvitationReserved, reserveInvitationExchange } from './member-invitation-exchange.ts'
import { INVITATION_RECEIPT_KEY, payInvitationReceipt, readInvitationReceipt } from './member-invitation-payment.ts'
import type { InvitationReceipt } from './member-invitation-payment.ts'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'

function setup() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys=ON')

  sqlite.exec('CREATE TABLE member_auth_limits(key TEXT PRIMARY KEY); CREATE TABLE members(id TEXT PRIMARY KEY)')
  sqlite.exec('CREATE TABLE member_invitation_registrations(invitation_hash TEXT PRIMARY KEY)')
  sqlite.exec(readFileSync(new URL('../../migrations/0042_member_invitation_exchanges.sql', import.meta.url), 'utf8'))
  sqlite.prepare('INSERT INTO member_invitation_code_pool VALUES (?,?)').run('code-hash', 'UCG-ABCDE-FGHJK')
  sqlite.prepare('INSERT INTO member_invitation_code_pool VALUES (?,?)').run('other-hash', 'UCG-LMNPQ-RSTUV')
  const prepare = (sql: string, values: unknown[] = []): DatabaseStatement => ({
    bind: (...args: unknown[]) => prepare(sql, args),
    first: async <T>() => (sqlite.prepare(sql).get(...values as never[]) as T) ?? null,
    all: async <T>() => ({ results: sqlite.prepare(sql).all(...values as never[]) as T[] }),
    run: async () => ({ success: true, meta: { changes: Number(sqlite.prepare(sql).run(...values as never[]).changes) } }),
  })
  const db: DatabaseLike = { prepare, batch: async statements => {
    sqlite.exec('BEGIN')
    try {
      const results = []
      for (const statement of statements) results.push(await statement.run())
      sqlite.exec('COMMIT')
      return results
    } catch (error) {
      sqlite.exec('ROLLBACK')
      throw error
    }
  } }
  return { db, sqlite }
}

test('redemption has a fixed 100 price, persists the same code on retries and activates explicitly', async () => {
  const { db } = setup()
  assert.equal(INVITATION_EXCHANGE_PRICE, 100)
  const first = await reserveInvitationExchange(db, 'request-one')
  assert.equal(first.status, 'reserved')
  assert.equal(await isInvitationReserved(db, 'code-hash'), true)
  const retried = await reserveInvitationExchange(db, 'request-one')
  assert.equal(retried.invitation_code, first.invitation_code)
  await activateInvitationExchange(db, 'request-one')
  await activateInvitationExchange(db, 'request-one')
  assert.equal(await isInvitationReserved(db, 'code-hash'), false)
  assert.equal(await activateInvitationExchange(db, 'missing'), null)
})

test('competing registrations consume an exchanged code once and failures roll back consumption', async () => {
  const { db, sqlite } = setup()
  await reserveInvitationExchange(db, 'request-one')
  await activateInvitationExchange(db, 'request-one')
  const register = (id: string) => db.batch([
    db.prepare('INSERT INTO member_auth_limits(key) VALUES(?)').bind('invite:code-hash'),
    db.prepare('INSERT INTO members(id) VALUES(?)').bind(id),
  ])
  sqlite.exec("INSERT INTO members VALUES('existing')")
  await assert.rejects(register('existing'))
  assert.equal((await findInvitationExchange(db, 'request-one'))?.used, 0)
  await register('new-member')
  await assert.rejects(register('second-member'))
  assert.equal((await findInvitationExchange(db, 'request-one'))?.used, 1)
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM members WHERE id='second-member'").get()!.n, 0)
})

test('original pool excludes used and historically registered codes, reserves different codes and fails safely when exhausted', async () => {
  const first = setup()
  first.sqlite.exec("INSERT INTO member_auth_limits VALUES ('invite:code-hash')")
  assert.equal((await reserveInvitationExchange(first.db, 'request')).invitation_code, 'UCG-LMNPQ-RSTUV')
  await assert.rejects(reserveInvitationExchange(first.db, 'another'), /暂无/)
  const second = setup()
  second.sqlite.exec("INSERT INTO member_invitation_registrations VALUES ('code-hash')")
  assert.equal((await reserveInvitationExchange(second.db, 'request')).invitation_code, 'UCG-LMNPQ-RSTUV')
  const third = setup()
  assert.notEqual((await reserveInvitationExchange(third.db, 'one')).invitation_code, (await reserveInvitationExchange(third.db, 'two')).invitation_code)
  await assert.rejects(reserveInvitationExchange(third.db, 'three'), /暂无/)
})

test('database guards reject hand-entered registrations during reservation and stale selection of a consumed code', async () => {
  const { db, sqlite } = setup()
  await reserveInvitationExchange(db, 'request')
  assert.throws(() => sqlite.exec("INSERT INTO member_auth_limits VALUES ('invite:code-hash')"), /invitation_reserved/)
  await activateInvitationExchange(db, 'request')
  sqlite.exec("INSERT INTO member_auth_limits VALUES ('invite:code-hash')")
  sqlite.exec("INSERT INTO member_auth_limits VALUES ('invite:other-hash')")
  sqlite.exec("INSERT INTO member_invitation_exchanges(request_hash,invitation_hash,invitation_code) VALUES('stale','other-hash','UCG-LMNPQ-RSTUV')")
  assert.equal(await findInvitationExchange(db, 'stale'), null)
})

function wallet(initial = INVITATION_EXCHANGE_PRICE) {
  const entries = new Map<string, string>()
  let balance = initial
  let charges = 0
  let writes = 0
  let failWrite = 0
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    removeItem: (key: string) => { entries.delete(key) },
    setItem: (key: string, value: string) => {
      writes++
      if (writes === failWrite) throw new Error('Storage full')
      entries.set(key, value)
    },
  }
  return { storage, entries, balance: () => balance, charges: () => charges,
    spend: (amount: number) => { if (balance < amount) return false; balance -= amount; charges++; return true },
    setBalance: (value: number) => { balance = value }, failOnWrite: (value: number) => { failWrite = value },
  }
}
const fresh = (): InvitationReceipt => ({ requestId: crypto.randomUUID(), state: 'unpaid' })

test('payment rejects insufficient funds and never charges a paid receipt twice', () => {
  const poor = wallet(INVITATION_EXCHANGE_PRICE - 1)
  assert.throws(() => payInvitationReceipt(poor.storage, fresh(), poor.balance, poor.spend), /不足/)
  assert.equal(poor.charges(), 0)
  const account = wallet()
  const paid = payInvitationReceipt(account.storage, fresh(), account.balance, account.spend)
  payInvitationReceipt(account.storage, paid, account.balance, account.spend)
  assert.equal(account.balance(), 0)
  assert.equal(account.charges(), 1)
})

test('storage failure before debit is safe, and interrupted debit acknowledgement recovers without a second charge', () => {
  const before = wallet()
  before.failOnWrite(1)
  assert.throws(() => payInvitationReceipt(before.storage, fresh(), before.balance, before.spend), /Storage full/)
  assert.equal(before.balance(), INVITATION_EXCHANGE_PRICE)
  const after = wallet()
  after.failOnWrite(2)
  assert.throws(() => payInvitationReceipt(after.storage, fresh(), after.balance, after.spend), /Storage full/)
  const prepared = readInvitationReceipt(after.storage)!
  assert.equal(prepared.state, 'prepared')
  after.failOnWrite(0)
  payInvitationReceipt(after.storage, prepared, after.balance, after.spend)
  assert.equal(after.balance(), 0)
  assert.equal(after.charges(), 1)
})

test('a prepared receipt at the previous price resumes after debit without charging again', () => {
  const account = wallet(300)
  account.entries.set(INVITATION_RECEIPT_KEY, JSON.stringify({ ...fresh(), state: 'prepared', before: 500, after: 300 }))
  const receipt = readInvitationReceipt(account.storage)!
  assert.equal(payInvitationReceipt(account.storage, receipt, account.balance, account.spend).state, 'paid')
  assert.equal(account.balance(), 300)
  assert.equal(account.charges(), 0)
})

test('a paid 100-coin receipt remains recoverable after the price increases', () => {
  const account = wallet(400)
  account.entries.set(INVITATION_RECEIPT_KEY, JSON.stringify({ ...fresh(), state: 'paid', before: 500, after: 400 }))
  const receipt = readInvitationReceipt(account.storage)!
  payInvitationReceipt(account.storage, receipt, account.balance, account.spend)
  assert.equal(account.balance(), 400)
  assert.equal(account.charges(), 0)
})

test('ambiguous interrupted balances and corrupt receipts stop instead of charging again', () => {
  const account = wallet()
  account.failOnWrite(2)
  assert.throws(() => payInvitationReceipt(account.storage, fresh(), account.balance, account.spend))
  account.failOnWrite(0)
  account.setBalance(350)
  assert.throws(() => payInvitationReceipt(account.storage, readInvitationReceipt(account.storage)!, account.balance, account.spend), /余额发生变化/)
  assert.equal(account.charges(), 1)
  account.entries.set(INVITATION_RECEIPT_KEY, JSON.stringify({ requestId: crypto.randomUUID(), state: 'paid' }))
  assert.throws(() => readInvitationReceipt(account.storage), /扣币记录异常/)
})

test('an interrupted 500-coin receipt keeps its original price after the increase', () => {
  const account = wallet(500)
  account.entries.set(INVITATION_RECEIPT_KEY, JSON.stringify({ ...fresh(), state: 'prepared', before: 1000, after: 500 }))
  const receipt = readInvitationReceipt(account.storage)!
  payInvitationReceipt(account.storage, receipt, account.balance, account.spend)
  assert.equal(account.balance(), 500)
  assert.equal(account.charges(), 0)
})
