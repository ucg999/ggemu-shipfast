import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { depositMsaicheCoins, returnMsaicheCoins } from './msaiche-wallet.server.ts'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'
const member={id:'test-member',displayName:'测试账号'}
function setup(balance=2500){
 const sqlite=new DatabaseSync(':memory:')
 sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);INSERT INTO members(id,coin_balance) VALUES('test-member',${balance});CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));`)
 function prepare(sql:string,args:unknown[]=[]):DatabaseStatement{return {bind:(...values)=>prepare(sql,values),first:async<T>()=>(sqlite.prepare(sql).get(...args as never[]) as T)??null,all:async<T>()=>({results:sqlite.prepare(sql).all(...args as never[]) as T[]}),run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(sql).run(...args as never[]).changes)}})}}
 let tail:Promise<unknown>=Promise.resolve()
 const db:DatabaseLike={prepare,batch:async statements=>Promise.all(statements.map(s=>s.run())),transaction:operation=>{const result=tail.then(async()=>{sqlite.exec('BEGIN');try{const r=await operation(db);sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}});tail=result.catch(()=>{});return result}}
 return {db,sqlite,balance:()=>Number(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance)}
}
test('automatic batches debit at most 999, with exact short balances and idempotent retries',async()=>{
 const s=setup(1300),ticket=crypto.randomUUID()
 const rows=await Promise.all(Array.from({length:5},()=>depositMsaicheCoins(s.db,member,ticket)))
 assert(rows.every(r=>r.amount===999));assert.equal(s.balance(),301)
 assert.equal((await depositMsaicheCoins(s.db,member,crypto.randomUUID())).amount,301)
 assert.equal(s.balance(),0);await assert.rejects(depositMsaicheCoins(s.db,member,crypto.randomUUID()))
 s.sqlite.close()
})
test('single/double click denominations debit 1 and 100, over-999 requests fail',async()=>{
 const s=setup();for(const count of [1,100])assert.equal((await depositMsaicheCoins(s.db,member,crypto.randomUUID(),count)).amount,count)
 assert.equal(s.balance(),2399)
 for(const count of [0,-1,1.5,1000,10000])await assert.rejects(depositMsaicheCoins(s.db,member,crypto.randomUUID(),count))
 s.sqlite.close()
})
test('returns may include winnings, settle all receipts once, and reject foreign receipts',async()=>{
 const s=setup(),tickets=[crypto.randomUUID(),crypto.randomUUID()]
 for(const ticket of tickets)await depositMsaicheCoins(s.db,member,ticket,100)
 const request=crypto.randomUUID()
 await Promise.all(Array.from({length:4},()=>returnMsaicheCoins(s.db,member,request,tickets,1200)))
 assert.equal(s.balance(),3500)
 await assert.rejects(returnMsaicheCoins(s.db,member,crypto.randomUUID(),tickets,1200))
 await assert.rejects(returnMsaicheCoins(s.db,member,crypto.randomUUID(),[crypto.randomUUID()],500))
 await assert.rejects(depositMsaicheCoins(s.db,member,tickets[0],100))
 s.sqlite.close()
})
test('empty batches retire receipts without crediting coins',async()=>{
 const s=setup(),ticket=crypto.randomUUID();await depositMsaicheCoins(s.db,member,ticket)
 await returnMsaicheCoins(s.db,member,crypto.randomUUID(),[ticket],0)
 assert.equal(s.balance(),1501);await assert.rejects(returnMsaicheCoins(s.db,member,crypto.randomUUID(),[ticket],999))
 s.sqlite.close()
})
