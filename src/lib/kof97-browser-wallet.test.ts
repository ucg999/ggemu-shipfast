import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {JSDOM} from 'jsdom'

import {DatabaseSync} from 'node:sqlite'
import {previewDatabase} from './raiden-preview-database.server.ts'
import {kof97Pool,settleKof97Pool} from './kof97-pool.server.ts'
function poolFixture(){
 const sql=new DatabaseSync(':memory:')
 sql.exec(fs.readFileSync('migrations/0001_create_leaderboards.sql','utf8'))
 return {db:previewDatabase(sql),sql,now:Date.parse('2026-12-29T00:00:00Z')}
}
function setup(member=false,shared?:Map<string,string>,pool=poolFixture()){
 const dom=new JSDOM(fs.readFileSync('public/kof97-boss/index.html','utf8'),{url:'http://localhost:3000/kof97-boss/index.html',runScripts:'outside-only'})
 const w=dom.window as any,store=shared||new Map([['game-adventure-coin-balance','1000']])
 let fault:(key:string,value:string|null)=>void=()=>{},failApi='',bank=1000,trial=0
 Object.defineProperty(w,'localStorage',{value:{getItem:(key:string)=>store.get(key)??null,setItem:(key:string,value:string)=>{fault(key,String(value));store.set(key,String(value))},removeItem:(key:string)=>{fault(key,null);store.delete(key)}}})
 Object.defineProperty(w,'crypto',{value:globalThis.crypto});w.AbortSignal=AbortSignal
 Object.defineProperty(w.navigator,'locks',{value:{request:async(_key:string,options:any,fn:any)=>typeof options==='function'?options({}):fn({})}})
 const profile=member?{id:'alice',coinBalance:1000}:null
 w.UcgMemberAccess={member:profile,check:async()=>{if(profile)profile.coinBalance=bank;return profile},login:async()=>profile}
 w.UcgCoinTrial={check:()=>true,consume:()=>{trial++;return true},remaining:()=>5-trial}
 w.setInterval=()=>0
 w.fetch=async(_url:string,options:any)=>{
  if(!options.body)return {ok:true,json:async()=>kof97Pool(pool.db,pool.now)}
  const body=JSON.parse(options.body)
  pool.now+=12000
  const result=await settleKof97Pool(pool.db,body,pool.now)
  if(failApi===body.action){failApi='';throw Error('connection lost after commit')}
  return {ok:true,json:async()=>result}
 }
 w.eval(fs.readFileSync('public/kof97-boss/assets/game-data.js','utf8'))
 w.eval(fs.readFileSync('public/kof97-boss/assets/website-wallet.js','utf8'))
 const ready=async()=>{for(let n=0;n<50;n++){if(!w.kof97Pay.busy)return;await new Promise(resolve=>setImmediate(resolve))}throw Error('wallet not ready')}
 const choose=(stake:number)=>w.document.querySelector('[data-stake="'+stake+'"]').click()
 return {w,store,pool,ready,choose,close:()=>w.close(),pay:()=>w.kof97Pay,balance:()=>Number(store.get('game-adventure-coin-balance')),bank:()=>profile?.coinBalance??bank,trials:()=>trial,fault:(fn:typeof fault)=>{fault=fn},failApi:(action:string)=>{failApi=action}}
}
async function winTwo(t:ReturnType<typeof setup>){await t.pay().progress(1,200);await t.pay().continue();await t.pay().progress(2,400)}
test('browser credit write/receipt removal failures can retry without losing or duplicating rewards',async()=>{
 for(const failure of ['credit','receipt']){
  const t=setup();await t.ready();t.choose(10);await t.pay().start('kyo');await winTwo(t)
  t.fault((key,value)=>{if(failure==='credit'&&key==='game-adventure-coin-balance'&&value==='1010'||failure==='receipt'&&key==='ucg-kof97-challenge-v3'&&value===null){t.fault(()=>{});throw Error('storage failed')}})
  await assert.rejects(t.pay().finish('cashout'),/storage failed/)
  await t.pay().finish('cashout');assert.equal(t.balance(),1010);await t.pay().finish('cashout');assert.equal(t.balance(),1010);assert.equal(t.pay().active,false);t.close()
 }
})
test('an interrupted debit can be reconciled and refunded without playing or losing coins',async()=>{
 const t=setup();await t.ready();t.choose(10)
 t.fault((key,value)=>{if(key==='game-adventure-coin-balance'&&value==='990'){t.fault(()=>{});throw Error('debit write failed')}})
 await assert.rejects(t.pay().start('kyo'),/debit write failed/);assert.equal(t.balance(),1000)
 await t.pay().finish('cancel');assert.equal(t.balance(),1000);t.close()
})
test('reloading between rounds cashes out; reloading after continue loses the unclaimed reward',async()=>{
 for(const continued of [false,true]){
  const a=setup();await a.ready();a.choose(10);await a.pay().start('kyo');await winTwo(a);if(continued)await a.pay().continue()
  const saved=new Map(a.store);a.close();const b=setup(false,saved,a.pool);await b.ready();assert.equal(b.balance(),continued?990:1010);assert.equal(b.pay().active,false);b.close()
 }
})
test('lost pool entry response never debits browser or member coins or spends a trial',async()=>{
 const t=setup(true);await t.ready();t.choose(10);t.failApi('pool-start')
 await assert.rejects(t.pay().start('kyo'),/connection lost/)
 assert.equal(t.bank(),1000);assert.equal(t.balance(),1000);assert.equal(t.trials(),0);assert.equal(t.pay().active,false);t.close()
})
test('cashout during a continued battle is rejected without poisoning the subsequent loss settlement',async()=>{
 for(const member of [false,true]){const t=setup(member);await t.ready();t.choose(10);await t.pay().start('kyo');await winTwo(t);await t.pay().continue();await assert.rejects(t.pay().finish('cashout'),/已继续/);await t.pay().finish('loss');assert.equal(t.balance(),990);t.close()}
})
async function fullClear(t:ReturnType<typeof setup>){t.choose(10);await t.pay().start('kyo');for(let n=1;n<=6;n++){if(n>1)await t.pay().continue();await t.pay().progress(n,n*200)}await t.pay().finish('win')}
test('free Orochi continuation unlocks only after the six-boss clear; each win pays once and loss keeps payouts',async()=>{
 for(const member of [false,true]){
  const t=setup(member);await t.ready();await assert.rejects(t.pay().startOrochi(),/解锁/);await fullClear(t);assert(t.pay().orochiReady);assert.equal(t.balance(),1090)
  await assert.rejects(t.pay().finish('win'),/35/);assert(t.pay().orochiReady)
  const opened=await t.pay().startOrochi();assert.equal(opened.order.length,35);assert.equal(new Set(opened.order).size,35);assert.equal(t.balance(),1090)
  await t.pay().progress(1,200,opened.order[0]);assert.equal(t.balance(),1100)
  await t.pay().progress(1,200,opened.order[0]);assert.equal(t.balance(),1100)
  await t.pay().continue();await t.pay().progress(2,400,opened.order[1]);assert.equal(t.balance(),1110)
  await t.pay().continue();const ended=await t.pay().finish('loss');assert.equal(ended.totalAward,20);assert.equal(t.balance(),1110);assert.equal(t.trials(),1);assert.equal(t.pay().active,false);t.close()
 }
})
test('all 35 Orochi wins pay separately without another entry fee, then the ticket ends',async()=>{
 const t=setup();await t.ready();await fullClear(t);const opened=await t.pay().startOrochi();for(let n=1;n<=35;n++){if(n>1)await t.pay().continue();await t.pay().progress(n,n*200,opened.order[n-1]);assert.equal(t.balance(),1090+n*10)}
 const result=await t.pay().finish('win');assert.equal(result.totalAward,350);assert.equal(t.balance(),1440);assert.equal(t.pay().active,false);await t.pay().finish('win');assert.equal(t.balance(),1440);t.close()
})
test('Orochi reward storage failure or a dropped pool response can retry without losing or doubling a win',async()=>{
 const t=setup();await t.ready();await fullClear(t);const opened=await t.pay().startOrochi();t.fault((key,value)=>{if(key==='game-adventure-coin-balance'&&value==='1100'){t.fault(()=>{});throw Error('reward storage failed')}})
 await assert.rejects(t.pay().progress(1,200,opened.order[0]),/reward storage failed/);await t.pay().progress(1,200,opened.order[0]);assert.equal(t.balance(),1100);await t.pay().finish('loss');assert.equal(t.balance(),1100);t.close()
 const p=setup(true);await p.ready();await fullClear(p);const order=await p.pay().startOrochi();p.failApi('pool-orochi');await assert.rejects(p.pay().progress(1,200,order.order[0]),/connection lost/);await p.pay().progress(1,200,order.order[0]);assert.equal(p.balance(),1100);assert.equal(p.bank(),1000);await p.pay().finish('loss');assert.equal(p.balance(),1100);assert.equal(p.bank(),1000);p.close()
})
test('an unlocked free entry survives reload without paying the base clear twice',async()=>{
 const a=setup();await a.ready();await fullClear(a);const saved=new Map(a.store);a.close();const b=setup(false,saved,a.pool);await b.ready();assert(b.pay().orochiReady);assert.equal(b.balance(),1090);await b.pay().startOrochi();assert.equal(b.balance(),1090);b.close()
})
test('committing a paid Orochi win can fail and retry without paying it again',async()=>{
 const t=setup();await t.ready();await fullClear(t);const opened=await t.pay().startOrochi();t.fault((key,value)=>{if(key==='ucg-kof97-challenge-v3'&&value?.includes('"phase":"orochi-playing"')&&value.includes('"clears":1')&&value.includes('"progressRequest":null')&&value.includes('"risk":false')){t.fault(()=>{});throw Error('commit failed')}})
 await assert.rejects(t.pay().progress(1,200,opened.order[0]),/commit failed/);assert.equal(t.balance(),1100);await t.pay().progress(1,200,opened.order[0]);assert.equal(t.balance(),1100);await t.pay().finish('loss');assert.equal(t.balance(),1100);t.close()
})
test('lost settlement response and retry debit the shared pool only once',async()=>{
 const t=setup(true);await t.ready();t.choose(100);await t.pay().start('kyo');await winTwo(t)
 t.failApi('pool-claim');await assert.rejects(t.pay().finish('cashout'),/connection lost/)
 assert.equal(t.balance(),900);assert.equal((await kof97Pool(t.pool.db,t.pool.now)).remaining,9800)
 await t.pay().finish('cashout');assert.equal(t.balance(),1100);assert.equal(t.pay().remaining,9800);t.close()
})

