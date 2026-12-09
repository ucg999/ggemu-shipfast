import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {playtimeUploadDue} from '../../public/shared/playtime-policy.js'
const duration=(posts:any[])=>posts.flatMap(row=>row.intervals).reduce((sum,r)=>sum+r.end-r.start,0)
const read=(file:string)=>fs.readFileSync(new URL('../../public/shared/'+file,import.meta.url),'utf8')
const settle=async()=>{for(let i=0;i<120;i++)await Promise.resolve()}
async function setup(implicitOwner=false){
 let now=1700000000000,owner:string|null='member-a',playing=true,focused=true,postOk=true,serial=0
 const events:any={},wevents:any={},posts:any[]=[],timers:Function[]=[]
 const storage:any={};Object.defineProperties(storage,{getItem:{value:(k:string)=>storage[k]??null},setItem:{value:(k:string,v:string)=>{storage[k]=v}},removeItem:{value:(k:string)=>delete storage[k]}})
 const document:any={hidden:false,hasFocus:()=>focused,querySelector:()=>null,addEventListener:(name:string,fn:Function)=>events[name]=fn}
 const context:any={document,window:{addEventListener:(name:string,fn:Function)=>wevents[name]=fn},localStorage:storage,navigator:{locks:{request:async(_n:string,fn:Function)=>fn()}},crypto:{randomUUID:()=>String(++serial)},Date:class extends Date{static now(){return now}},setInterval:(fn:Function)=>timers.push(fn),fetch:async(_url:string,opts:any)=>{
  if(!opts?.method)return {ok:true,json:async()=>({member:{id:owner},serverNow:now})}
  posts.push(JSON.parse(opts.body));return {ok:postOk}
 }}
 vm.runInNewContext(read('member-static-playtime.js').replace(/^import .*;\r?\n/gm,'').replace('export function','function')+'\nstartMemberGameplayClock(()=>isPlaying(),getOwner);',vm.createContext({...context,playtimeUploadDue:(row:any)=>playtimeUploadDue(row,now),location:{pathname:'/arcade-sdmg2p/index.html'},getCoinPlaytimeGameId:()=>null,isPlaying:()=>playing,getOwner:implicitOwner?undefined:()=>owner}))
 await settle()
 const tick=async()=>{now+=2000;timers[0]();await settle()}
 return {posts,storage,document,events,wevents,tick,input:()=>events.pointerdown({isTrusted:true}),setPlaying:(v:boolean)=>playing=v,setOwner:(v:string|null)=>owner=v,setFocused:(v:boolean)=>focused=v,setPostOk:(v:boolean)=>postOk=v}
}
test('static sdmg2p starts the member sampler for real gameplay and excludes wanted time',()=>{
 const clocks:Function[]=[],members:Function[]=[];const window:any={__arcadeGame:{loaded:true,paused:false},sdmg2pWallet:{rankState:()=>({active:true,memberId:'a'})},sdmg2pNative:{read:()=>({bet:1})}}
 const source=read('wanted-static-game.js').replace(/^import .*;\r?\n/gm,'').replace(/^const .*await import.*;\r?\n/gm,'')
 vm.runInNewContext(source,{window,location:{pathname:'/arcade-sdmg2p/index.html'},getCoinPlaytimeGameId:()=> 'coin-sdmg2p',startWantedGameplayClock:(fn:Function)=>clocks.push(fn),startMemberGameplayClock:(fn:Function,_owner:Function,identity:Function)=>{members.push(fn);identity?.('member-a')}})
 assert.equal(clocks.length,0);assert.equal(members.length,1);assert.equal(members[0](),true)
 window.__arcadeGame.paused=true;assert.equal(members[0](),false)
 window.__arcadeGame.paused=false;window.sdmg2pNative.read=()=>({bet:0});assert.equal(members[0](),false)
})
test('active member gameplay submits bounded lifetime intervals and excludes hidden time',async()=>{
 const t=await setup();t.input();for(let i=0;i<16;i++)await t.tick()
 t.document.hidden=true;t.wevents.pagehide();await settle()
 assert.ok(t.posts.length>1);assert.equal(t.posts[0].memberId,'member-a')
 assert.equal(duration(t.posts),30000)
 for(let i=0;i<35;i++)await t.tick();assert.equal(duration(t.posts),30000)
})
test('no account, unfocused windows and non-playing screens never accrue member intervals',async()=>{
 for(const mode of ['guest','unfocused','paused']){
  const t=await setup();if(mode==='guest')t.setOwner(null);if(mode==='unfocused')t.setFocused(false);if(mode==='paused')t.setPlaying(false)
  t.input();for(let i=0;i<35;i++)await t.tick();assert.equal(t.posts.length,0,mode)
 }
})
test('failed uploads keep sealed intervals and retry the same values on reconnect',async()=>{
 const t=await setup();t.setPostOk(false);t.input();for(let i=0;i<10;i++)await t.tick()
 t.document.hidden=true;t.wevents.pagehide();await settle()
 const first=t.posts[0];assert.ok(Object.keys(t.storage).some(k=>k.startsWith('ggemu-member-playtime-v1:member-a:')))
 t.setPostOk(true);t.wevents.online();await settle();assert.ok(t.posts.slice(1).some(p=>JSON.stringify(p)===JSON.stringify(first)))
 assert.equal(Object.keys(t.storage).filter(k=>k.startsWith('ggemu-member-playtime-v1:member-a:')).length,0)
})

test('standalone multiplayer pages derive the verified account without a coin-wallet owner callback',async()=>{
 const t=await setup(true);t.input();for(let i=0;i<16;i++)await t.tick();t.document.hidden=true;t.wevents.pagehide();await settle();assert.equal(duration(t.posts),30000);assert.equal(t.posts[0].memberId,'member-a');
})

test('member time uploads every ten seconds with complete bounded local checkpoints',async()=>{
 const t=await setup();
 for(let i=0;i<4;i++){t.input();await t.tick()}
 assert.equal(t.posts.length,0)
 t.input();await t.tick()
 assert.equal(t.posts.reduce((n,p)=>n+p.intervals.reduce((m:number,r:any)=>m+r.end-r.start,0),0),8000)
 assert.ok(t.posts.every(p=>p.intervals.reduce((n:number,r:any)=>n+r.end-r.start,0)<=300000))
})
test('manual member refresh submits current time; hiding and manual refresh flush only remaining time',async()=>{
 const t=await setup();t.input();for(let i=0;i<16;i++)await t.tick()
 t.document.hidden=true;t.events.visibilitychange();await settle();assert.equal(duration(t.posts),30000);const count=t.posts.length
 const waits:Promise<any>[]=[];t.wevents['ucg999-playtime-sync']({detail:{waits}});await Promise.all(waits)
 assert.equal(t.posts.length,count)
 const again:Promise<any>[]=[];t.wevents['ucg999-playtime-sync']({detail:{waits:again}});await Promise.all(again);assert.equal(t.posts.length,count)
})
