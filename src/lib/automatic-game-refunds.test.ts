import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const source=stripTypeScriptTypes(fs.readFileSync(new URL('./automatic-game-refunds.ts',import.meta.url),'utf8')).replace('export async function','async function')+';recoverAutomaticGameRefunds';
function setup(sourceType='browser',occupied=false,game='mahjongways',patch={}){const journal={source:sourceType,memberId:'a',credit:12.5,receipts:['ticket'],pending:null,...patch};const values=new Map([[game+'-wallet-v1',JSON.stringify(journal)],['game-adventure-coin-balance','3']]);let fail=true,count=0;const calls=[];const recover=vm.runInNewContext(source,{navigator:{locks:{request:async(name,options,fn)=>(fn||options)(occupied?null:{})}},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},crypto,AbortSignal,window:{dispatchEvent(){}},CustomEvent:class{},fetch:async(url,options)=>{count++;calls.push({url,body:JSON.parse(options.body)});if(fail)throw Error('offline');return{ok:true,json:async()=>({balance:12})}}});return{values,recover,calls,online:()=>fail=false,count:()=>count};}
test('returning to website restores abandoned browser coins once and retains fractional credit',async()=>{const t=setup();await t.recover();await t.recover();assert.equal(t.values.get('game-adventure-coin-balance'),'15');assert.equal(JSON.parse(t.values.get('mahjongways-fractions-v1')!).browser.amount,.5);assert.equal(t.values.get('mahjongways-wallet-v1'),'null');});
test('member refund survives offline exit and retries the saved request once online',async()=>{const t=setup('member');await t.recover();const pending=JSON.parse(t.values.get('mahjongways-wallet-v1')!).pending.id;t.online();let result;await t.recover((id,balance)=>result=[id,balance]);assert.deepEqual(result,['a',12]);await t.recover();assert.equal(t.count(),2);assert(pending);});
test('live games are never refunded by a different website tab',async()=>{const t=setup('browser',true);await t.recover();assert.equal(t.values.get('game-adventure-coin-balance'),'3');});

test('returning directly from Supermarket restores browser coins immediately, including fractional carry',async()=>{
 const t=setup('browser',false,'supermarketspree');await t.recover();await t.recover();
 assert.equal(t.values.get('game-adventure-coin-balance'),'15');assert.equal(t.count(),0);
 assert.equal(JSON.parse(t.values.get('supermarketspree-fractions-v1')!).browser.amount,.5);
 assert.equal(t.values.get('supermarketspree-wallet-v1'),'null');
});

test('Supermarket offline member exit retries only the net settlement with its original receipt',async()=>{
 const t=setup('member',false,'supermarketspree',{offlineMember:true,invested:20,baseMemberBalance:100});
 await t.recover();const request=t.calls[0];assert.equal(request.url,'/api/local-coin-settlement');assert.equal(request.body.delta,-8);
 t.online();let balance;await t.recover((_,value)=>balance=value);await t.recover();
 assert.equal(balance,12);assert.equal(t.count(),2);assert.equal(t.calls[1].body.requestId,request.body.requestId);
 assert.equal(t.values.get('supermarketspree-wallet-v1'),'null');
});

test('unchanged local member exits need no server transaction and pending local deposits never debit twice',async()=>{
 const zero=setup('member',false,'supermarketspree',{offlineMember:true,credit:20,invested:20,baseMemberBalance:100});
 let balance;await zero.recover((_,value)=>balance=value);assert.equal(balance,100);assert.equal(zero.count(),0);
 const pending=setup('member',false,'supermarketspree',{offlineMember:true,credit:5,invested:10,baseMemberBalance:100,pending:{kind:'deposit',id:'deposit',amount:20,requested:20}});
 pending.online();await pending.recover();assert.equal(pending.count(),1);assert.equal(pending.calls[0].url,'/api/local-coin-settlement');assert.equal(pending.calls[0].body.delta,-5);
});

test('a late recovery cannot pay browser coins twice after the game page already finished',async()=>{
 const key='supermarketspree-wallet-v1',values=new Map([[key,JSON.stringify({source:'browser',credit:12.5,receipts:[],pending:null})],['game-adventure-coin-balance','3']]);
 const recover=vm.runInNewContext(source,{crypto,AbortSignal,CustomEvent:class{},window:{dispatchEvent(){}},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},navigator:{locks:{request:async(name,options,fn)=>{
  if(name==='ggemu-browser-coins'){values.set('game-adventure-coin-balance','15');values.set(key,'null');}
  return(fn||options)({});
 }}}});
 await recover();assert.equal(values.get('game-adventure-coin-balance'),'15');
});

