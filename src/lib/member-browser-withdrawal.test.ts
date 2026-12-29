import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {withdrawMemberCoins} from './member-browser-withdrawal.server.ts'
import type {DatabaseLike,DatabaseStatement} from './postgres-d1.server.ts'
function setup(balance=138){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);INSERT INTO members(id,coin_balance) VALUES('member',${balance});CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));CREATE TABLE arcade_verified_settlements(id TEXT PRIMARY KEY,member_id TEXT,game TEXT,amount INTEGER,redeemed INTEGER DEFAULT 0);`)
 function prepare(sql:string,args:unknown[]=[]):DatabaseStatement{return {bind:(...values)=>prepare(sql,values),first:async<T>()=>(sqlite.prepare(sql).get(...args as never[]) as T)??null,all:async<T>()=>({results:sqlite.prepare(sql).all(...args as never[]) as T[]}),run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(sql).run(...args as never[]).changes)}})}}
 let tail:Promise<unknown>=Promise.resolve();const db:DatabaseLike={prepare,batch:async statements=>Promise.all(statements.map(s=>s.run())),transaction:operation=>{const result=tail.then(async()=>{sqlite.exec('BEGIN');try{const value=await operation(db);sqlite.exec('COMMIT');return value}catch(error){sqlite.exec('ROLLBACK');throw error}});tail=result.catch(()=>{});return result}}
 return {db,sqlite,balance:()=>Number(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance)}
}
const member={id:'member',displayName:'测试会员'}

test('withdrawal debits once across concurrent retries; overdrafts and foreign owners fail',async()=>{const s=setup(100),id=crypto.randomUUID();await Promise.all(Array.from({length:8},()=>withdrawMemberCoins(s.db,member.id,id,60)));assert.equal(s.balance(),40);await assert.rejects(withdrawMemberCoins(s.db,member.id,id,61));await assert.rejects(withdrawMemberCoins(s.db,'other',id,60));await assert.rejects(withdrawMemberCoins(s.db,member.id,crypto.randomUUID(),41));assert.equal(s.balance(),40);s.sqlite.close()});
test('two distinct simultaneous withdrawals cannot overspend',async()=>{const s=setup(100);const result=await Promise.allSettled([withdrawMemberCoins(s.db,member.id,crypto.randomUUID(),70),withdrawMemberCoins(s.db,member.id,crypto.randomUUID(),70)]);assert.equal(result.filter(row=>row.status==='fulfilled').length,1);assert.equal(s.balance(),30);s.sqlite.close()});
test('invalid withdrawal amounts do not touch member funds',async()=>{const s=setup(100);for(const value of [0,-1,NaN,1.5,1000000])await assert.rejects(withdrawMemberCoins(s.db,member.id,crypto.randomUUID(),value));assert.equal(s.balance(),100);s.sqlite.close()});
