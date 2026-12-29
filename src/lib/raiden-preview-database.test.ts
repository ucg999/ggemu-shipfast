import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { migratePreviewMemberColumns, previewDatabase } from './raiden-preview-database.server.ts'
import { settleLocalCoins } from './local-coin-settlement.server.ts'
function setup(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);INSERT INTO members(id,coin_balance) VALUES('a',100);CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));`);return sqlite}
test('legacy missing column failure leaves a receipt; migration permits exactly one original retry',async()=>{
 const sqlite=setup(),row={game:'cjddzsp',expectedMember:'a',requestId:crypto.randomUUID(),delta:-7,returned:93},db=previewDatabase(sqlite)
 try{
  const legacy={...db,batch:async(statements:any[])=>Promise.all(statements.map(statement=>statement.run()))}
  await assert.rejects(settleLocalCoins(legacy,'a',row),/no such column: updated_at/)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM member_coin_transactions').get()!.n,1)
  assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,100)
  sqlite.exec("INSERT INTO member_coin_transactions VALUES('a',-1,99,'cjddzsp_deposit','cjddzsp:deposit:keep')")
  migratePreviewMemberColumns(sqlite)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM member_coin_transactions').get()!.n,1)
  assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,100)
  assert.equal((await settleLocalCoins(db,'a',row)).balance,93)
  assert.equal((await settleLocalCoins(db,'a',row)).duplicate,true)
  assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,93)
  assert.ok(sqlite.prepare('SELECT updated_at FROM members').get()!.updated_at)
  migratePreviewMemberColumns(sqlite)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM member_coin_transactions').get()!.n,2)
 }finally{sqlite.close()}
})
test('preview batch rolls back all preceding statements on an SQL failure',async()=>{
 const sqlite=setup(),db=previewDatabase(sqlite);try{
  migratePreviewMemberColumns(sqlite)
  await assert.rejects(db.batch([db.prepare('UPDATE members SET coin_balance=coin_balance-9'),db.prepare('UPDATE members SET nonexistent_column=1')]),/nonexistent_column/)
  assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,100)
 }finally{sqlite.close()}
})
test('preview batches serialize with explicit transactions and support transaction-local batches',{timeout:2000},async()=>{
 const sqlite=setup(),db=previewDatabase(sqlite);try{
  migratePreviewMemberColumns(sqlite)
  await Promise.all([db.transaction!(async tx=>{await tx.prepare('UPDATE members SET coin_balance=coin_balance-10').run();await Promise.resolve();await tx.batch([tx.prepare('UPDATE members SET coin_balance=coin_balance-5')])}),db.batch([db.prepare('UPDATE members SET coin_balance=coin_balance+3')])])
  assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,88)
 }finally{sqlite.close()}
})
