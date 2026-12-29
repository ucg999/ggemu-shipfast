import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {settleKof97,kof97Order,KOF97_MODE,KOF97_STAKES,KOF97_OROCHI_FIGHTERS} from './kof97-challenge.server.ts'

function setup(balance=1000){
 const sqlite=new DatabaseSync(':memory:')
 sqlite.exec('CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key))')
 sqlite.prepare('INSERT INTO members(id,coin_balance) VALUES (?,?)').run('alice',balance)
 sqlite.prepare('INSERT INTO members(id,coin_balance) VALUES (?,?)').run('bob',1000)
 const db:any={prepare:(sql:string)=>({bind:(...args:any[])=>({first:async()=>sqlite.prepare(sql).get(...args)||null,run:async()=>sqlite.prepare(sql).run(...args)})}),transaction:async(fn:any)=>{sqlite.exec('BEGIN');try{const result=await fn(db);sqlite.exec('COMMIT');return result}catch(error){sqlite.exec('ROLLBACK');throw error}}}
 return {db,sqlite,balance:()=>Number((sqlite.prepare('SELECT coin_balance FROM members WHERE id=?').get('alice') as any).coin_balance),rows:()=>Number((sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get() as any).n)}
}
const ticket='11111111-1111-4111-8111-111111111111'
const start=(db:any,stake=10)=>settleKof97(db,'alice',{action:'start',mode:KOF97_MODE,ticket,fighter:'kyo',stake},1000)
async function win(db:any,count:number){
 for(let n=1;n<=count;n++){
  if(n>1)await settleKof97(db,'alice',{action:'continue',ticket,clears:n-1},n*2000)
  await settleKof97(db,'alice',{action:'progress',ticket,clears:n,frames:200*n},1000+n*2000)
 }
}
test('all four stakes and all six cashout multipliers use the original entry; repeated settlement never pays twice',async()=>{
 for(const stake of KOF97_STAKES)for(let clears=1;clears<=6;clears++){
  const t=setup();const first=await start(t.db,stake);const repeat=await start(t.db,stake)
  assert.equal(t.balance(),1000-stake);assert.deepEqual(first.order,repeat.order)
  await win(t.db,clears)
  assert.equal(t.balance(),1000-stake)
  const result=await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:clears===6?'win':'cashout',stake:10000,clears:6},20000)
  assert.equal(result.amount,stake*[0,1,2,3,5,8,10][clears]);assert.equal(t.balance(),1000-stake+result.amount!)
  await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'loss'},21000)
  await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'win'},22000)
  assert.equal(t.balance(),1000-stake+result.amount!)
  t.sqlite.close()
 }
})
test('a loss after continuing forfeits the entry and every unclaimed reward',async()=>{
 for(const clears of [0,1,2,5]){
  const t=setup();await start(t.db);await win(t.db,clears)
  if(clears){await settleKof97(t.db,'alice',{action:'continue',ticket,clears},19000);await assert.rejects(settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'cashout'},20000),/已继续/)}
  const result=await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'loss',clears:6},21000)
  assert.equal(result.amount,0);assert.equal(t.balance(),990)
  await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'cashout'},22000);assert.equal(t.balance(),990);t.sqlite.close()
 }
})
test('invalid stakes, excluded characters, changed tickets and insufficient funds never debit',async()=>{
 const t=setup(50)
 for(const stake of [0,2,-1,10001,NaN,'10'])await assert.rejects(settleKof97(t.db,'alice',{action:'start',mode:KOF97_MODE,ticket,fighter:'kyo',stake:stake as number}),/投币/)
 for(const fighter of ['orochi-iori','orochi-leona','orochi-yashiro','orochi-shermie','orochi-chris','orochi'])await assert.rejects(settleKof97(t.db,'alice',{action:'start',mode:KOF97_MODE,ticket,fighter,stake:1}),/人物/)
 await assert.rejects(start(t.db,100),/不足/);assert.equal(t.balance(),50);assert.equal(t.rows(),0)
 await start(t.db,10);await assert.rejects(start(t.db,50),/不匹配/);assert.equal(t.balance(),40);t.sqlite.close()
})
test('progress requires sequential victories, sufficient frames and time, and a deliberate continue',async()=>{
 const t=setup();await start(t.db)
 await assert.rejects(settleKof97(t.db,'alice',{action:'progress',ticket,clears:1,frames:10},5000),/尚未/)
 await assert.rejects(settleKof97(t.db,'alice',{action:'progress',ticket,clears:1,frames:200},1100),/尚未/)
 await assert.rejects(settleKof97(t.db,'alice',{action:'progress',ticket,clears:2,frames:400},5000),/尚未/)
 await win(t.db,1);const n=t.rows()
 await settleKof97(t.db,'alice',{action:'progress',ticket,clears:1,frames:200},6000);assert.equal(t.rows(),n)
 await assert.rejects(settleKof97(t.db,'alice',{action:'progress',ticket,clears:2,frames:400},6000),/先选择/)
 await assert.rejects(settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'win'},6000),/尚未/)
 await settleKof97(t.db,'alice',{action:'continue',ticket,clears:1},6000)
 await settleKof97(t.db,'alice',{action:'continue',ticket,clears:1},6001);assert.equal(t.rows(),n+1);t.sqlite.close()
})
test('no-ticket and cross-account claims fail; runtime interruption refunds only the entry once',async()=>{
 const t=setup();await assert.rejects(settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'cashout'}),/不存在/)
 await start(t.db);await win(t.db,2)
 await assert.rejects(settleKof97(t.db,'bob',{action:'finish',ticket,outcome:'cashout'}),/不存在/)
 await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'cancel'},20000);assert.equal(t.balance(),1000)
 await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'cashout'},21000);assert.equal(t.balance(),1000);t.sqlite.close()
})
test('overflow preserves pending winnings and receipts so settlement can be retried',async()=>{
 const t=setup(999990);await start(t.db);await win(t.db,2)
 const n=t.rows();await assert.rejects(settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'cashout'},20000),/空间/)
 assert.equal(t.balance(),999980);assert.equal(t.rows(),n)
 t.sqlite.prepare('UPDATE members SET coin_balance=900000 WHERE id=?').run('alice')
 await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'cashout'},21000);assert.equal(t.balance(),900020);t.sqlite.close()
})
test('first five opponents shuffle without repeats; Orochi always stays last',()=>{
 const orders=new Set<string>();for(let n=0;n<100;n++){const order=kof97Order();assert.deepEqual(order.slice(0,5).sort(),[0,1,2,3,4]);assert.equal(order[5],5);orders.add(order.join(','))}assert(orders.size>1)
})

