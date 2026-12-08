import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../public/supermarket-spree/wallet.js',import.meta.url),'utf8');
const pause=()=>new Promise(resolve=>setImmediate(resolve));
async function setup({balance=100,member=null,storage=new Map(),deferAccount=false,auto=true,dropRefund=false,occupied=false,autoLoad=true,trial=null as any,exitSettlement=false}={}){
 if(!storage.has('game-adventure-coin-balance'))storage.set('game-adventure-coin-balance',String(balance));
 const events=new Map();let scenes=0;const balances=[];
 const nodes=new Map();const node=id=>nodes.get(id)||nodes.set(id,{id,textContent:'',disabled:false,value:'1',contentWindow:{__PG_OFFLINE__:{gameReady:true,updateBalance:value=>balances.push(value)}},cloneNode(){scenes++;const next=node(id+'-'+nodes.size);if(autoLoad)queueMicrotask(()=>next.onload?.());return next;},replaceWith(){},remove(){}}).get(id);
 let resolveAccount;const accountGate=deferAccount?new Promise(resolve=>resolveAccount=resolve):Promise.resolve();let memberBalance=member?.coinBalance||0;let deposits=new Map(),returns=new Map();let calls=[];
 const document={documentElement:{dataset:{autoWallet:String(auto),exitSettlement:String(exitSettlement)}},hidden:false,getElementById:node,querySelector:()=>null,dispatchEvent(){}};
 const context={document,window:{UcgCoinTrial:trial,requestAnimationFrame:fn=>queueMicrotask(fn),dispatchEvent(){},addEventListener(type,fn){events.set(type,fn);}},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))},navigator:{locks:{request:async(name,arg,callback)=>(callback||arg)(occupied&&name==='ggemu-automatic-coin-game'?null:{})}},crypto,performance:{now:()=>10000},setInterval(){},setTimeout,Event,CustomEvent:Event,AbortSignal,location:{href:''},fetch:async(url,options)=>{
 if(options?.method!=='POST'){await accountGate;return {ok:true,json:async()=>({member:member?{...member,coinBalance:memberBalance}:null})};}
 const p=JSON.parse(options.body);calls.push({...p,keepalive:options.keepalive});
 if(url==='/api/local-coin-settlement'){if(!returns.has(p.requestId)){memberBalance+=p.delta;returns.set(p.requestId,true);}return {ok:true,json:async()=>({balance:memberBalance})};}
 if(p.action==='deposit'){let old=deposits.get(p.requestId);if(!old){old={amount:Math.min(p.count,memberBalance)};memberBalance-=old.amount;deposits.set(p.requestId,old);}return {ok:true,json:async()=>({...old,balance:memberBalance})};}
 if(p.action==='cashout'){if(dropRefund){dropRefund=false;throw Error('offline');}if(!returns.has(p.requestId)){memberBalance+=p.count;returns.set(p.requestId,true);}return {ok:true,json:async()=>({balance:memberBalance})};}
 return {ok:true,json:async()=>({ok:true})};
 }};
 vm.runInNewContext(source,context);for(let i=0;i<4;i++)await pause();
 const click=async id=>{node(id).onclick();for(let i=0;i<8;i++)await pause();};
 return {events,nodes,sceneCount:()=>scenes,balances,api:context.window.supermarketSpreeWallet,storage,node,click,calls,releaseAccount:async()=>{resolveAccount?.();for(let i=0;i<6;i++)await pause();},balance:()=>Number(storage.get('game-adventure-coin-balance')),memberBalance:()=>memberBalance};
}

test('auto browser funding, full member balance switch, and forced exit refund',async()=>{const t=await setup({balance:2,member:{id:'a',coinBalance:100}});assert.equal(t.balance(),0);assert.equal(t.api.state().credit,2);await t.api.prepare(5);assert.equal(t.balance(),2);assert.equal(t.memberBalance(),0);assert.equal(t.api.state().credit,100);assert.equal(t.sceneCount(),1);await t.events.get('pagehide')();for(let i=0;i<12;i++)await pause();assert.equal(t.memberBalance(),100);assert.equal(t.balance(),2);});
test('guest starts with all browser coins and returns remaining credit at exit',async()=>{const t=await setup({balance:25});assert.equal(t.balance(),0);assert.equal(t.api.state().credit,25);await t.api.sdk.settle([{type:'debit',amount:5}]);t.events.get('pagehide')();for(let i=0;i<12;i++)await pause();assert.equal(t.balance(),20);});

test('only funded coins are visible and simultaneous prepare calls debit a member once',async()=>{const t=await setup({balance:2,member:{id:'a',coinBalance:100}});assert.equal((await t.api.sdk.getBagStatus()).bag_count,2);await Promise.all([t.api.prepare(5),t.api.prepare(5)]);assert.equal(t.calls.filter(c=>c.action==='deposit').length,1);assert.equal((await t.api.sdk.getBagStatus()).bag_count,100);});
test('failed exit refund stays journaled and online recovery refunds exactly once',async()=>{const t=await setup({balance:0,member:{id:'a',coinBalance:100},dropRefund:true});await t.api.prepare(5);t.events.get('pagehide')();for(let i=0;i<12;i++)await pause();assert.equal(t.memberBalance(),0);assert([...t.storage.values()].some(v=>v.includes('"kind":"refund"')));t.events.get('online')();for(let i=0;i<12;i++)await pause();assert.equal(t.memberBalance(),100);t.events.get('online')();for(let i=0;i<12;i++)await pause();assert.equal(t.memberBalance(),100);});

