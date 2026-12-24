import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {JSDOM} from 'jsdom'

function setup(member=false,shared?:Map<string,string>){
 const dom=new JSDOM(fs.readFileSync('public/kof97-boss/index.html','utf8'),{url:'http://localhost:3000/kof97-boss/index.html',runScripts:'outside-only'})
 const w=dom.window as any,store=shared||new Map([['game-adventure-coin-balance','1000']])
 let fault:(key:string,value:string|null)=>void=()=>{},failApi='',bank=1000,ticket:any=null,trial=0
 Object.defineProperty(w,'localStorage',{value:{getItem:(key:string)=>store.get(key)??null,setItem:(key:string,value:string)=>{fault(key,String(value));store.set(key,String(value))},removeItem:(key:string)=>{fault(key,null);store.delete(key)}}})
 Object.defineProperty(w,'crypto',{value:globalThis.crypto});w.AbortSignal=AbortSignal
 Object.defineProperty(w.navigator,'locks',{value:{request:async(_key:string,options:any,fn:any)=>typeof options==='function'?options({}):fn({})}})
 const profile=member?{id:'alice',coinBalance:1000}:null
 w.UcgMemberAccess={member:profile,check:async()=>{if(profile)profile.coinBalance=bank;return profile},login:async()=>profile}
 w.UcgCoinTrial={check:()=>true,consume:()=>{trial++;return true},remaining:()=>5-trial}
 w.fetch=async(_url:string,options:any)=>{
  if(!options.body)return {ok:true,json:async()=>({memberId:'alice',balance:bank})}
  const body=JSON.parse(options.body);let result:any
  if(body.action==='orochi-start'){
   if(ticket?.end?.outcome!=='win'||ticket?.bonus?.ended)return {ok:false,status:400,json:async()=>({error:'尚未解锁或已结束'})}
   ticket.bonus||={order:w.KOF97_DATA.fighters.map((f:any)=>f.id),clears:0,rows:new Map(),ended:false};result={balance:bank,order:ticket.bonus.order}
  }else if(body.action==='orochi-progress'){
   const bonus=ticket.bonus;if(!bonus||bonus.ended)return {ok:false,status:400,json:async()=>({error:'大蛇挑战已结束'})}
   if(!bonus.rows.has(body.clears)){assert.equal(body.clears,bonus.clears+1);assert.equal(body.opponent,bonus.order[body.clears-1]);bank+=ticket.stake;bonus.clears=body.clears;bonus.rows.set(body.clears,ticket.stake)}
   result={balance:bank,amount:ticket.stake,clears:bonus.clears}
  }else if(body.action==='orochi-finish'){
   ticket.bonus||={clears:0};ticket.bonus.ended=true;result={balance:bank,amount:0,clears:ticket.bonus.clears,totalAward:ticket.bonus.clears*ticket.stake}
  }else if(body.action==='start'){
   if(!ticket){bank-=body.stake;ticket={stake:body.stake,clears:0,risk:true,order:[4,3,2,1,0,5]}}
   result={balance:bank,order:ticket.order}
  }else if(body.action==='progress'){ticket.clears=Math.max(ticket.clears,body.clears);ticket.risk=false;result={balance:bank,clears:ticket.clears}}
  else if(body.action==='continue'){ticket.risk=true;result={balance:bank}}
  else{
   if(body.outcome==='cashout'&&ticket.risk)return {ok:false,status:400,json:async()=>({error:'已继续挑战'})}
   if(!ticket.end){const amount=body.outcome==='loss'?0:body.outcome==='cancel'?ticket.stake:ticket.stake*[0,1,2,3,5,8,10][ticket.clears];bank+=amount;ticket.end={amount,balance:bank,outcome:body.outcome,clears:ticket.clears}}
   result=ticket.end
  }
  if(failApi===body.action){failApi='';throw Error('connection lost after commit')}
  return {ok:true,json:async()=>result}
 }
 w.eval(fs.readFileSync('public/kof97-boss/assets/game-data.js','utf8'))
 w.eval(fs.readFileSync('public/kof97-boss/assets/website-wallet.js','utf8'))
 const ready=async()=>{for(let n=0;n<50;n++){if(!w.kof97Pay.busy)return;await new Promise(resolve=>setImmediate(resolve))}throw Error('wallet not ready')}
 const choose=(stake:number)=>w.document.querySelector('[data-stake="'+stake+'"]').click()
 return {w,store,ready,choose,close:()=>w.close(),pay:()=>w.kof97Pay,balance:()=>Number(store.get('game-adventure-coin-balance')),bank:()=>bank,trials:()=>trial,fault:(fn:typeof fault)=>{fault=fn},failApi:(action:string)=>{failApi=action}}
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
  const saved=new Map(a.store);a.close();const b=setup(false,saved);await b.ready();assert.equal(b.balance(),continued?990:1010);assert.equal(b.pay().active,false);b.close()
 }
})
test('member debit/progress response loss retries original receipts without a second debit or award',async()=>{
 const t=setup(true);await t.ready();t.choose(10);t.failApi('start')
 await assert.rejects(t.pay().start('kyo'),/connection lost/);assert.equal(t.bank(),990)
 await t.pay().finish('cancel');assert.equal(t.bank(),1000);await t.pay().finish('cancel');assert.equal(t.bank(),1000);t.close()
 const p=setup(true);await p.ready();p.choose(10);await p.pay().start('kyo');p.failApi('progress')
 await assert.rejects(p.pay().progress(1,200),/connection lost/);await p.pay().progress(1,200);await p.pay().finish('cashout');assert.equal(p.bank(),1000);p.close()
})
test('cashout during a continued battle is rejected without poisoning the subsequent loss settlement',async()=>{
 for(const member of [false,true]){const t=setup(member);await t.ready();t.choose(10);await t.pay().start('kyo');await winTwo(t);await t.pay().continue();await assert.rejects(t.pay().finish('cashout'),/已继续/);await t.pay().finish('loss');assert.equal(member?t.bank():t.balance(),990);t.close()}
})
async function fullClear(t:ReturnType<typeof setup>){t.choose(10);await t.pay().start('kyo');for(let n=1;n<=6;n++){if(n>1)await t.pay().continue();await t.pay().progress(n,n*200)}await t.pay().finish('win')}
test('free Orochi continuation unlocks only after the six-boss clear; each win pays once and loss keeps payouts',async()=>{
 for(const member of [false,true]){
  const t=setup(member);await t.ready();await assert.rejects(t.pay().startOrochi(),/解锁/);await fullClear(t);assert(t.pay().orochiReady);assert.equal(member?t.bank():t.balance(),1090)
  await assert.rejects(t.pay().finish('win'),/35/);assert(t.pay().orochiReady)
  const opened=await t.pay().startOrochi();assert.equal(opened.order.length,35);assert.equal(new Set(opened.order).size,35);assert.equal(member?t.bank():t.balance(),1090)
  await t.pay().progress(1,200,opened.order[0]);assert.equal(member?t.bank():t.balance(),1100)
  await t.pay().progress(1,200,opened.order[0]);assert.equal(member?t.bank():t.balance(),1100)
  await t.pay().continue();await t.pay().progress(2,400,opened.order[1]);assert.equal(member?t.bank():t.balance(),1110)
  await t.pay().continue();const ended=await t.pay().finish('loss');assert.equal(ended.totalAward,20);assert.equal(member?t.bank():t.balance(),1110);assert.equal(t.trials(),1);assert.equal(t.pay().active,false);t.close()
 }
})
test('all 35 Orochi wins pay separately without another entry fee, then the ticket ends',async()=>{
 const t=setup();await t.ready();await fullClear(t);const opened=await t.pay().startOrochi();for(let n=1;n<=35;n++){if(n>1)await t.pay().continue();await t.pay().progress(n,n*200,opened.order[n-1]);assert.equal(t.balance(),1090+n*10)}
 const result=await t.pay().finish('win');assert.equal(result.totalAward,350);assert.equal(t.balance(),1440);assert.equal(t.pay().active,false);await t.pay().finish('win');assert.equal(t.balance(),1440);t.close()
})
test('Orochi reward storage failure or a dropped member response can retry without losing or doubling a win',async()=>{
 const t=setup();await t.ready();await fullClear(t);const opened=await t.pay().startOrochi();t.fault((key,value)=>{if(key==='game-adventure-coin-balance'&&value==='1100'){t.fault(()=>{});throw Error('reward storage failed')}})
 await assert.rejects(t.pay().progress(1,200,opened.order[0]),/reward storage failed/);await t.pay().progress(1,200,opened.order[0]);assert.equal(t.balance(),1100);await t.pay().finish('loss');assert.equal(t.balance(),1100);t.close()
 const p=setup(true);await p.ready();await fullClear(p);const order=await p.pay().startOrochi();p.failApi('orochi-progress');await assert.rejects(p.pay().progress(1,200,order.order[0]),/connection lost/);await p.pay().progress(1,200,order.order[0]);assert.equal(p.bank(),1100);await p.pay().finish('loss');assert.equal(p.bank(),1100);p.close()
})
test('an unlocked free entry survives reload without paying the base clear twice',async()=>{
 const a=setup();await a.ready();await fullClear(a);const saved=new Map(a.store);a.close();const b=setup(false,saved);await b.ready();assert(b.pay().orochiReady);assert.equal(b.balance(),1090);await b.pay().startOrochi();assert.equal(b.balance(),1090);b.close()
})
test('committing a paid Orochi win can fail and retry without paying it again',async()=>{
 const t=setup();await t.ready();await fullClear(t);const opened=await t.pay().startOrochi();t.fault((key,value)=>{if(key==='ucg-kof97-challenge-v3'&&value?.includes('"phase":"orochi-playing"')&&value.includes('"clears":1')&&value.includes('"progressRequest":null')&&value.includes('"risk":false')){t.fault(()=>{});throw Error('commit failed')}})
 await assert.rejects(t.pay().progress(1,200,opened.order[0]),/commit failed/);assert.equal(t.balance(),1100);await t.pay().progress(1,200,opened.order[0]);assert.equal(t.balance(),1100);await t.pay().finish('loss');assert.equal(t.balance(),1100);t.close()
})
test('ambiguous base settlement and free-entry responses retry the same paid/free tickets',async()=>{
 const t=setup(true);await t.ready();t.choose(10);await t.pay().start('kyo');for(let n=1;n<=6;n++){if(n>1)await t.pay().continue();await t.pay().progress(n,n*200)}
 t.failApi('finish');await assert.rejects(t.pay().finish('win'),/connection lost/);assert.equal(t.bank(),1090);await t.pay().finish('win');assert(t.pay().orochiReady);assert.equal(t.bank(),1090)
 t.failApi('orochi-start');await assert.rejects(t.pay().startOrochi(),/connection lost/);assert(t.pay().orochiReady);const opened=await t.pay().startOrochi();assert.equal(opened.order.length,35);assert.equal(t.bank(),1090);t.close()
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
