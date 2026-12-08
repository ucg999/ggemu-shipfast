import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../public/114/offline-runtime.js',import.meta.url),'utf8');
for(const outcome of ['lose','cascade','free'])test('runtime settles '+outcome+' with one debit and keeps the wallet busy through features',async()=>{
 const context:any={TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,DataView,BigInt,Math,Date,URLSearchParams,Response,Request};
 vm.runInNewContext(fs.readFileSync(new URL('../../public/114/offline-game-engine.js',import.meta.url),'utf8'),context);
 const wallet=context.__PG_ENGINE_CORE__.createWallet(100);wallet.setState({balance:100,enforceFunds:true,wholeUnits:false});
 const engine=context.__PG_OFFLINE_ENGINE_MODULE__.createOfflineGameEngine({wallet});let balance=100,busy=false,active=false,debit=0,steps=0;const forced:any[]=[];
 context.wallet=wallet;context.gameEngine=engine;context.walletStatus='ready';context.responseBytes=(value:any)=>new TextEncoder().encode(JSON.stringify(value));context.responseHeaders=()=>({'Content-Type':'application/json'});
 context.applyTestOutcome=(value:string)=>{forced.push(value);engine.setTestOutcome(outcome);};
 context.syncExternalWallet=async()=>({settle:async(changes:any[])=>{for(const c of changes){if(c.type==='debit'){debit+=c.amount;balance-=c.amount;}else balance+=c.amount;}assert.equal(balance,wallet.getBalance());}});
 context.parent={emojiRichesWallet:{begin(){assert.equal(busy,false);busy=true;},end(){busy=false;},roundEnded(value:boolean){active=value;}}};
 vm.runInNewContext(source.slice(source.indexOf('  function engineRoundActive()'),source.indexOf('  function applyTestOutcome('))+source.slice(source.indexOf('  async function replay('),source.indexOf('  globalThis.fetch =')),context);
 let id='0';do{const r=await context.replay(new Request('https://example.com/spin',{method:'POST',body:new URLSearchParams({id,cs:'0.3',ml:'1'})}),{isSpin:true,status:200,statusText:'OK'});const si=(await r.json()).dt.si;id=si.sid;assert.equal(busy,false);assert.equal(active,engine.snapshot().pendingStage!==1);assert(++steps<300);}while(active);
 assert.equal(debit,3);assert(forced.every(x=>x==='random'));if(outcome==='free')assert(steps>10);
 engine.spin=()=>{throw Error('test failure');};context.console={error(){}};await assert.rejects(context.replay(new Request('https://example.com/spin',{method:'POST',body:'cs=0.3&ml=1'}),{isSpin:true,status:200}),/test failure/);assert.equal(busy,false);
});
