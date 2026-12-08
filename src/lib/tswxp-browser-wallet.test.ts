import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {randomUUID} from 'node:crypto'
const script=readFileSync(new URL('../../public/arcade-tswxp/wallet-v20.js',import.meta.url),'utf8')
async function flush(){for(let i=0;i<150;i++)await Promise.resolve()}
function setup(options:any={}){
 const state=options.state||{browser:options.memberOnly?0:5,member:20,saved:null,rows:new Map()};let lose=options.lose||'',pulseFail=!!options.pulseFail;
 const game={credit:0,bet:0,inserted:0,paidOut:0},labels:any={},calls:string[]=[];
 const el=(id:string)=>labels[id]||(labels[id]={textContent:'',value:'1'});
 const db={createObjectStore(){},transaction(){const tx:any={objectStore:()=>({put(value:any){state.saved=structuredClone(value);queueMicrotask(()=>tx.oncomplete?.())},get(){const req:any={};queueMicrotask(()=>{req.result=structuredClone(state.saved);req.onsuccess()});return req}})};return tx}};
 const native={read:()=>({...game,canDeposit:!game.bet}),won:()=>0,ready:async()=>{},deposit:async(amount:number)=>{if(pulseFail){pulseFail=false;throw Error('native timeout')}game.credit+=amount;game.inserted+=amount},clear:async()=>{if(game.bet)throw Error('完成本局');game.paidOut+=game.credit;game.credit=0},snapshot:async()=>structuredClone(game),restore:async(value:any)=>Object.assign(game,value),pulse(code:string){if(pulseFail){pulseFail=false;return}if(code==='Digit5'){game.credit++;game.inserted++}else{if(game.bet)return;game.paidOut+=game.credit;game.credit=0}},wait:async(fn:Function)=>{if(!fn())throw Error('native timeout')}};
 const window:any={tswxpNative:native,__arcadeGame:{loaded:true,paused:false},addEventListener(){},dispatchEvent(){}};
 runInNewContext(script,{AbortSignal,window,navigator:{locks:{request:async(_name:string,arg:any,fn?:Function)=>(fn||arg)({})}},document:{hidden:false,getElementById:el,querySelectorAll:()=>[]},localStorage:{getItem:()=>String(state.browser),setItem:(_k:string,value:string)=>state.browser=Number(value)},indexedDB:{open(){const req:any={};queueMicrotask(()=>{req.result=db;req.onsuccess()});return req}},crypto:{randomUUID},setInterval(){},CustomEvent:class{},location:{reload(){}},fetch:async(url:string,opts:any)=>{
  if(url==='/api/raiden?game=tswxp&account=1'){if(options.accountOffline)throw Error('account offline');return{ok:true,json:async()=>({member:options.guest?null:{id:'member-1',coinBalance:state.member}})}};
  const body=JSON.parse(opts.body);calls.push(body.action);const key=body.action+body.requestId;
  if(!state.rows.has(key)){
   if(body.action==='deposit'){if(state.member<1)return{ok:false,json:async()=>({error:'游戏币不足'})};state.member--}
   else state.member+=body.count;
   state.rows.set(key,true);
  }
  if(lose===body.action){lose='';throw Error('lost response')}
  return{ok:true,json:async()=>({balance:state.member,amount:1})};
 }});
 return{state,game,labels,calls,wallet:window.tswxpWallet};
}
test('browser first, winnings return to browser and repeated refund does not credit twice',async()=>{
 const t=setup({guest:true});await flush();await t.wallet.deposit();assert.equal(t.state.browser,4);assert.equal(t.game.credit,50);assert.equal(t.state.member,20);
 t.game.credit=299;await t.wallet.cashout();assert.equal(t.state.browser,9);assert.equal(t.game.credit,0);await t.wallet.cashout();assert.equal(t.state.browser,9);assert.deepEqual(t.calls,[]);
});
test('native deposit failure recovers after reload without charging twice',async()=>{
 const t=setup({guest:true,pulseFail:true});await flush();await t.wallet.deposit();assert.equal(t.state.browser,4);assert.equal(t.game.credit,0);
 const again=setup({guest:true,state:t.state});await flush();await again.wallet.deposit();assert.equal(again.state.browser,4);assert.equal(again.game.credit,50);await again.wallet.cashout();assert.equal(again.state.browser,5);
});
test('lost member debit returns unspent funds on reentry; submitted refunds reconcile once',async()=>{
 const t=setup({state:{browser:0,member:20,saved:null,rows:new Map()},lose:'deposit'});await flush();await t.wallet.deposit();assert.equal(t.state.member,19);assert.equal(t.game.credit,0);
 const again=setup({state:t.state});await flush();assert.equal(again.state.member,20);await again.wallet.deposit();assert.equal(again.state.member,19);assert.equal(again.game.credit,50);
 again.game.credit=150;await again.wallet.cashout();assert.equal(again.state.member,22);assert.equal(again.game.credit,0);
 const last=setup({state:t.state});await flush();await last.wallet.cashout();assert.equal(last.state.member,22);assert.equal(last.game.credit,0);
});
test('active bet prevents clearing or returning game credit',async()=>{
 const t=setup({guest:true});await flush();await t.wallet.deposit();t.game.bet=1;await t.wallet.cashout();assert.equal(t.game.credit,50);assert.equal(t.state.browser,4);assert.match(t.labels['account-status'].textContent,/完成本局/);
 assert.equal(t.wallet.canPlay(),true);t.game.bet=0;await t.wallet.cashout();assert.equal(t.state.browser,5);
});
test('verified member uses browser funds first, then member funds after settlement',async()=>{
 const t=setup({state:{browser:1,member:20,saved:null,rows:new Map()}});await flush();await t.wallet.deposit();t.game.credit=0;await t.wallet.cashout();assert.equal(t.state.browser,0);assert.equal(t.state.member,20);await t.wallet.deposit();assert.equal(t.state.member,19);assert.equal(t.game.credit,50);
});