function isolatedRecovery(game='mahjongways',journal:any={},options:any={}){
 const key=game+'-wallet-v1',values=new Map<string,string>([[key,JSON.stringify(journal)],['game-adventure-coin-balance',String(options.balance??3)]]);
 if(options.fractions)values.set(game+'-fractions-v1',JSON.stringify(options.fractions));
 const calls:any[]=[],locks:string[]=[];
 const recover=vm.runInNewContext(source,{
  crypto,AbortSignal,CustomEvent:class{},window:{dispatchEvent(){}},
  localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{options.beforeWrite?.(k,v,values);values.set(k,String(v));}},
  navigator:{locks:{request:async(name:string,settings:any,callback:any)=>{locks.push(name);options.beforeLock?.(name,values);return(callback||settings)({});}}},
  fetch:async(url:string,init:any)=>{const body=JSON.parse(init.body);calls.push({url,body});return options.fetch?options.fetch(url,body,values):{ok:true,json:async()=>({amount:body.count,balance:100})};},
 });
 return{key,values,calls,locks,recover};
}

test('all four games retain interrupted browser deposits when another tab changed the balance',async()=>{
 for(const game of ['mahjongways','emojiriches','wildbandito','supermarketspree']){
  const journal={source:'browser',credit:0,invested:0,receipts:[],pending:{kind:'deposit',id:crypto.randomUUID(),requested:100,amount:100,before:1000}};
  const t=isolatedRecovery(game,journal,{balance:901});await t.recover();await t.recover();
  assert.equal(t.values.get('game-adventure-coin-balance'),'901');
  assert.deepEqual(JSON.parse(t.values.get(t.key)!),journal);assert.equal(t.calls.length,0);
  assert(t.locks.includes('ggemu-browser-coins'));
 }
});

test('all four games restore marked browser deposits after other tabs change the balance exactly once',async()=>{
 for(const game of ['mahjongways','emojiriches','wildbandito','supermarketspree'])for(const balance of [901,850]){
  const journal={source:'browser',credit:0,invested:0,receipts:[],pending:{kind:'deposit',id:crypto.randomUUID(),requested:100,amount:100,before:1000,browserApplied:true}};
  const t=isolatedRecovery(game,journal,{balance});await t.recover();await t.recover();
  assert.equal(t.values.get('game-adventure-coin-balance'),String(balance+100));
  assert.equal(t.values.get(t.key),'null');assert.equal(t.calls.length,0);
 }
});

test('marked deposit recovery survives a journal write failure and changed balance without double refund',async()=>{
 let fail=true;
 const journal={source:'browser',credit:0,invested:0,receipts:[],pending:{kind:'deposit',id:crypto.randomUUID(),requested:100,amount:100,before:1000,browserApplied:true}};
 const t=isolatedRecovery('mahjongways',journal,{balance:901,beforeWrite:(key:string,value:string)=>{
  if(key.endsWith('wallet-v1')&&value!=='null'&&JSON.parse(value).pending===null&&fail){fail=false;throw Error('storage unavailable');}
 }});
 await t.recover();assert.equal(t.values.get('game-adventure-coin-balance'),'901');
 assert.deepEqual(JSON.parse(t.values.get(t.key)!),journal);
 t.values.set('game-adventure-coin-balance','902');await t.recover();await t.recover();
 assert.equal(t.values.get('game-adventure-coin-balance'),'1002');assert.equal(t.values.get(t.key),'null');assert.equal(t.calls.length,0);
});

test('ambiguous legacy before balance is retained, while a deposit not yet started is cancelled without a debit',async()=>{
 const pending={kind:'deposit',id:crypto.randomUUID(),requested:10,amount:10,before:100};
 const journal={source:'browser',credit:0,invested:0,receipts:[],pending};
 const ambiguous=isolatedRecovery('mahjongways',journal,{balance:100});await ambiguous.recover();
 assert.deepEqual(JSON.parse(ambiguous.values.get(ambiguous.key)!),journal);assert.equal(ambiguous.values.get('game-adventure-coin-balance'),'100');
 const unstarted=isolatedRecovery('mahjongways',{...journal,pending:{kind:'deposit',id:crypto.randomUUID(),requested:10}},{balance:100});await unstarted.recover();
 assert.equal(unstarted.values.get(unstarted.key),'null');assert.equal(unstarted.values.get('game-adventure-coin-balance'),'100');assert.equal(unstarted.calls.length,0);
});

