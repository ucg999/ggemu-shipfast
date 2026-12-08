import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
const source=readFileSync(new URL('../../public/shared/arcade-cumulative-wins.js',import.meta.url),'utf8');
function setup(storage={}){
 const calls=[];const localStorage=storage;
 Object.defineProperties(localStorage,{getItem:{value:k=>localStorage[k]??null,configurable:true},setItem:{value:(k,v)=>localStorage[k]=v,configurable:true}});
 const ctx={window:{addEventListener(){}},document:{addEventListener(){}},localStorage,crypto:{randomUUID},setInterval(){},fetch:async(url,opts)=>{calls.push(JSON.parse(opts.body));return {ok:true}}};
 vm.runInNewContext(source,ctx);return {wins:ctx.window.createArcadeWins('test'),calls,storage};
}
test('deposits, losses, refunds and guest play excluded; multiple wins add',async()=>{
 const {wins,calls}=setup();const frame=(credit,inserted=100,owner='member',blocked=false)=>wins.sample({credit,inserted,owner,blocked});
 frame(0,0);frame(100);frame(90);frame(120);frame(100);frame(150);frame(0);frame(100,200);frame(90,200);frame(95,200);await wins.sync();assert.equal(calls[0].score,85);await wins.sync();assert.equal(calls.length,1);
 frame(120,200,null);frame(140,200,'other');frame(150,200,'other');await wins.sync();assert.equal(calls[1].score,10);assert.equal(calls[1].expectedMember,'other');
});
test('wallet delivery and snapshot restore do not count as wins',async()=>{
 const {wins,calls}=setup();for(const [credit,blocked]of [[0,false],[100,true],[100,false],[90,false],[120,false],[50,true],[120,true],[120,false],[125,false]])wins.sample({credit,blocked,owner:'member'});
 await wins.sync();assert.equal(calls[0].score,35);
});
test('separate tabs have separate high water marks; pending records survive reopen',async()=>{
 const a=setup(),b=setup(a.storage);for(const c of [a,b]){c.wins.sample({credit:0,owner:'a'});c.wins.sample({credit:10,owner:'a'});}
 const reopened=setup(a.storage);await reopened.wins.sync();assert.equal(reopened.calls.length,2);assert.notEqual(reopened.calls[0].device,reopened.calls[1].device);
 a.wins.sample({credit:20,owner:'a'});await a.wins.sync();assert.equal(a.calls.at(-1).score,20);
});

test('coin counter may advance before the native credit is displayed',async()=>{
 const {wins,calls}=setup();
 for(const [credit,inserted] of [[0,0],[0,1],[1,1],[0,1],[5,1]])wins.sample({credit,inserted,owner:'member'});
 await wins.sync();assert.equal(calls[0].score,5);
});
