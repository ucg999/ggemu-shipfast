import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {randomUUID} from 'node:crypto'
const source=readFileSync(new URL('../../public/arcade-ougonhai/rank-upload.js',import.meta.url),'utf8')
function setup(storage=new Map<string,string>()){
 let now=0,fail=false;const state={memberId:'member',active:true,score:0},game={paused:false,lastInput:0},document:any={hidden:false,getElementById:()=>({textContent:''}),querySelector:()=>null,addEventListener(){}},timers:Function[]=[],calls:any[]=[];
 const window:any={ougonWallet:{rankState:()=>state},__arcadeGame:game,addEventListener(){}};
 runInNewContext(source,{window,document,crypto:{randomUUID},performance:{now:()=>now},localStorage:{getItem:(k:string)=>storage.get(k),setItem:(k:string,v:string)=>storage.set(k,v)},setInterval:(f:Function)=>timers.push(f),setTimeout:()=>1,clearTimeout(){},AbortController,fetch:async(_url:string,options:any)=>{calls.push(JSON.parse(options.body));if(fail)throw Error('offline');return{ok:true}}});
 return{state,game,document,calls,storage,tick:(ms=1000)=>{now+=ms;timers[0]()},sync:()=>window.ougonSyncRanks(),offline:(value:boolean)=>fail=value};
}
test('only visible active recent play counts; deposits do not create a score',async()=>{
 const t=setup();t.tick();t.document.hidden=true;t.tick();t.document.hidden=false;t.game.paused=true;t.tick();t.game.paused=false;t.tick(121000);await t.sync();assert.equal(t.calls[0].elapsedMs,1000);assert.equal(t.calls[0].score,0);
});
test('failed uploads retain the same cumulative record across reload',async()=>{
 const t=setup();t.state.score=8;t.tick();t.offline(true);await t.sync();const first=t.calls[0];
 const reopened=setup(t.storage);await reopened.sync();assert.deepEqual(reopened.calls[0],first);await reopened.sync();assert.equal(reopened.calls.length,1);
});
test('legacy net score is not submitted and member time identities remain separate',async()=>{
 const t=setup();t.state.score=9;t.tick();t.state.score=2;t.tick();await t.sync();assert.equal(t.calls[0].score,0);
 t.state.memberId='another';t.state.score=0;t.tick();await t.sync();assert.equal(t.calls[1].score,0);assert.equal(t.calls[1].elapsedMs,1000);assert.notEqual(t.calls[0].device,t.calls[1].device);
});
