import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
function load(){const c={TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,DataView,BigInt,Math,Date};vm.runInNewContext(fs.readFileSync(new URL('../../public/65/offline-game-engine.js',import.meta.url),'utf8'),c);return c;}
function fields(bytes){let i=0;const result={};function vint(){let n=0n,s=0n,b;do{b=bytes[i++];n|=BigInt(b&127)<<s;s+=7n;}while(b&128);return Number(n)}while(i<bytes.length){let t=vint(),k=t>>3,w=t&7;if(w===0)result[k]=vint();else if(w===1){result[k]=new DataView(bytes.buffer,bytes.byteOffset+i,8).getFloat64(0,true);i+=8;}else if(w===2){let size=vint();if(k===1)result[k]=new TextDecoder().decode(bytes.slice(i,i+size));i+=size;}else if(w===5)i+=4;else throw Error('wire '+w)}return result;}
for(const outcome of ['lose','win','cascade','free','retrigger'])test(`engine ${outcome}: one paid stake, complete cascades/free spins, exact decimal balance`,()=>{
 const c=load(),core=c.__PG_ENGINE_CORE__,p=core.protobuf,wallet=core.createWallet(10000);wallet.setState({balance:10000,maximum:999999,enforceFunds:true,wholeUnits:false});
 const engine=c.__PG_OFFLINE_ENGINE_MODULE__.createOfflineGameEngine({profile:'mahjong-ways',wallet});engine.setTestOutcome(outcome);
 let id='0',debit=0,credit=0,steps=0;do{let b=p.concat([p.textField(5,id),p.doubleField(21,1),p.varintField(22,1)]);let response=fields(engine.spin({plainBytes:b}));id=response[1];let changes=wallet.drainChanges();for(const x of changes){if(x.type==='debit')debit+=x.amount;else credit+=x.amount;}assert.equal(response[14],wallet.getBalance());assert.ok(Math.abs(response[14]*100-Math.round(response[14]*100))<0.00001);assert.ok(Math.abs((response[17]||0)*100-Math.round((response[17]||0)*100))<0.00001);assert.ok(++steps<500,'round eventually finishes');}while(engine.snapshot().roundActive);
 assert.equal(debit,1);assert.equal(Math.round((10000-debit+credit)*100),Math.round(wallet.getBalance()*100));if(outcome==='free'||outcome==='retrigger')assert.ok(steps>10);
});

test('paid spins debit integer stakes eight specified tiers; invalid stakes leave the wallet untouched',()=>{
 const c=load(),p=c.__PG_ENGINE_CORE__.protobuf,wallet=c.__PG_ENGINE_CORE__.createWallet(1000);wallet.setState({balance:1000,enforceFunds:true});const engine=c.__PG_OFFLINE_ENGINE_MODULE__.createOfflineGameEngine({profile:'mahjong-ways',wallet});engine.setTestOutcome('lose');
 const request=(size,level)=>({plainBytes:p.concat([p.textField(5,'0'),p.doubleField(21,size),p.varintField(22,level)])});
 for(const stake of [1,2,5,10,20,50,80,100]){let before=wallet.getBalance(),response=fields(engine.spin(request(1,stake)));assert.equal(response[15],stake);assert.equal(before-wallet.getBalance(),stake);}
 for(const [size,level]of [[1,0],[1,21],[1,-1],[0.05,1],[0.5,2],[2,1]]){const before=wallet.getBalance();assert.throws(()=>engine.spin(request(size,level)),/请选择/);assert.equal(wallet.getBalance(),before);}
});