test('a confirmed browser deposit restores its integer and fractional credit exactly once',async()=>{
 for(const consumed of [false,true]){
  const id=crypto.randomUUID();
  const t=isolatedRecovery('mahjongways',{source:'browser',credit:0,invested:0,receipts:[],pending:{kind:'deposit',id,requested:10,amount:10,before:100,fraction:.7}},{balance:90,fractions:{browser:consumed?{amount:0,id}:{amount:.7,id:'previous'}}});
  await t.recover();await t.recover();
  assert.equal(t.values.get('game-adventure-coin-balance'),'100');assert.equal(t.values.get(t.key),'null');
  assert.equal(JSON.parse(t.values.get('mahjongways-fractions-v1')!).browser.amount,.7);assert.equal(t.calls.length,0);
 }
});

test('a failed fractional refund retries after other balance changes without repeating its integer refund',async()=>{
 let fail=true;
 const t=isolatedRecovery('mahjongways',{source:'browser',credit:12.5,invested:10,receipts:[],pending:null},{beforeWrite:(key:string)=>{if(key.endsWith('fractions-v1')&&fail){fail=false;throw Error('storage unavailable');}}});
 await t.recover();assert.equal(t.values.get('game-adventure-coin-balance'),'15');
 assert.equal(JSON.parse(t.values.get(t.key)!).pending.browserApplied,true);
 t.values.set('game-adventure-coin-balance','16');await t.recover();await t.recover();
 assert.equal(t.values.get('game-adventure-coin-balance'),'16');assert.equal(t.values.get(t.key),'null');
 assert.equal(JSON.parse(t.values.get('mahjongways-fractions-v1')!).browser.amount,.5);
});

test('a failed journal completion after fractional credit never credits that fraction twice',async()=>{
 let fail=true;
 const t=isolatedRecovery('mahjongways',{source:'browser',credit:12.5,invested:10,receipts:[],pending:null},{beforeWrite:(key:string,value:string)=>{if(key.endsWith('wallet-v1')&&value==='null'&&fail){fail=false;throw Error('storage unavailable');}}});
 await t.recover();t.values.set('game-adventure-coin-balance','16');await t.recover();await t.recover();
 assert.equal(t.values.get('game-adventure-coin-balance'),'16');assert.equal(t.values.get(t.key),'null');
 assert.equal(JSON.parse(t.values.get('mahjongways-fractions-v1')!).browser.amount,.5);
});

test('a browser journal replaced before the coin lock is acquired is neither cleared nor refunded',async()=>{
 const newer={source:'browser',credit:100,invested:100,receipts:['new-ticket'],pending:null};
 const t=isolatedRecovery('mahjongways',{source:'browser',credit:12.5,receipts:[],pending:null},{beforeLock:(name:string,values:Map<string,string>)=>{if(name==='ggemu-browser-coins')values.set('mahjongways-wallet-v1',JSON.stringify(newer));}});
 await t.recover();assert.deepEqual(JSON.parse(t.values.get(t.key)!),newer);assert.equal(t.values.get('game-adventure-coin-balance'),'3');
 assert.equal(t.values.get('mahjongways-fractions-v1'),undefined);
});

test('a member refund response cannot erase a newer game record or credit its fractional pocket',async()=>{
 const newer={source:'member',memberId:'a',credit:100,invested:100,receipts:['new-ticket'],pending:null};
 const t=isolatedRecovery('mahjongways',{source:'member',memberId:'a',credit:12.5,receipts:['old-ticket'],pending:null},{fetch:async(_url:string,_body:any,values:Map<string,string>)=>{values.set('mahjongways-wallet-v1',JSON.stringify(newer));return{ok:true,json:async()=>({balance:100})};}});
 await t.recover();assert.deepEqual(JSON.parse(t.values.get(t.key)!),newer);assert.equal(t.values.get('mahjongways-fractions-v1'),undefined);assert.equal(t.calls.length,1);
});

test('a legacy member deposit response cannot overwrite a newer journal',async()=>{
 const newer={source:'member',memberId:'a',credit:100,invested:100,receipts:['new-ticket'],pending:null};
 const t=isolatedRecovery('mahjongways',{source:'member',memberId:'a',credit:0,receipts:[],pending:{kind:'deposit',id:crypto.randomUUID(),requested:10}},{fetch:async(_url:string,_body:any,values:Map<string,string>)=>{values.set('mahjongways-wallet-v1',JSON.stringify(newer));return{ok:true,json:async()=>({amount:10,balance:90})};}});
 await t.recover();assert.deepEqual(JSON.parse(t.values.get(t.key)!),newer);assert.equal(t.calls.length,1);
});
