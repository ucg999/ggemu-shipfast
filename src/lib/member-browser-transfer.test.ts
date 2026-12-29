import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
function setup(){
 const store=new Map<string,string>(),receipts=new Map<string,number>();let coins=10,memberCoins=100,calls=0,lost=false,failRemove=false,unauthorized=false;
 const storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>{if(failRemove){failRemove=false;throw Error('storage interruption')}store.delete(k)}};
 const context:any={localStorage:storage,crypto,browserCoinLimit:()=>999999,readCoinBalance:()=>coins,setCoinBalance:(value:number)=>coins=value,withBrowserCoinLock:(fn:Function)=>Promise.resolve().then(()=>fn()),syncMemberCoinBalance(){},fetch:async(_:string,options:any)=>{calls++;const body=JSON.parse(options.body);if(unauthorized)return{ok:false,status:401,json:async()=>({error:'登录失效'})};if(!receipts.has(body.requestId)){memberCoins-=body.amount;receipts.set(body.requestId,body.amount)}if(lost){lost=false;throw Error('network lost')}return{ok:true,json:async()=>({withdrawn:receipts.get(body.requestId),member:{id:'member',coinBalance:memberCoins}})}}};
 const source=fs.readFileSync('src/lib/member-browser-transfer.ts','utf8').replace(/^import .*\r?\n/gm,'').replaceAll('export ','');vm.runInNewContext(ts.transpileModule(source+'\n(globalThis as any).transfer=transferMemberCoinsToBrowser',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,context);
 return{transfer:context.transfer,coins:()=>coins,member:()=>memberCoins,calls:()=>calls,store,lost:()=>lost=true,failRemove:()=>failRemove=true,unauthorized:(v:boolean)=>unauthorized=v,setCoins:(v:number)=>coins=v};
}
test('double click shares one request and credits once',async()=>{const t=setup();await Promise.all([t.transfer('member',50),t.transfer('member',50)]);assert.equal(t.coins(),60);assert.equal(t.member(),50);assert.equal(t.calls(),1);assert.equal(t.store.size,0)});
test('lost debit response retries original receipt without charging twice',async()=>{const t=setup();t.lost();await assert.rejects(t.transfer('member',50));assert.equal(t.coins(),10);assert.equal(t.member(),50);await t.transfer('member');assert.equal(t.coins(),60);assert.equal(t.member(),50);assert.equal(t.store.size,0)});
test('interrupted browser receipt cleanup does not credit twice',async()=>{const t=setup();t.failRemove();await assert.rejects(t.transfer('member',50));assert.equal(t.coins(),60);await t.transfer('member');assert.equal(t.coins(),60);assert.equal(t.member(),50);assert.equal(t.calls(),1)});
test('authentication failure keeps pending withdrawal; overflow blocks debit',async()=>{const t=setup();t.lost();await assert.rejects(t.transfer('member',50));t.unauthorized(true);await assert.rejects(t.transfer('member'));assert.equal(t.store.size,1);await assert.rejects(t.transfer('other'));t.unauthorized(false);await t.transfer('member');assert.equal(t.coins(),60);const full=setup();full.setCoins(999999);await assert.rejects(full.transfer('member',1));assert.equal(full.calls(),0)});
