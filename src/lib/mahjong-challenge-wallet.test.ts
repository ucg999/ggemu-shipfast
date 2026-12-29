import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {returnChallengeCoins} from './mahjong-challenge-wallet.server.ts'
import {depositOugonCoins} from './ougon-wallet.server.ts'
import {depositSdmg641Coins} from './sdmg641-wallet.server.ts'
import type {DatabaseLike,DatabaseStatement} from './postgres-d1.server.ts'
function setup(balance=138){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);INSERT INTO members(id,coin_balance) VALUES('member',${balance});CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));CREATE TABLE arcade_verified_settlements(id TEXT PRIMARY KEY,member_id TEXT,game TEXT,amount INTEGER,redeemed INTEGER DEFAULT 0);`)
 function prepare(sql:string,args:unknown[]=[]):DatabaseStatement{return {bind:(...values)=>prepare(sql,values),first:async<T>()=>(sqlite.prepare(sql).get(...args as never[]) as T)??null,all:async<T>()=>({results:sqlite.prepare(sql).all(...args as never[]) as T[]}),run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(sql).run(...args as never[]).changes)}})}}
 let tail:Promise<unknown>=Promise.resolve();const db:DatabaseLike={prepare,batch:async statements=>Promise.all(statements.map(s=>s.run())),transaction:operation=>{const result=tail.then(async()=>{sqlite.exec('BEGIN');try{const value=await operation(db);sqlite.exec('COMMIT');return value}catch(error){sqlite.exec('ROLLBACK');throw error}});tail=result.catch(()=>{});return result}}
 return {db,sqlite,balance:()=>Number(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance)}
}
const member={id:'member',displayName:'测试会员'}

for(const game of ['sdmg2641c','ougonhaib1'] as const){
 const deposit=(s:ReturnType<typeof setup>,id:string)=>game==='sdmg2641c'?depositSdmg641Coins(s.db,member,id):depositOugonCoins(s.db,member,id,true);
 test(game+' challenge cashout is 1:1 and exactly once under concurrent retry',async()=>{const s=setup(30),ticket=crypto.randomUUID(),id=crypto.randomUUID();await deposit(s,ticket);await Promise.all(Array.from({length:5},()=>returnChallengeCoins(s.db,member,id,[ticket],500,game)));assert.equal(s.balance(),520);await assert.rejects(returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket],500,game));s.sqlite.close()});
 test(game+' failure consumes tickets without refund and permits a new paid attempt',async()=>{const s=setup(30),ticket=crypto.randomUUID();await deposit(s,ticket);await returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket],0,game);assert.equal(s.balance(),20);await assert.rejects(returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket],1000,game));await deposit(s,crypto.randomUUID());assert.equal(s.balance(),10);s.sqlite.close()});
 test(game+' invalid payouts, foreign tickets and overflow do not alter balances',async()=>{const s=setup(30),ticket=crypto.randomUUID();await deposit(s,ticket);for(const amount of [1,499,-1,NaN,500.5,5001,1000000])await assert.rejects(returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket],amount,game));await assert.rejects(returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket,ticket],500,game));await assert.rejects(returnChallengeCoins(s.db,{...member,id:'other'},crypto.randomUUID(),[ticket],500,game));await assert.rejects(returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket],999999,game));assert.equal(s.balance(),20);await returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket],1000,game);assert.equal(s.balance(),1020);s.sqlite.close()});
}

test('5000 cap is payable once; 5001 is refused',async()=>{const s=setup(30),ticket=crypto.randomUUID();await depositSdmg641Coins(s.db,member,ticket);await assert.rejects(returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket],5001,'sdmg2641c'));await returnChallengeCoins(s.db,member,crypto.randomUUID(),[ticket],5000,'sdmg2641c');assert.equal(s.balance(),5020);s.sqlite.close()});