async function unlock(db:any,stake=10){await start(db,stake);await win(db,6);return settleKof97(db,'alice',{action:'finish',ticket,outcome:'win'},20000)}
test('Orochi mode requires this account to defeat all six bosses; no unlock for a partial cashout or a loss',async()=>{
 const t=setup();await assert.rejects(settleKof97(t.db,'alice',{action:'orochi-start',ticket}),/解锁/)
 await start(t.db);await win(t.db,2);await settleKof97(t.db,'alice',{action:'finish',ticket,outcome:'cashout'},20000)
 await assert.rejects(settleKof97(t.db,'alice',{action:'orochi-start',ticket}),/解锁/);t.sqlite.close()
 const p=setup();await unlock(p.db);await assert.rejects(settleKof97(p.db,'bob',{action:'orochi-start',ticket}),/解锁/);p.sqlite.close()
})
test('all four stakes unlock one free 35-person run; each win awards the original stake once',async()=>{
 for(const stake of KOF97_STAKES){
  const t=setup();await unlock(t.db,stake);const initial=t.balance(),opened=await settleKof97(t.db,'alice',{action:'orochi-start',ticket},21000)
  assert.equal(t.balance(),initial);assert.equal(opened.amount,0);assert.equal(opened.order!.length,35);assert.deepEqual([...opened.order!].sort(),[...KOF97_OROCHI_FIGHTERS].sort())
  const duplicate=await settleKof97(t.db,'alice',{action:'orochi-start',ticket},22000);assert.deepEqual(duplicate.order,opened.order)
  for(let clears=1;clears<=35;clears++){
   const body={action:'orochi-progress',ticket,clears,frames:clears*200,opponent:opened.order![clears-1] as string,stake:99999}
   const result=await settleKof97(t.db,'alice',body,21000+clears*2000);assert.equal(result.amount,stake);assert.equal(t.balance(),initial+stake*clears)
   await settleKof97(t.db,'alice',body,21001+clears*2000);assert.equal(t.balance(),initial+stake*clears)
  }
  await settleKof97(t.db,'alice',{action:'orochi-finish',ticket,outcome:'win'},100000)
  await settleKof97(t.db,'alice',{action:'orochi-finish',ticket,outcome:'loss'},110000);assert.equal(t.balance(),1000+9*stake+35*stake)
  await assert.rejects(settleKof97(t.db,'alice',{action:'orochi-start',ticket},120000),/已结束/);t.sqlite.close()
 }
})
test('Orochi partial wins stay paid after losing; opponent/order/time errors and late new claims cannot pay',async()=>{
 const t=setup();await unlock(t.db);const opened=await settleKof97(t.db,'alice',{action:'orochi-start',ticket},21000)
 await assert.rejects(settleKof97(t.db,'alice',{action:'orochi-progress',ticket,clears:1,frames:200,opponent:'unknown'},24000),/对手/)
 await assert.rejects(settleKof97(t.db,'alice',{action:'orochi-progress',ticket,clears:2,frames:400,opponent:opened.order![1] as string},25000),/尚未/)
 await assert.rejects(settleKof97(t.db,'alice',{action:'orochi-progress',ticket,clears:1,frames:1,opponent:opened.order![0] as string},24000),/尚未/)
 for(let n=1;n<=2;n++)await settleKof97(t.db,'alice',{action:'orochi-progress',ticket,clears:n,frames:n*200,opponent:opened.order![n-1] as string},21000+n*2000)
 assert.equal(t.balance(),1110);const ended=await settleKof97(t.db,'alice',{action:'orochi-finish',ticket,outcome:'loss'},30000);assert.equal(ended.totalAward,20);assert.equal(t.balance(),1110)
 await assert.rejects(settleKof97(t.db,'alice',{action:'orochi-progress',ticket,clears:3,frames:600,opponent:opened.order![2] as string},32000),/已结束/);assert.equal(t.balance(),1110);t.sqlite.close()
})
test('Orochi reward overflow keeps an unpaid win retriable; declining the free mode prevents replay',async()=>{
 const t=setup();await unlock(t.db);const opened=await settleKof97(t.db,'alice',{action:'orochi-start',ticket},21000)
 t.sqlite.prepare('UPDATE members SET coin_balance=999999 WHERE id=?').run('alice')
 const body={action:'orochi-progress',ticket,clears:1,frames:200,opponent:opened.order![0] as string}
 const count=t.rows();await assert.rejects(settleKof97(t.db,'alice',body,24000),/空间/);assert.equal(t.rows(),count);assert.equal(t.balance(),999999)
 t.sqlite.prepare('UPDATE members SET coin_balance=999980 WHERE id=?').run('alice');await settleKof97(t.db,'alice',body,25000);assert.equal(t.balance(),999990)
 await settleKof97(t.db,'alice',body,26000);assert.equal(t.balance(),999990);t.sqlite.close()
 const p=setup();await unlock(p.db);await settleKof97(p.db,'alice',{action:'orochi-finish',ticket,outcome:'cashout'},23000)
 await assert.rejects(settleKof97(p.db,'alice',{action:'orochi-start',ticket},24000),/已结束/);assert.equal(p.balance(),1090);p.sqlite.close()
})