test('new signed-in games use browser coins for six wins and the free round', async () => {
 for (const stake of [1,10,50,100]) {
  const t=setup(true)
  try {
   await t.ready()
   t.choose(stake)
   await t.pay().start('kyo')
   for (let n=1;n<=6;n++) {
    if(n>1) await t.pay().continue()
    assert.equal(await t.pay().progress(n,n*200),stake*[0,1,2,3,5,8,10][n])
   }
   await t.pay().finish('win')
   assert.equal(t.balance(),1000+9*stake)
   const opened=await t.pay().startOrochi()
   await t.pay().progress(1,200,opened.order[0])
   await t.pay().progress(1,200,opened.order[0])
   assert.equal(t.balance(),1000+9*stake+stake)
   assert.equal(t.bank(),1000)
  } finally { t.close() }
 }
})

test('guest and member share gross weekly payouts and settle a simultaneous last claim without overdrawing',async()=>{
 const a=setup(),b=setup(true,undefined,a.pool)
 try{
  await Promise.all([a.ready(),b.ready()])
  for(const t of [a,b]){t.choose(100);await t.pay().start('kyo');await winTwo(t);await t.pay().continue();await t.pay().progress(3,600)}
  const {sql,db,now}=a.pool
  const week=(await kof97Pool(db,now)).resetAt-604800000
  sql.prepare("INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score) VALUES(?,'kof97-pool','pool',9650)").run('kof97-pool:'+week)
  const claims=await Promise.all([a.pay().finish('cashout'),b.pay().finish('cashout')])
  assert.deepEqual(claims.map(r=>r.amount).sort((x,y)=>x-y),[50,300])
  assert.equal(a.balance()+b.balance(),2150);assert.equal(b.bank(),1000)
  assert.equal((await kof97Pool(db,a.pool.now)).remaining,0)
  const before=a.balance(),trials=a.trials()
  await assert.rejects(a.pay().start('kyo'),/发完/)
  assert.equal(a.balance(),before);assert.equal(a.trials(),trials)
 }finally{a.close();b.close()}
})

