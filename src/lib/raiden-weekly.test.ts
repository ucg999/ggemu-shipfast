import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {reserveRaidenCoins,activateRaidenCoin,purchaseRaidenCoin,saveRaidenWeekly,settleRaidenWeeks,claimRaidenWeekly,raidenWeek} from './raiden-weekly.ts'
import type {DatabaseLike,DatabaseStatement} from './postgres-d1.server.ts'

function setup(){
 const sqlite=new DatabaseSync(':memory:')
 sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);INSERT INTO members(id,coin_balance) VALUES('member',100);
 CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));
 CREATE TABLE raiden_players(actor_key TEXT PRIMARY KEY,member_id TEXT,display_name TEXT);
 CREATE TABLE raiden_coin_receipts(request_id TEXT PRIMARY KEY,actor_key TEXT,funding TEXT,period_key TEXT,created_ms INTEGER);
 CREATE TABLE raiden_weekly_scores(period_key TEXT,actor_key TEXT,best_score INTEGER,achieved_ms INTEGER,PRIMARY KEY(period_key,actor_key));
 CREATE TABLE raiden_weekly_awards(period_key TEXT PRIMARY KEY,actor_key TEXT,amount INTEGER DEFAULT 2000,claimed INTEGER DEFAULT 0,claim_request TEXT);`)
 function prepare(source:string,values:unknown[]=[]):DatabaseStatement{return{bind:(...args)=>prepare(source,args),first:async<T>()=>(sqlite.prepare(source).get(...values as never[]) as T)??null,all:async<T>()=>({results:sqlite.prepare(source).all(...values as never[]) as T[]}),run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(source).run(...values as never[]).changes)}})}}
 let tail:Promise<unknown>=Promise.resolve()
 const db:DatabaseLike={prepare,batch:async statements=>Promise.all(statements.map(s=>s.run())),transaction:operation=>{const result=tail.then(async()=>{sqlite.exec('BEGIN');try{const value=await operation(db);sqlite.exec('COMMIT');return value}catch(error){sqlite.exec('ROLLBACK');throw error}});tail=result.catch(()=>{});return result}}
 return{db,sqlite}
}
const now=Date.parse('2026-11-10T04:00:00Z')
test('Beijing weeks roll over exactly on Monday midnight',()=>{
 assert.equal(raidenWeek(Date.parse('2026-11-08T15:59:59Z')),'2026-11-02')
 assert.equal(raidenWeek(Date.parse('2026-11-08T16:00:00Z')),'2026-11-09')
})
test('concurrent retry of one coin charges the member once and writes one receipt',async()=>{
 const{db,sqlite}=setup()
 await Promise.all(Array.from({length:10},()=>purchaseRaidenCoin(db,'member:member','member','会员','same-request','member',now)))
 assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,99)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
 await assert.rejects(purchaseRaidenCoin(db,'guest:other',null,'游客','same-request','browser',now))
 sqlite.exec('UPDATE members SET coin_balance=0')
 await assert.rejects(purchaseRaidenCoin(db,'member:member','member','会员','cannot-pay','member',now))
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM raiden_coin_receipts WHERE request_id='cannot-pay'").get()!.n,0)
})
test('weekly scores require a matching current-week coin; old and forged tickets cannot replay historical highs',async()=>{
 const{db,sqlite}=setup()
 await purchaseRaidenCoin(db,'member:member',null,'游客','paid','browser',now)
 await saveRaidenWeekly(db,'member:member','forged',999999,now)
 await saveRaidenWeekly(db,'guest:b','paid',999999,now)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM raiden_weekly_scores').get()!.n,0)
 await saveRaidenWeekly(db,'member:member','paid',100,now)
 await saveRaidenWeekly(db,'member:member','paid',90,now+1000)
 assert.equal(sqlite.prepare('SELECT best_score FROM raiden_weekly_scores').get()!.best_score,100)
 await saveRaidenWeekly(db,'member:member','paid',999999,now+7*86400000)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM raiden_weekly_scores').get()!.n,1)
})
async function awardFixture(member:boolean){const result=setup();const actor=member?'member:member':'guest:a';await purchaseRaidenCoin(result.db,actor,member?'member':null,'冠军','ticket','browser',now);await saveRaidenWeekly(result.db,actor,'ticket',1000,now);await settleRaidenWeeks(result.db,'2026-11-16');return{...result,actor}}
test('weekly ties use first achievement, award 1000 and repeated settlements remain stable',async()=>{
 const{db,sqlite}=setup(),actor='member:a'
 await purchaseRaidenCoin(db,actor,'a','冠军','ticket','browser',now)
 await saveRaidenWeekly(db,actor,'ticket',1000,now)
 await purchaseRaidenCoin(db,'member:b','b','第二名','ticket-b','browser',now)
 await saveRaidenWeekly(db,'member:b','ticket-b',1000,now+1)
 await settleRaidenWeeks(db,'2026-11-16')
 const award=sqlite.prepare('SELECT * FROM raiden_weekly_awards').get()!
 assert.equal(award.actor_key,actor);assert.equal(award.amount,1000)
})
test('member weekly reward credits the account and ledger only once under concurrent claims',async()=>{
 const{db,sqlite,actor}=await awardFixture(true)
 await Promise.all(Array.from({length:10},(_,i)=>claimRaidenWeekly(db,actor,'member','2026-11-09','claim-'+i)))
 assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,1100)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
})
test('guests cannot claim weekly rewards',async()=>{
 const{db,actor}=await awardFixture(false)
 await assert.rejects(claimRaidenWeekly(db,actor,null,'2026-11-09','claim'),/请先登录会员账号/)
})
test('full member wallet leaves the weekly award unclaimed for later recovery',async()=>{
 const{db,sqlite,actor}=await awardFixture(true);sqlite.exec('UPDATE members SET coin_balance=999999')
 await assert.rejects(claimRaidenWeekly(db,actor,'member','2026-11-09','claim'))
 assert.equal(sqlite.prepare('SELECT claimed FROM raiden_weekly_awards').get()!.claimed,0)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,0)
})


test('10 member coins reserve in one debit; duplicate batch and retries do not charge again',async()=>{
 const{db,sqlite}=setup();const ids=Array.from({length:10},(_,i)=>'00000000-0000-4000-8000-'+i.toString(16).padStart(12,'0'))
 const values=await Promise.all([reserveRaidenCoins(db,'member:member','member','玩家','device',ids,now),reserveRaidenCoins(db,'member:member','member','玩家','device',ids,now)])
 assert.equal(values[0].tickets.length,10);assert.equal(values[1].tickets.length,10)
 assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,90)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
 await assert.rejects(reserveRaidenCoins(db,'member:member','member','玩家','device',Array.from({length:11},(_,i)=>'10000000-0000-4000-8000-'+i.toString(16).padStart(12,'0')),now))
})

test('reserve only the available balance; no negative balance or free credit on a second device',async()=>{
 const{db,sqlite}=setup();sqlite.exec('UPDATE members SET coin_balance=2')
 const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003']
 const result=await reserveRaidenCoins(db,'member:member','member','玩家','device',ids,now)
 assert.equal(result.tickets.length,2);assert.equal(result.balance,0)
 await assert.rejects(reserveRaidenCoins(db,'member:member','member','玩家','other',ids,now))
 await assert.rejects(reserveRaidenCoins(db,'member:member','member','玩家','other',['10000000-0000-4000-8000-000000000001'],now))
 assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,0)
})

test('unused reserve is not a weekly ticket; activate once in the week actually played',async()=>{
 const{db,sqlite}=setup();const ticket='00000000-0000-4000-8000-000000000001',actor='member:member'
 await reserveRaidenCoins(db,actor,'member','玩家','device',[ticket],now-7*86400000)
 await saveRaidenWeekly(db,actor,ticket,500,now)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM raiden_weekly_scores').get()!.n,0)
 await assert.rejects(activateRaidenCoin(db,actor,'other',ticket,'operation',now))
 await activateRaidenCoin(db,actor,'device',ticket,'operation',now)
 await activateRaidenCoin(db,actor,'device',ticket,'operation',now+7*86400000)
 await assert.rejects(activateRaidenCoin(db,actor,'device',ticket,'other-operation',now))
 await saveRaidenWeekly(db,actor,ticket,500,now)
 assert.equal(sqlite.prepare('SELECT best_score FROM raiden_weekly_scores').get()!.best_score,500)
 assert.equal(sqlite.prepare('SELECT period_key FROM raiden_coin_receipts').get()!.period_key,raidenWeek(now))
 assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,99)
})

test('arcade games isolate weekly tickets, winners and rewards from Raiden',async()=>{
 const {db,sqlite}=setup()
 const actors=['member:member','arcade:dino:member:member','arcade:wof:member:member']
 for(let i=0;i<actors.length;i++){
  const actor=actors[i]
  await purchaseRaidenCoin(db,actor,'member','玩家','scope-ticket-'+i,'browser',now)
  await saveRaidenWeekly(db,actor,'scope-ticket-'+i,1000+i,now)
  await saveRaidenWeekly(db,actor,'scope-ticket-'+((i+1)%actors.length),9000,now)
 }
 const week=raidenWeek(now),next=raidenWeek(now+7*86400000)
 await settleRaidenWeeks(db,next)
 await settleRaidenWeeks(db,'dino:'+next,'dino:')
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM raiden_weekly_awards').get()!.n,2)
 await settleRaidenWeeks(db,'wof:'+next,'wof:')
 for(let i=0;i<actors.length;i++){
  const period=['','dino:','wof:'][i]+week
  assert.equal(sqlite.prepare('SELECT best_score FROM raiden_weekly_scores WHERE period_key=?').get(period)!.best_score,1000+i)
  await claimRaidenWeekly(db,actors[i],'member',period,'scope-claim-'+i)
 }
 assert.equal(sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,3100)
})
