import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {depositOugonCoins,returnOugonCoins,purchaseOugonGolden} from './ougon-wallet.server.ts'
import type {DatabaseLike,DatabaseStatement} from './postgres-d1.server.ts'
function setup(balance=138){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);INSERT INTO members(id,coin_balance) VALUES('member',${balance});CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));CREATE TABLE arcade_verified_settlements(id TEXT PRIMARY KEY,member_id TEXT,game TEXT,amount INTEGER,redeemed INTEGER DEFAULT 0);`)
 function prepare(sql:string,args:unknown[]=[]):DatabaseStatement{return {bind:(...values)=>prepare(sql,values),first:async<T>()=>(sqlite.prepare(sql).get(...args as never[]) as T)??null,all:async<T>()=>({results:sqlite.prepare(sql).all(...args as never[]) as T[]}),run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(sql).run(...args as never[]).changes)}})}}
 let tail:Promise<unknown>=Promise.resolve();const db:DatabaseLike={prepare,batch:async statements=>Promise.all(statements.map(s=>s.run())),transaction:operation=>{const result=tail.then(async()=>{sqlite.exec('BEGIN');try{const value=await operation(db);sqlite.exec('COMMIT');return value}catch(error){sqlite.exec('ROLLBACK');throw error}});tail=result.catch(()=>{});return result}}
 return {db,sqlite,balance:()=>Number(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance)}
}
const member={id:'member',displayName:'测试会员'}
test('each deposit costs one and retries never charge twice',async()=>{const s=setup(2),id=crypto.randomUUID();await Promise.all(Array.from({length:5},()=>depositOugonCoins(s.db,member,id)));assert.equal(s.balance(),1);await depositOugonCoins(s.db,member,crypto.randomUUID());await assert.rejects(depositOugonCoins(s.db,member,crypto.randomUUID()));assert.equal(s.balance(),0);s.sqlite.close()})
test('cashout credits once and closes receipts including zero-return rounds',async()=>{const s=setup(5),id=crypto.randomUUID(),refund=crypto.randomUUID();await depositOugonCoins(s.db,member,id);await Promise.all(Array.from({length:5},()=>returnOugonCoins(s.db,member,refund,[id],8)));assert.equal(s.balance(),12);await assert.rejects(returnOugonCoins(s.db,member,crypto.randomUUID(),[id],8));await assert.rejects(depositOugonCoins(s.db,member,id));const next=crypto.randomUUID();await depositOugonCoins(s.db,member,next);await returnOugonCoins(s.db,member,crypto.randomUUID(),[next],0);assert.equal(s.balance(),11);s.sqlite.close()})
test('foreign and invalid receipts never credit; capacity failure can retry',async()=>{const s=setup(5),id=crypto.randomUUID();await depositOugonCoins(s.db,member,id);for(const ids of [[crypto.randomUUID()],[id,id],[]])await assert.rejects(returnOugonCoins(s.db,member,crypto.randomUUID(),ids,5));await assert.rejects(returnOugonCoins(s.db,{...member,id:'other'},crypto.randomUUID(),[id],5));await assert.rejects(returnOugonCoins(s.db,member,'invalid',[id],5));s.sqlite.exec('UPDATE members SET coin_balance=999999');const refund=crypto.randomUUID();await assert.rejects(returnOugonCoins(s.db,member,refund,[id],1));s.sqlite.exec('UPDATE members SET coin_balance=5');await returnOugonCoins(s.db,member,refund,[id],1);assert.equal(s.balance(),6);s.sqlite.close()})

test('golden costs exactly ten; concurrent retries charge once and cannot be refunded as a deposit',async()=>{
 const s=setup(25),id=crypto.randomUUID();
 await Promise.all(Array.from({length:5},()=>purchaseOugonGolden(s.db,member,id)));
 assert.equal(s.balance(),15);
 await assert.rejects(returnOugonCoins(s.db,member,crypto.randomUUID(),[id],10));
 await purchaseOugonGolden(s.db,member,crypto.randomUUID());assert.equal(s.balance(),5);
 await assert.rejects(purchaseOugonGolden(s.db,member,crypto.randomUUID()));
 assert.equal(s.balance(),5);s.sqlite.close();
});

test('fun entry charges exactly ten, is idempotent and never redeemable',async()=>{const s=setup(20),id=crypto.randomUUID();await Promise.all(Array.from({length:5},()=>depositOugonCoins(s.db,member,id,true)));assert.equal(s.balance(),10);await assert.rejects(returnOugonCoins(s.db,member,crypto.randomUUID(),[id],100));assert.equal(s.balance(),10);await depositOugonCoins(s.db,member,crypto.randomUUID(),true);assert.equal(s.balance(),0);await assert.rejects(depositOugonCoins(s.db,member,crypto.randomUUID(),true));assert.equal(s.balance(),0);s.sqlite.close()});
test('fun entry refuses partial charge below ten',async()=>{const s=setup(9);await assert.rejects(depositOugonCoins(s.db,member,crypto.randomUUID(),true));assert.equal(s.balance(),9);s.sqlite.close()});
