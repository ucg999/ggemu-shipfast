import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const pause=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(source,apiName,{balance=100,member=null,storage=new Map(),deferAccount=false,auto=true,dropRefund=false,occupied=false,autoLoad=true}={}){
 if(!storage.has('game-adventure-coin-balance'))storage.set('game-adventure-coin-balance',String(balance));
 const events=new Map();let scenes=0;const balances=[];
 const nodes=new Map();const node=id=>nodes.get(id)||nodes.set(id,{id,textContent:'',disabled:false,value:'1',contentWindow:{__PG_OFFLINE__:{gameReady:true,updateBalance:value=>balances.push(value)}},cloneNode(){scenes++;const next=node(id+'-'+nodes.size);if(autoLoad)queueMicrotask(()=>next.onload?.());return next;},replaceWith(){},remove(){}}).get(id);
 let accountCalls=0;let resolveAccount;const accountGate=deferAccount?new Promise(resolve=>resolveAccount=resolve):Promise.resolve();let memberBalance=member?.coinBalance||0;let deposits=new Map(),returns=new Map();let calls=[];
 const document={documentElement:{dataset:{autoWallet:String(auto)}},hidden:false,getElementById:node,querySelector:()=>null,dispatchEvent(){}};
 const context={document,window:{requestAnimationFrame:fn=>queueMicrotask(fn),dispatchEvent(){},addEventListener(type,fn){events.set(type,fn);}},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))},navigator:{locks:{request:async(name,arg,callback)=>(callback||arg)(occupied&&name==='ggemu-automatic-coin-game'?null:{})}},crypto,performance:{now:()=>10000},setInterval(){},setTimeout,Event,CustomEvent:Event,AbortSignal,location:{href:''},fetch:async(url,options)=>{
 if(options?.method!=='POST'){accountCalls++;await accountGate;return {ok:true,json:async()=>({member:member?{...member,coinBalance:memberBalance}:null})};}
 const p=JSON.parse(options.body);calls.push({...p,keepalive:options.keepalive});
 if(p.action==='deposit'){let old=deposits.get(p.requestId);if(!old){old={amount:Math.min(p.count,memberBalance)};memberBalance-=old.amount;deposits.set(p.requestId,old);}return {ok:true,json:async()=>({...old,balance:memberBalance})};}
 if(p.action==='cashout'){if(dropRefund){dropRefund=false;throw Error('offline');}if(!returns.has(p.requestId)){memberBalance+=p.count;returns.set(p.requestId,true);}return {ok:true,json:async()=>({balance:memberBalance})};}
 return {ok:true,json:async()=>({ok:true})};
 }};
 vm.runInNewContext(source,context);for(let i=0;i<4;i++)await pause();
 const click=async id=>{node(id).onclick();for(let i=0;i<8;i++)await pause();};
 return {accountCalls:()=>accountCalls,loadFrame:async()=>{for(const n of nodes.values())n.onload?.();for(let i=0;i<6;i++)await pause();},events,nodes,sceneCount:()=>scenes,balances,api:context.window[apiName],storage,node,click,calls,releaseAccount:async()=>{resolveAccount?.();for(let i=0;i<6;i++)await pause();},balance:()=>Number(storage.get('game-adventure-coin-balance')),memberBalance:()=>memberBalance};
}

for(const [name,id,apiName] of [['mahjong-ways','mahjongways','mahjongWaysWallet'],['emoji-riches','emojiriches','emojiRichesWallet'],['wild-bandito','wildbandito','wildBanditoWallet']]) {
 const source=fs.readFileSync(new URL('../../public/'+name+'/wallet.js',import.meta.url),'utf8');
 const journal=kind=>new Map([[id+'-wallet-v1',JSON.stringify({source:kind,memberId:kind==='member'?'a':null,credit:12,invested:12,receipts:['previous'],pending:null})]]);
 test(name+': native load precedes account connection and shows only zero before it',async()=>{
  const t=await setup(source,apiName,{balance:100,storage:journal('browser'),deferAccount:true,autoLoad:false});
  assert.equal(t.sceneCount(),1);assert.equal(t.accountCalls(),0);assert.equal((await t.api.sdk.getBagStatus()).bag_count,0);assert.throws(()=>t.api.begin());assert.equal(t.balance(),100);
  await t.loadFrame();assert.equal(t.accountCalls(),1);assert.equal(t.api.state().ready,true);assert.equal((await t.api.sdk.getBagStatus()).bag_count,112);assert.equal(t.balance(),0);
  await t.releaseAccount();assert.equal(t.sceneCount(),1);assert.equal(t.api.state().credit,112);
 });
 test(name+': native loading screen never initiates the wallet connection',async()=>{
  const t=await setup(source,apiName,{balance:25,autoLoad:false});
  for(const n of t.nodes.values())n.contentWindow.__PG_OFFLINE__.gameReady=false;
  await t.loadFrame();assert.equal(t.accountCalls(),0);assert.equal(t.balance(),25);assert.equal((await t.api.sdk.getBagStatus()).bag_count,0);
  for(const n of t.nodes.values())n.contentWindow.__PG_OFFLINE__.gameReady=true;
  await new Promise(resolve=>setTimeout(resolve,300));assert.equal(t.accountCalls(),1);assert.equal(t.api.state().credit,25);
 });
 test(name+': member recovery downloads first but cannot wager unverified funds',async()=>{
  const t=await setup(source,apiName,{balance:0,storage:journal('member'),deferAccount:true,member:{id:'a',coinBalance:100}});
  assert.equal(t.sceneCount(),1);assert.equal(t.api.state().ready,false);assert.throws(()=>t.api.begin());assert.equal((await t.api.sdk.getBagStatus()).bag_count,0);assert.equal(t.memberBalance(),100);assert.equal(t.calls.length,0);
  await t.releaseAccount();assert.equal((await t.api.sdk.getBagStatus()).bag_count,0);assert.equal(t.memberBalance(),112);assert.equal(t.sceneCount(),1);assert.equal(t.calls.filter(c=>c.action==='cashout').length,1);
 });
 test(name+': wrong member cannot unlock or mutate the old wallet',async()=>{
  const t=await setup(source,apiName,{balance:0,storage:journal('member'),member:{id:'other',coinBalance:100}});
  assert.equal(t.sceneCount(),1);assert.equal(t.api.state().ready,false);assert.equal(t.calls.length,0);assert.equal((await t.api.sdk.getBagStatus()).bag_count,0);assert.equal(t.memberBalance(),100);
 });
 test(name+': leaving before native load does not connect or change old funds',async()=>{
  const storage=journal('member'),old=storage.get(id+'-wallet-v1');const t=await setup(source,apiName,{balance:0,storage,member:{id:'a',coinBalance:100},autoLoad:false});
  t.events.get('pagehide')();await t.loadFrame();assert.equal(t.accountCalls(),0);assert.equal(t.calls.length,0);assert.equal(storage.get(id+'-wallet-v1'),old);
 });
 test(name+': a late account response never resets an active native round',async()=>{
  const t=await setup(source,apiName,{balance:100,storage:journal('browser'),deferAccount:true});
  t.api.roundEnded(true);const syncs=t.balances.length;await t.api.sdk.settle([{type:'debit',amount:1}]);await t.releaseAccount();assert.equal(t.api.state().credit,111);assert.equal(t.balances.length,syncs);assert.equal(t.sceneCount(),1);
 });
}