test('forced close forfeits only in-game browser credit and never restores the game',async()=>{
 const t=setup({guest:true});await flush();assert.equal(t.labels['member-coins'].textContent,'你还没有账号');await t.wallet.deposit();assert.equal(t.state.browser,4);assert.equal(t.game.credit,50);assert.equal(t.wallet.rankState().memberId,null);
 const reopened=setup({guest:true,state:t.state});await flush();assert.equal(reopened.game.credit,0);await reopened.wallet.cashout();assert.equal(reopened.state.browser,4);assert.deepEqual([...t.calls,...reopened.calls],[]);assert.equal(reopened.state.member,20);
});
test('account lookup outage does not block browser-only coins',async()=>{
 const t=setup({guest:true,accountOffline:true});await flush();await t.wallet.deposit();assert.equal(t.game.credit,50);await t.wallet.cashout();assert.equal(t.state.browser,5);assert.deepEqual(t.calls,[]);
});
test('logged-out player without browser coins cannot receive free credit',async()=>{
 const t=setup({guest:true,state:{browser:0,member:20,saved:null,rows:new Map()}});await flush();await t.wallet.deposit();assert.equal(t.game.credit,0);assert.equal(t.state.browser,0);assert.deepEqual(t.calls,[]);
});

test('forced close closes member receipts at zero without refunding in-game winnings',async()=>{
 const t=setup({memberOnly:true});await flush();await t.wallet.deposit();t.game.credit=500;
 const again=setup({state:t.state});await flush();assert.equal(again.game.credit,0);assert.equal(t.state.member,19);assert.equal(t.state.browser,0);
 const last=setup({state:t.state});await flush();assert.equal(last.state.member,19);assert.deepEqual(last.calls,[]);
});
test('a credited member refund with lost response survives forced close without a duplicate',async()=>{
 const t=setup({memberOnly:true,lose:'cashout'});await flush();await t.wallet.deposit();t.game.credit=150;await t.wallet.cashout();assert.equal(t.state.member,22);
 const again=setup({state:t.state});await flush();assert.equal(again.state.member,22);assert.equal(again.game.credit,0);assert.equal(again.wallet.state().memberId,'member-1');
});
test('exit finishes an interrupted debit before returning it, without charging twice',async()=>{
 const t=setup({memberOnly:true,lose:'deposit'});await flush();await t.wallet.deposit();assert.equal(t.state.member,19);
 await t.wallet.settle();assert.equal(t.game.credit,0);assert.equal(t.state.member,20);assert.equal(t.wallet.canPlay(),true);
});
test('insufficient member funds do not leave a pending debit that locks play',async()=>{
 const t=setup({state:{browser:0,member:0,saved:null,rows:new Map()}});await flush();await t.wallet.deposit();
 assert.equal(t.game.credit,0);assert.equal(t.state.browser,0);assert.equal(t.wallet.canPlay(),true);await t.wallet.settle();
});

test('manual cashouts accumulate net wins and losses separately, excluding deposits and duplicate refunds',async()=>{const t=setup();await flush();await t.wallet.deposit();t.game.credit=150;await t.wallet.cashout();assert.equal(t.wallet.cashoutRankState().row.winsCents,200);await t.wallet.deposit();t.game.credit=0;await t.wallet.cashout();const row=t.wallet.cashoutRankState().row;assert.equal(row.winsCents,200);assert.equal(row.lossesCents,100);await t.wallet.cashout();assert.equal(t.wallet.cashoutRankState().row.lossesCents,100);const next=setup({state:t.state});await flush();assert.equal(next.wallet.cashoutRankState().row.winsCents,200);assert.equal(next.wallet.cashoutRankState().row.lossesCents,100);});
test('automatic session cleanup is not ranked but an explicit refund-and-exit is',async()=>{const t=setup();await flush();await t.wallet.deposit();t.game.credit=100;await t.wallet.settle();assert.equal(t.wallet.cashoutRankState().row,null);await t.wallet.deposit();t.game.credit=150;await t.wallet.settle(true);assert.equal(t.wallet.cashoutRankState().row.winsCents,200);});
test('lost refund acknowledgement recovers the ranking once along with the original receipt',async()=>{const t=setup({memberOnly:true,lose:'cashout'});await flush();await t.wallet.deposit();t.game.credit=150;await t.wallet.cashout();assert.equal(t.wallet.cashoutRankState().row,null);const next=setup({state:t.state});await flush();assert.equal(next.wallet.cashoutRankState().row.winsCents,200);const again=setup({state:t.state});await flush();assert.equal(again.wallet.cashoutRankState().row.winsCents,200);assert.equal(t.state.member,22);});