test('another automatic coin game blocks entry without moving any balance',async()=>{const t=await setup({balance:25,member:{id:'a',coinBalance:100},occupied:true});assert.equal(t.balance(),25);assert.equal(t.memberBalance(),100);assert.equal(t.sceneCount(),0);assert.match(t.node('notice').textContent,/已有自动用币游戏/);});

test('active cascade and free spins never reapply the native balance',async()=>{const t=await setup({balance:25});for(const n of t.nodes.values())n.contentWindow.__PG_OFFLINE__.updateBalance=()=>{throw Error('active native round');};t.api.roundEnded(true);await t.api.prepare(5);t.api.begin();t.api.end();assert.equal(t.api.state().credit,25);});


test('guest paid rounds stop at five but free rewards and exit refunds finish',async()=>{
 let used=0;const trial={check:()=>used<5,consume:()=>{if(used>=5)return false;used++;return true;}};
 const t=await setup({balance:25,trial});
 for(let i=0;i<5;i++){t.api.begin();await t.api.sdk.settle([{type:'debit',amount:1}]);t.api.roundEnded(false);t.api.end();}
 assert.equal(used,5);assert.throws(()=>t.api.begin(),/5局/);
 t.api.roundEnded(true);t.api.begin();await t.api.sdk.settle([{type:'credit',amount:3}]);t.api.roundEnded(false);t.api.end();
 assert.equal(used,5);assert.equal(t.api.state().credit,23);
 t.events.get('pagehide')();for(let i=0;i<12;i++)await pause();assert.equal(t.balance(),23);
});
test('member rounds do not consume guest quota',async()=>{
 const trial={check:()=>{throw Error('member checked guest quota')},consume:()=>{throw Error('member consumed guest quota')}};
 const t=await setup({balance:25,member:{id:'a',coinBalance:100},trial});t.api.begin();await t.api.sdk.settle([{type:'debit',amount:1}]);t.api.roundEnded(false);t.api.end();assert.equal(t.api.state().credit,24);
});

test('wallet can initialize while the game iframe is still loading',async()=>{const t=await setup({balance:25,autoLoad:false});assert.equal(t.api.state().ready,true);assert.equal(t.api.state().credit,25);assert.equal(t.balance(),0);assert.equal(t.sceneCount(),1);});

test('local member auto funding and unchanged exit make no financial request',async()=>{
 const t=await setup({balance:0,member:{id:'a',coinBalance:100},exitSettlement:true});
 await t.api.prepare(5);assert.equal(t.api.state().credit,100);assert.equal(t.memberBalance(),100);assert.equal(t.calls.length,0);
 t.events.get('pagehide')();for(let i=0;i<12;i++)await pause();
 assert.equal(t.memberBalance(),100);assert.equal(t.calls.length,0);
});

test('local member spins defer the net debit to one keepalive exit request',async()=>{
 const t=await setup({balance:0,member:{id:'a',coinBalance:100},exitSettlement:true});
 await t.api.prepare(5);await t.api.sdk.settle([{type:'debit',amount:5}]);
 assert.equal(t.memberBalance(),100);assert.equal(t.calls.length,0);
 t.events.get('pagehide')();for(let i=0;i<12;i++)await pause();
 assert.equal(t.memberBalance(),95);assert.equal(t.calls.length,1);assert.equal(t.calls[0].delta,-5);assert.equal(t.calls[0].keepalive,true);
});

test('Supermarket enters with at most 999 browser coins and returns them immediately on exit',async()=>{
 const t=await setup({balance:5000,exitSettlement:true});
 assert.equal(t.api.state().credit,999);assert.equal(t.balance(),4001);
 await t.api.prepare(5);assert.equal(t.api.state().credit,999);
 t.events.get('pagehide')();for(let i=0;i<12;i++)await pause();assert.equal(t.balance(),5000);
});

test('Supermarket member entry reserves 999 locally and a smaller balance uses its actual amount',async()=>{
 const full=await setup({balance:0,member:{id:'a',coinBalance:5000},exitSettlement:true});
 assert.equal(full.api.state().credit,999);assert.equal(full.memberBalance(),5000);assert.equal(full.calls.length,0);
 const small=await setup({balance:0,member:{id:'a',coinBalance:123},exitSettlement:true});
 assert.equal(small.api.state().credit,123);assert.equal(small.memberBalance(),123);assert.equal(small.calls.length,0);
});

test('entry limit leaves spare browser coins available for a later larger bet',async()=>{
 const t=await setup({balance:5000,exitSettlement:true});
 assert.equal(t.api.state().credit,999);await t.api.prepare(1000);
 assert.equal(t.api.state().credit,1000);assert.equal(t.balance(),4000);assert.equal(t.calls.length,0);
});
