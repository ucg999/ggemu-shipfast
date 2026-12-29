import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { settleLocalCoins } from './local-coin-settlement.server.ts'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'

function setup() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,updated_at TEXT,is_vip INTEGER DEFAULT 0); INSERT INTO members(id,coin_balance,updated_at) VALUES('a',100,NULL);
    CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));`)
  function prepare(sql: string, args: unknown[] = []): DatabaseStatement {
    return { bind: (...values) => prepare(sql, values), first: async <T>() => (sqlite.prepare(sql).get(...args as never[]) as T) ?? null,
      all: async <T>() => ({ results: sqlite.prepare(sql).all(...args as never[]) as T[] }), run: async () => ({ success: true, meta: { changes: Number(sqlite.prepare(sql).run(...args as never[]).changes) } }) }
  }
  const db: DatabaseLike = { prepare, batch: async rows => {
    sqlite.exec('BEGIN'); try { const results = []; for (const row of rows) results.push(await row.run()); sqlite.exec('COMMIT'); return results } catch (error) { sqlite.exec('ROLLBACK'); throw error }
  } }
  return { sqlite, db, balance: () => Number(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance) }
}
const input = () => ({ game: 'supermarketspree', expectedMember: 'a', requestId: crypto.randomUUID(), delta: -7, returned: 93 })
test('one net exit receipt applies exactly once and cannot be reused with different amounts', async () => {
  const t = setup(), row = input()
  try {
    assert.equal((await settleLocalCoins(t.db, 'a', row)).balance, 93)
    assert.equal((await settleLocalCoins(t.db, 'a', row)).duplicate, true)
    assert.equal(t.balance(), 93)
    await assert.rejects(settleLocalCoins(t.db, 'a', { ...row, delta: 7 }))
    assert.equal(t.balance(), 93)
  } finally { t.sqlite.close() }
})
test('insufficient funds leave no receipt and can recover the original exit after a top-up', async () => {
  const t = setup(), row = { ...input(), delta: -150, returned: 0 }
  try {
    await assert.rejects(settleLocalCoins(t.db, 'a', row)); assert.equal(t.balance(), 100)
    t.sqlite.exec('UPDATE members SET coin_balance=200')
    await settleLocalCoins(t.db, 'a', row); assert.equal(t.balance(), 50)
    await settleLocalCoins(t.db, 'a', row); assert.equal(t.balance(), 50)
    await assert.rejects(settleLocalCoins(t.db, 'a', { ...input(), expectedMember: 'other' }))
  } finally { t.sqlite.close() }
})

// New game's net settlement uses an independent idempotency namespace.
test('cjddzsp net loss and win settle once without affecting another game receipt', async () => {
 const t=setup(),id=crypto.randomUUID();try{
 const loss={...input(),game:'cjddzsp',requestId:id,delta:-80,returned:20};
 assert.equal((await settleLocalCoins(t.db,'a',loss)).balance,20);
 assert.equal((await settleLocalCoins(t.db,'a',loss)).duplicate,true);
 assert.equal((await settleLocalCoins(t.db,'a',{...loss,requestId:crypto.randomUUID(),delta:30,returned:50})).balance,50);
 assert.equal(t.balance(),50);
 }finally{t.sqlite.close()}
});
