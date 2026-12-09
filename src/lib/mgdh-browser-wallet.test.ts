import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {setImmediate} from 'node:timers/promises';

async function setup({browser=3,member=true,record=null as any,payout=true,dropDepositReply=false,dropRefundReply=false}={}){
 const storage=new Map<string,string>([['game-adventure-coin-balance',String(browser)]]);
 if(record)storage.set('mgdh-wallet-v1',JSON.stringify(record));
 const native={credit:0,inHand:false},nodes:any={},events:any={},receipts=new Map(),returns=new Map();
 let memberCoins=5,deposits=0,refunds=0,depositDropped=false,refundDropped=false;
 const account=member?{id:'member-a',coinBalance:memberCoins}:null;
 const context:any={console,crypto,AbortSignal,CustomEvent:class {},setInterval:()=>1,setTimeout:(fn)=>setTimeout(fn,0),localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))},dispatchEvent:()=>{},addEventListener:(key,fn)=>(events[key]??=[]).push(fn),document:{querySelector:selector=>nodes[selector]??={disabled:false},getElementById:id=>nodes[id]??={textContent:''}},navigator:{locks:{request:(_key,options,callback)=>typeof options==='function'?options():callback({})}},__arcadeGame:{loaded:true,paused:false},mgdhNative:{read:()=>native},mgdhPulse:code=>{if(code==='Digit5')native.credit++;if(code==='Digit4'&&payout)native.credit=0;},mgdhAccount:{ready:Promise.resolve(),view:()=>({member:account}),balance:value=>{if(account)account.coinBalance=value;}},fetch:async(_url,options)=>{
  const body=JSON.parse(options.body);
  assert.equal(body.expectedMember,'member-a');
  if(body.action==='deposit'){
   if(!receipts.has(body.requestId)){deposits++;memberCoins--;receipts.set(body.requestId,1);}
   if(dropDepositReply&&!depositDropped){depositDropped=true;throw Error('timeout');}
   return {ok:true,json:async()=>({amount:1,balance:memberCoins})};
  }
  if(body.action==='cashout'){
   if(!returns.has(body.requestId)){refunds++;memberCoins+=body.count;returns.set(body.requestId,body.count);}
   if(dropRefundReply&&!refundDropped){refundDropped=true;throw Error('timeout');}
   return {ok:true,json:async()=>({amount:body.count,balance:memberCoins})};
  }
  throw Error('Unexpected API action');
 }};context.window=context;
 vm.runInNewContext(fs.readFileSync(new URL('../../public/arcade-mgdh/wallet.js',import.meta.url),'utf8'),context);
 for(let i=0;i<20&&!context.mgdhWallet.state().ready;i++)await setImmediate();
 return {wallet:context.mgdhWallet,native,nodes,storage,events,context,browser:()=>Number(storage.get('game-adventure-coin-balance')),member:()=>memberCoins,deposits:()=>deposits,refunds:()=>refunds};
}
test('guest browser deposit uses real balance and native 1:1, cashout returns to browser only',async()=>{
 const s=await setup({member:false});await s.wallet.deposit();assert.equal(s.browser(),2);assert.equal(s.native.credit,1);
 s.native.credit=4;await s.wallet.cashout();assert.equal(s.browser(),6);assert.equal(s.native.credit,0);assert.equal(s.deposits(),0);await s.wallet.cashout();assert.equal(s.browser(),6);
});
test('browser coin exhaustion settles its remainder before switching to member; sources never mix',async()=>{
 const s=await setup({browser:1});await s.wallet.deposit();assert.equal(s.wallet.state().source,'browser');
 await s.wallet.deposit();assert.equal(s.browser(),1);assert.equal(s.native.credit,1);assert.equal(s.member(),4);assert.equal(s.wallet.state().source,'member');
 s.native.credit=3;await s.wallet.cashout();assert.equal(s.member(),7);assert.equal(s.browser(),1);
});
test('member deposit response loss retries the same receipt without charging or inserting twice',async()=>{
 const s=await setup({browser:0,dropDepositReply:true});await assert.rejects(s.wallet.deposit(),/timeout/);assert.equal(s.member(),4);assert.equal(s.native.credit,0);
 await s.wallet.deposit();assert.equal(s.deposits(),1);assert.equal(s.member(),4);assert.equal(s.native.credit,1);
});
test('member refund response loss retries the saved receipt after native zero without double credit',async()=>{
 const s=await setup({browser:0,dropRefundReply:true});await s.wallet.deposit();s.native.credit=3;
 await assert.rejects(s.wallet.cashout(),/timeout/);assert.equal(s.native.credit,0);assert.equal(s.member(),7);
 await s.wallet.cashout();assert.equal(s.member(),7);assert.equal(s.refunds(),1);
});
test('in-hand payout is refused without changing either wallet and concurrent deposits are blocked',async()=>{
 const s=await setup();const first=s.wallet.deposit();await assert.rejects(s.wallet.deposit(),/正在处理/);await first;
 s.native.inHand=true;await assert.rejects(s.wallet.cashout(),/本局尚未结束/);assert.equal(s.native.credit,1);assert.equal(s.browser(),2);
});
test('failed native payout preserves bank and journal, then retries the same amount',async()=>{
 const s=await setup({payout:false});await s.wallet.deposit();await assert.rejects(s.wallet.cashout(),/请重试/);
 assert.equal(s.browser(),2);assert.equal(s.native.credit,1);assert.equal(JSON.parse(s.storage.get('mgdh-wallet-v1')!).payout.amount,1);
 s.native.credit=0;await s.wallet.cashout();assert.equal(s.browser(),3);
});
test('fresh native instance forfeits inserted credit but returns uninserted pending funding',async()=>{
 const base={source:'browser',owner:null,rankMember:null,tickets:[],invested:2,pending:null,payout:null,refund:null};
 const closed=await setup({browser:1,record:base});assert.equal(closed.browser(),1);assert.equal(closed.wallet.state().invested,0);
 const pending=await setup({browser:1,record:{...base,pending:{id:crypto.randomUUID(),paid:true}}});assert.equal(pending.browser(),2);
});

 test('selected browser batches insert exactly the charged amount and refund all credits',async()=>{
  for(const amount of [10,100]){const s=await setup({browser:200,member:false});s.nodes['coin-amount'].value=String(amount);await s.wallet.deposit();assert.equal(s.browser(),200-amount);assert.equal(s.native.credit,amount);assert.equal(s.wallet.state().invested,amount);await s.wallet.cashout();assert.equal(s.browser(),200);}
 });
 test('batch uses remaining browser balance for a guest and recovers undelivered funding',async()=>{
  const s=await setup({browser:7,member:false});s.nodes['coin-amount'].value='10';await s.wallet.deposit();assert.equal(s.browser(),0);assert.equal(s.native.credit,7);
  const recovered=await setup({browser:0,record:{source:'browser',owner:null,tickets:[],invested:10,pending:{paid:true,amount:10,delivered:3},refund:null,payout:null}});assert.equal(recovered.browser(),7);
 });

test('browser-only refuses new member funding when browser coins are empty',async()=>{const t=await setup({browser:0,member:true});await assert.rejects(t.wallet.deposit(),/不足/);assert.equal(t.native.credit,0);assert.equal(t.member(),5);assert.equal(t.deposits(),0)});
