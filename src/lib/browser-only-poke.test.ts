import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import {newPokeState,BALLS,applyPokeInput} from './poke-arena.ts'
import {applyOfflinePokeStep,pokeOfflineRandom} from './poke-offline.ts'
import {pokeBrowserContribution} from './poke-payment.ts'
test('arena purchases spend only browser coins; progression replay leaves member wallet unchanged',async()=>{
 const storage=new Map<string,string>();const ball=BALLS.find(ball=>ball.purchasable)!,cost=ball.price;let coins=cost-1;
 const journal={operationId:crypto.randomUUID(),expectedMember:'a',baseVersion:1,baseBalance:1000,balance:1000,state:{...newPokeState(),initial:[0],owned:[0]},steps:[],pending:false,expiresAt:Date.now()+3600000};storage.set('poke-offline-session-v1:a',JSON.stringify(journal));
 const context:any={localStorage:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v)},navigator:{locks:{request:(_:string,__:any,fn:Function)=>fn({})}},Date,crypto,VIP_COIN_BALANCE:9999999,browserCoinLimit:()=>999999,applyPokeInput,pokeOfflineRandom,pokeBrowserContribution,readCoinBalance:()=>coins,spendBrowserCoinBalance:(n:number)=>{if(coins<n)return false;coins-=n;return true},addCoinBalance:(n:number)=>coins+=n,withBrowserCoinLock:(fn:Function)=>Promise.resolve().then(()=>fn()),fetch:()=>{throw Error('Unexpected server read')}};
 const source=fs.readFileSync('src/lib/poke-offline-client.ts','utf8').split(String.fromCharCode(10)).filter(line=>!line.startsWith('import ')).join(String.fromCharCode(10)).replace('export class','class');vm.runInNewContext(ts.transpileModule(source+String.fromCharCode(10)+'(globalThis as any).Session=PokeOfflineSession',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,context);
 const session=new context.Session('a');await session.open();await assert.rejects(session.act({action:'buy',ball:ball.id,quantity:1}),/不足/);assert.equal(coins,cost-1);
 coins=cost+10;const view=await session.act({action:'buy',ball:ball.id,quantity:1});assert.equal(coins,10);assert.equal(view.balance,1000);const saved=JSON.parse(storage.get('poke-offline-session-v1:a')!);assert.equal(saved.steps[0].input.browserOnly,true);assert.equal(saved.steps[0].input.browserCoins,cost);const replay=applyOfflinePokeStep(journal.state,1000,saved.steps[0]);assert.equal(replay.balance,1000);assert.equal(replay.state.balls[ball.id],1);await session.close().catch(()=>{});
});
