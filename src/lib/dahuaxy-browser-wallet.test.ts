import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {randomUUID} from 'node:crypto'
const script=readFileSync(new URL('../../public/arcade-dahuaxy/wallet.js',import.meta.url),'utf8')
async function flush(){for(let i=0;i<150;i++)await Promise.resolve()}
function setup(options:any={}){
 const state=options.state||{browser:options.memberOnly?0:5,member:20,saved:null,rows:new Map()};let lose=options.lose||'',pulseFail=!!options.pulseFail;
 const game={credit:0,bet:0,inserted:0,paidOut:0},labels:any={},calls:string[]=[];
 const el=(id:string)=>labels[id]||(labels[id]={textContent:'',value:'1'});
 const db={createObjectStore(){},transaction(){const tx:any={objectStore:()=>({put(value:any){state.saved=structuredClone(value);queueMicrotask(()=>tx.oncomplete?.())},get(){const req:any={};queueMicrotask(()=>{req.result=structuredClone(state.saved);req.onsuccess()});return req}})};return tx}};
 const native={read:()=>({...game,canDeposit:!game.bet}),won:()=>0,ready:async()=>{},deposit:async(amount:number)=>{if(pulseFail){pulseFail=false;throw Error('native timeout')}game.credit+=amount;game.inserted+=amount},clear:async()=>{if(game.bet)throw Error('完成本局');game.paidOut+=game.credit;game.credit=0},snapshot:async()=>structuredClone(game),restore:async(value:any)=>Object.assign(game,value),pulse(code:string){if(pulseFail){pulseFail=false;return}if(code==='Digit5'){game.credit++;game.inserted++}else{if(game.bet)return;game.paidOut+=game.credit;game.credit=0}},wait:async(fn:Function)=>{if(!fn())throw Error('native timeout')}};
 const window:any={dahuaxyNative:native,__arcadeGame:{loaded:true,paused:false},addEventListener(){},dispatchEvent(){}};
 runInNewContext(script,{AbortSignal,window,navigator:{locks:{request:async(_name:string,arg:any,fn?:Function)=>(fn||arg)({})}},document:{hidden:false,getElementById:el,querySelectorAll:()=>[]},localStorage:{getItem:()=>String(state.browser),setItem:(_k:string,value:string)=>state.browser=Number(value)},indexedDB:{open(){const req:any={};queueMicrotask(()=>{req.result=db;req.onsuccess()});return req}},crypto:{randomUUID},setInterval(){},CustomEvent:class{},location:{reload(){}},fetch:async(url:string,opts:any)=>{
  if(url==='/api/raiden?game=dahuaxy&account=1'){if(options.accountOffline)throw Error('account offline');return{ok:true,json:async()=>({member:options.guest?null:{id:'member-1',coinBalance:state.member}})}};
  const body=JSON.parse(opts.body);calls.push(body.action);const key=body.action+body.requestId;
  if(!state.rows.has(key)){
   if(body.action==='deposit'){if(state.member<body.count)return{ok:false,json:async()=>({error:'游戏币不足'})};state.member-=body.count}
   else state.member+=body.count;
   state.rows.set(key,true);
  }
  if(lose===body.action){lose='';throw Error('lost response')}
  return{ok:true,json:async()=>({balance:state.member,amount:body.count})};
 }});
 return{state,game,labels,calls,wallet:window.dahuaxyWallet};
}

test('all four browser denominations deliver one native point per coin and return the same coins',async()=>{
 const t=setup({guest:true,state:{browser:5000,member:20,saved:null,rows:new Map()}});await flush();
 for(const amount of [1,10,100,1000]){t.labels['coin-amount'].value=String(amount);await t.wallet.deposit();assert.equal(t.state.browser,5000-amount);assert.equal(t.game.credit,amount);assert.equal(t.wallet.state().invested,amount);await t.wallet.cashout();assert.equal(t.state.browser,5000);assert.equal(t.game.credit,0);}
});
test('member debit and cashout use coins, winnings use one-point units, refund is idempotent',async()=>{
 const t=setup({memberOnly:true});await flush();await t.wallet.deposit();assert.equal(t.state.member,19);assert.equal(t.game.credit,1);
 t.game.credit=375;await t.wallet.cashout();assert.equal(t.state.member,394);assert.equal(t.game.credit,0);await t.wallet.cashout();assert.equal(t.state.member,394);
});
test('browser refund returns all original points one to one and net display uses coins',async()=>{
 const t=setup({guest:true});await flush();await t.wallet.deposit();t.game.credit=250;await t.wallet.cashout();assert.equal(t.state.browser,254);assert.equal(t.game.credit,0);assert.equal(t.labels['earned-coins'].textContent,'+249');
});
test('failed native delivery retries the same paid amount without a second debit',async()=>{
 const t=setup({guest:true,pulseFail:true});await flush();await t.wallet.deposit();assert.equal(t.state.browser,4);assert.equal(t.game.credit,0);await t.wallet.deposit();assert.equal(t.state.browser,4);assert.equal(t.game.credit,1);await t.wallet.cashout();assert.equal(t.state.browser,5);
});
