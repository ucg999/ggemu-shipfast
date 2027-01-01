import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const entries=[['arcade-jbell','wallet.js','jbell'],['arcade-xypmd','wallet.js','xypmd'],['arcade-chessc2','wallet.js','chessc2'],['arcade-dahuaxy','wallet.js','dahuaxy'],['arcade-cjddzsp','wallet.js','cjddzsp'],['arcade-tswxp','wallet-v20.js','tswxp'],['arcade-klxyj','wallet-v20.js','klxyj104cn'],['arcade-sdmg2641c','wallet.js','sdmg641'],['arcade-ougonhai','wallet.js','ougon']]
async function setup(folder:string,file:string,name:string,browser:number){
 let stored:any=null;const data=new Map([['game-adventure-coin-balance',String(browser)]]),labels:any={},calls:string[]=[];
 const game={credit:0,bet:0,inserted:0,paidOut:0,canDeposit:true};
 const el=(id:string)=>labels[id]??=( {textContent:'',value:'1',disabled:false,addEventListener(){},closest(){return null}});
 const db={transaction(){const tx:any={objectStore:()=>({put(value:any){stored=structuredClone(value);queueMicrotask(()=>tx.oncomplete?.())},get(){const req:any={};queueMicrotask(()=>{req.result=structuredClone(stored);req.onsuccess()});return req}})};return tx}};
 const native={read:()=>({...game}),ready:async()=>{},snapshot:async()=>null,restore:async()=>{},won:()=>0,clearChallengeScore(){game.credit=0},deposit:async(amount:number)=>{game.credit+=amount;game.inserted+=amount},clear:async()=>{game.paidOut+=game.credit;game.credit=0},pulse(code:string){if(code==='Digit5'){game.credit++;game.inserted++}else{game.paidOut+=game.credit;game.credit=0}},wait:async(fn:Function)=>{if(!fn())throw Error('native timeout')}};
 const member={id:'member',coinBalance:500},window:any={UcgMemberAccess:{check:async()=>member},MahjongChallenge:{blocked:()=>false,canCashout:()=>true},__arcadeGame:{loaded:true,paused:false},addEventListener(){},dispatchEvent(){}};window[name+'Native']=native;
 const context:any={window,document:{readyState:'loading',addEventListener(){},hidden:false,getElementById:el,querySelectorAll:()=>[]},localStorage:{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)},navigator:{locks:{request:async(_:string,arg:any,fn?:Function)=>(fn||arg)({})}},indexedDB:{open(){const req:any={};queueMicrotask(()=>{req.result=db;req.onsuccess()});return req}},crypto,setInterval(){},setTimeout,CustomEvent:class{},AbortSignal,location:{reload(){}},fetch:async(url:string)=>{calls.push(url);throw Error('unexpected wallet server request')}};
 vm.runInNewContext(fs.readFileSync('public/shared/browser-only-coins.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('public/'+folder+'/'+file,'utf8'),context);
 if(name==='sdmg641'){
  const element=()=>({open:false,showModal(){this.open=true},close(){this.open=false},addEventListener(){},after(){}});
  context.location.pathname='/'+folder+'/';
  context.sessionStorage={getItem:()=>null};
  Object.assign(context.document,{body:{append(){}},createElement:element,getElementById:(id:string)=>labels[id]??=element()});
  Object.assign(labels['account-status'],element());
  for(const path of ['shared/mahjong-pair-challenge.js','shared/mahjong-pair-cards.js',folder+'/session.js']){
   vm.runInNewContext(fs.readFileSync('public/'+path,'utf8'),context);
  }
 }
 for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));
 return{wallet:window[name+'Wallet'],game,member,calls,balance:()=>Number(data.get('game-adventure-coin-balance')),labels,window,stored:()=>stored};
}
test('Super Grand Slam grants one free revive only on the first confirmed deposit per challenge',async()=>{
 const t=await setup('arcade-sdmg2641c','wallet.js','sdmg641',30);
 const {sdmg641Native:native,pairCards:cards,MahjongChallenge:challenge,sdmg641Streak:streak}=t.window;
 const pulse=native.pulse;
 native.pulse=()=>{};
 await t.wallet.deposit();
 assert.equal(t.balance(),20);
 assert.equal(cards.snapshot().revives,0);
 native.pulse=pulse;
 await t.wallet.deposit();
 assert.equal(t.balance(),20);
 assert.equal(t.stored().cards.revives,1);
 assert.equal(cards.snapshot().revives,1);
 streak.sample({...t.game,phase:2});
 for(let i=0;i<6;i++)streak.sample({...t.game,phase:1});
 assert.equal(cards.blocked(),true);
 assert.equal(t.labels['challenge-failure'].open,false);
 await cards.useRevive();
 assert.equal(t.balance(),20);
 assert.equal(t.stored().cards.revives,0);
 challenge.restore(challenge.snapshot());
 assert.equal(cards.snapshot().revives,0);
 await t.wallet.deposit();
 assert.equal(t.balance(),10);
 assert.equal(cards.snapshot().revives,0);
 await t.wallet.forfeit();
 await t.wallet.deposit();
 assert.equal(t.balance(),0);
 assert.equal(cards.snapshot().revives,1);
});
for(const [folder,file,name] of entries){
 test(folder+' new funds use browser balance, never member fallback',async()=>{
  const t=await setup(folder,file,name,30);await t.wallet.deposit();assert.equal(t.calls.length,0);assert.equal(t.member.coinBalance,500);assert.ok(t.balance()<30);assert.ok(t.game.credit>0);
  const empty=await setup(folder,file,name,0);await empty.wallet.deposit();assert.equal(empty.calls.length,0);assert.equal(empty.member.coinBalance,500);assert.equal(empty.game.credit,0);assert.match(empty.labels['account-status'].textContent,/浏览|不足/);
 });
}
