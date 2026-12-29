import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {depositTarzanCoins,returnTarzanCoins,reserveTarzanCoins,activateTarzanCoin,tarzanCoinStock} from './tarzan-wallet.server.ts'
import type {DatabaseLike,DatabaseStatement} from './postgres-d1.server.ts'
function setup(balance=138){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);INSERT INTO members(id,coin_balance) VALUES('member',${balance});CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));CREATE TABLE arcade_verified_settlements(id TEXT PRIMARY KEY,member_id TEXT,game TEXT,amount INTEGER,redeemed INTEGER DEFAULT 0);`)
 function prepare(sql:string,args:unknown[]=[]):DatabaseStatement{return {bind:(...values)=>prepare(sql,values),first:async<T>()=>(sqlite.prepare(sql).get(...args as never[]) as T)??null,all:async<T>()=>({results:sqlite.prepare(sql).all(...args as never[]) as T[]}),run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(sql).run(...args as never[]).changes)}})}}
 let tail:Promise<unknown>=Promise.resolve();const db:DatabaseLike={prepare,batch:async statements=>Promise.all(statements.map(s=>s.run())),transaction:operation=>{const result=tail.then(async()=>{sqlite.exec('BEGIN');try{const value=await operation(db);sqlite.exec('COMMIT');return value}catch(error){sqlite.exec('ROLLBACK');throw error}});tail=result.catch(()=>{});return result}}
 return {db,sqlite,balance:()=>Number(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance)}
}
const member={id:'member',displayName:'测试会员'}
const batch=()=>Array.from({length:10},()=>crypto.randomUUID())
test('reserve charges at most 1000 and activation never charges again',async()=>{
 const s=setup(1500),ids=batch();const result=await reserveTarzanCoins(s.db,member,ids);
 assert.equal(result.tickets.length,10);assert.ok(result.tickets.every(r=>r.amount===100));assert.equal(s.balance(),500);
 await activateTarzanCoin(s.db,member,ids[0]);await activateTarzanCoin(s.db,member,ids[0]);assert.equal(s.balance(),500);
 assert.equal((await reserveTarzanCoins(s.db,member,ids)).tickets.length,9);assert.equal(s.balance(),500);
 await returnTarzanCoins(s.db,member,'refund',ids,997);assert.equal(s.balance(),1497);
 assert.equal((await reserveTarzanCoins(s.db,member,ids)).tickets.length,0);assert.equal(s.balance(),1497);
 await assert.rejects(activateTarzanCoin(s.db,member,ids[0]));assert.deepEqual((await tarzanCoinStock(s.db,member)).tickets,[]);s.sqlite.close();
})
test('reserve handles small remainders, insufficient funds and retry after a top-up',async()=>{
 for(const [balance,amounts,left] of [[138,[100,38],0],[104,[100],4],[105,[100,5],0]] as [number,number[],number][]){
  const s=setup(balance),ids=batch();assert.deepEqual((await reserveTarzanCoins(s.db,member,ids)).tickets.map(r=>r.amount),amounts);assert.equal(s.balance(),left);
  s.sqlite.exec('UPDATE members SET coin_balance=2000');await reserveTarzanCoins(s.db,member,ids);assert.equal(s.balance(),2000);s.sqlite.close();
 }
 const s=setup(4);await assert.rejects(reserveTarzanCoins(s.db,member,batch()));assert.equal(s.balance(),4);s.sqlite.close();
})
test('concurrent reserve batches cannot overdraw and malformed batches cannot charge',async()=>{
 const s=setup(1500);const results=await Promise.all([reserveTarzanCoins(s.db,member,batch()),reserveTarzanCoins(s.db,member,batch())]);assert.equal(results.flatMap(r=>r.tickets).reduce((sum,r)=>sum+r.amount,0),1500);assert.equal(s.balance(),0);
 for(const ids of [[],[...batch(),crypto.randomUUID()],['invalid'],Array(10).fill(crypto.randomUUID())])await assert.rejects(reserveTarzanCoins(s.db,member,ids));
 await assert.rejects(activateTarzanCoin(s.db,{...member,id:'other'},results[0].tickets[0].ticket));s.sqlite.close();
})
test('retries debit 100 only once; next deposit uses the remaining 38',async()=>{const s=setup();const rows=await Promise.all(Array.from({length:8},()=>depositTarzanCoins(s.db,member,'one')));assert.ok(rows.every(r=>r.amount===100));assert.equal(s.balance(),38);assert.equal((await depositTarzanCoins(s.db,member,'two')).amount,38);assert.equal(s.balance(),0);await assert.rejects(depositTarzanCoins(s.db,member,'three'));assert.equal(s.balance(),0);s.sqlite.close()})
test('insufficient balance creates no debit or receipt',async()=>{const s=setup(4);await assert.rejects(depositTarzanCoins(s.db,member,'one'));assert.equal(s.balance(),4);assert.equal(s.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,0);s.sqlite.close()})
test('distinct concurrent deposits cannot overdraw a 105-coin balance',async()=>{const s=setup(105);const rows=await Promise.all([depositTarzanCoins(s.db,member,'one'),depositTarzanCoins(s.db,member,'two')]);assert.deepEqual(rows.map(r=>r.amount).sort((a,b)=>a-b),[5,100]);assert.equal(s.balance(),0);s.sqlite.close()})
test('cashout retries credit once and closed deposits cannot be replayed',async()=>{const s=setup(100),receipt=crypto.randomUUID();await depositTarzanCoins(s.db,member,receipt);await Promise.all(Array.from({length:8},()=>returnTarzanCoins(s.db,member,'return-1',[receipt],97)));assert.equal(s.balance(),97);await assert.rejects(returnTarzanCoins(s.db,member,'return-2',[receipt],97));assert.equal(s.balance(),97);s.sqlite.close()})
test('foreign, missing, repeated and malformed receipts cannot credit coins',async()=>{const s=setup(100),receipt=crypto.randomUUID();await depositTarzanCoins(s.db,member,receipt);for(const [ids,amount]of [[[crypto.randomUUID()],100],[[receipt,receipt],100],[[receipt],-1],[[receipt],1.5],[[],10]] as [string[],number][])await assert.rejects(returnTarzanCoins(s.db,member,crypto.randomUUID(),ids,amount));assert.equal(s.balance(),0);s.sqlite.close()})
test('cashout exceeding account capacity leaves paid receipts available for retry',async()=>{const s=setup(100),receipt=crypto.randomUUID();await depositTarzanCoins(s.db,member,receipt);s.sqlite.exec('UPDATE members SET coin_balance=999990');await assert.rejects(returnTarzanCoins(s.db,member,'return-1',[receipt],100));assert.equal(s.balance(),999990);s.sqlite.exec('UPDATE members SET coin_balance=100');await returnTarzanCoins(s.db,member,'return-1',[receipt],100);assert.equal(s.balance(),200);s.sqlite.close()})

test('selectable denominations reserve at most 1000 and allow a one-coin remainder',async()=>{
 for(const count of [1,10,100,1000]){
  const s=setup(1500),r=await reserveTarzanCoins(s.db,member,batch(),count);
  assert.equal(r.tickets[0].amount,count);assert.ok(r.tickets.reduce((n,t)=>n+t.amount,0)<=1000);s.sqlite.close();
 }
 const s=setup(1),r=await reserveTarzanCoins(s.db,member,batch(),1000);assert.equal(r.tickets[0].amount,1);assert.equal(s.balance(),0);s.sqlite.close();
});
test('changing quantity exchanges only unused reserves atomically and retry is idempotent',async()=>{
 const s=setup(1500),first=await reserveTarzanCoins(s.db,member,batch(),100);
 await activateTarzanCoin(s.db,member,first.tickets[0].ticket);
 const unused=first.tickets.slice(1).map(t=>t.ticket),ids=batch();
 const next=await reserveTarzanCoins(s.db,member,ids,1,unused);
 assert.equal(s.balance(),1390);assert.equal(next.tickets.reduce((n,t)=>n+t.amount,0),10);
 await reserveTarzanCoins(s.db,member,ids,1,unused);assert.equal(s.balance(),1390);
 await assert.rejects(reserveTarzanCoins(s.db,member,batch(),10,[first.tickets[0].ticket]));assert.equal(s.balance(),1390);
 const large=await reserveTarzanCoins(s.db,member,[crypto.randomUUID()],1000,next.tickets.map(t=>t.ticket));assert.equal(large.tickets[0].amount,1000);assert.equal(s.balance(),400);
 s.sqlite.close();
});