test('free mode counts only the actual partial or zero grant, including after a retried win',async()=>{
 const t=setup()
 try{
  await t.ready();await fullClear(t);assert.equal(t.pay().remaining,9900)
  const order=await t.pay().startOrochi()
  t.pool.sql.exec("UPDATE leaderboard_submissions SET score=9997 WHERE game_id='kof97-pool'")
  assert.equal(await t.pay().progress(1,200,order.order[0]),3)
  assert.equal(await t.pay().progress(1,200,order.order[0]),3)
  await t.pay().continue();assert.equal(await t.pay().progress(2,400,order.order[1]),0)
  assert.equal(t.balance(),1093);assert.equal(t.pay().totalAward,3)
  assert.equal(t.w.document.getElementById('pool-left').textContent,'已发完')
  assert.equal((await t.pay().finish('cashout')).totalAward,3)
 }finally{t.close()}
})

test('Shanghai Monday 03:00 resets once and retries across weeks keep original receipts',async()=>{
 const {db}=poolFixture(),monday=Date.parse('2027-01-04T03:00:00+08:00')
 const {ticket}=await settleKof97Pool(db,{action:'pool-start',stake:100},monday-20000)
 const body={ticket,action:'pool-claim',clears:3,frames:600,stake:9999}
 await assert.rejects(settleKof97Pool(db,body,monday-19900),/尚未完成/)
 const paid=await settleKof97Pool(db,body,monday-1)
 assert.equal(paid.amount,300);assert.equal(paid.pool.remaining,9700);assert.equal(paid.pool.resetAt,monday)
 assert.equal((await kof97Pool(db,monday)).remaining,10000)
 const retry=await settleKof97Pool(db,body,monday+1)
 assert.equal(retry.amount,300);assert.equal(retry.pool.remaining,10000)
 await assert.rejects(settleKof97Pool(db,{...body,clears:6},monday+1),/已结算/)
 await assert.rejects(settleKof97Pool(db,{...body,action:'pool-orochi',clears:1},monday+5000),/顺序/)
 await assert.rejects(settleKof97Pool(db,{...body,ticket:crypto.randomUUID()},monday+1),/不存在/)
})

test('loss and interruption refund spend nothing, one win spends the full stake',async()=>{
 const t=setup()
 try{
  await t.ready();t.choose(10);await t.pay().start('kyo');await t.pay().finish('cancel')
  assert.equal(t.balance(),1000)
  await t.pay().start('kyo');await t.pay().finish('loss')
  assert.equal(t.balance(),990);assert.equal((await kof97Pool(t.pool.db,t.pool.now)).remaining,10000)
  await t.pay().start('kyo');await t.pay().progress(1,200);await t.pay().finish('cashout')
  assert.equal(t.balance(),990);assert.equal(t.pay().remaining,9990)
  const panel=t.w.document.getElementById('weekly-pool')
  assert.match(panel.textContent,/本周币池9,990\/ 10,000 币/);assert.doesNotMatch(panel.textContent,/重置|03:00/)
 }finally{t.close()}
})
