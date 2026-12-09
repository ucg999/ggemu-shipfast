import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {playtimeUploadDue} from '../../public/shared/playtime-policy.js'

test('recent account intervals are eligible throughout the day',()=>{
 const now=Date.now()
 assert.equal(playtimeUploadDue({intervals:[]},now),false)
 assert.equal(playtimeUploadDue({intervals:[{start:now-2000,end:now}]},now),true)
 assert.equal(playtimeUploadDue({intervals:[{start:now-8*86400000,end:now-8*86400000+2000}]},now),false)
})
test('keyboard and touch records sync while playing and old failed journals recover on login',async()=>{
 for(const type of ['keydown','touchstart']){
  const boundary=Date.parse('2026-12-05T21:00:00Z');let now=boundary-40000,serial=0,ok=false
  const events:any={},inputs:any={},timers:Function[]=[],posts:any[]=[],values:any={}
  const storage=new Proxy({getItem:(k:string)=>values[k]||null,setItem:(k:string,v:string)=>values[k]=v,removeItem:(k:string)=>delete values[k]},{ownKeys:()=>Object.keys(values),getOwnPropertyDescriptor:()=>({configurable:true,enumerable:true})})
  const ctx=vm.createContext({playtimeUploadDue:(r:any)=>playtimeUploadDue(r,now),getCoinPlaytimeGameId:()=>null,location:{pathname:'/arcade-cjddzsp/'},window:{addEventListener:(n:string,f:Function)=>events[n]=f},document:{hidden:false,hasFocus:()=>true,querySelector:()=>null,querySelectorAll:()=>[],addEventListener:(n:string,f:Function)=>inputs[n]=f},navigator:{},localStorage:storage,crypto:{randomUUID:()=>String(++serial)},Date:{now:()=>now},setInterval:(f:Function)=>timers.push(f),fetch:async(_u:any,o:any)=>{if(!o?.method)return{ok:true,json:async()=>({member:{id:'isolated'},serverNow:now})};posts.push(JSON.parse(o.body));return{ok}}})
  const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve()}
  vm.runInContext(fs.readFileSync(new URL('../../public/shared/member-static-playtime.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export function','function')+';startMemberGameplayClock(()=>true);',ctx);await settle()
  inputs[type]({isTrusted:true,type});for(let i=0;i<15;i++){now+=2000;timers[0]();await settle()}
  events.pagehide();await settle();assert.ok(posts.length>0,type+' should upload immediately')
  now=boundary+1000;events.online();await settle();assert(posts.length>0);const first=JSON.stringify(posts[0]);assert(Object.keys(values).length>0)
  ok=true;events.online();await settle();assert.ok(posts.slice(1).some(row=>JSON.stringify(row)===first));assert.equal(Object.keys(values).filter(x=>x.startsWith('ggemu-member-playtime-v1:')).length,0)
 }
})

test('independent coin journals wait for the next ten-minute boundary, retry unchanged IDs and never cross accounts',async()=>{
 const at=Date.parse('2026-12-05T21:00:00Z');let now=at-1000,owner='a',ok=false;const posts:any[]=[],rows:any={},events:any={}
 const storage={getItem:(k:string)=>rows[k]||null,setItem:(k:string,v:string)=>{rows[k]=v;Object.defineProperty(storage,k,{configurable:true,enumerable:true,value:v})},removeItem:(k:string)=>{delete rows[k];Reflect.deleteProperty(storage,k)}}
 const key='ucg999-coin-playtime-v1:a:batch';storage.setItem(key,JSON.stringify({memberId:'a',gameId:'coin-cjddzsp',batchId:'batch',sealed:true,updatedAt:at-10000,intervals:[{start:at-20000,end:at-10000}]}))
 const ctx=vm.createContext({playtimeUploadDue:(r:any)=>playtimeUploadDue(r,now),crypto,Date:{now:()=>now},localStorage:storage,window:{addEventListener:(n:string,f:Function)=>events[n]=f,removeEventListener(){}},document:{hidden:false,addEventListener(){},removeEventListener(){}},navigator:{},setInterval(){return 1},clearInterval(){},setTimeout(){return 1},clearTimeout(){},AbortController,fetch:async(_u:any,o:any)=>{posts.push(JSON.parse(o.body));return{ok}},getOwner:()=>owner})
 vm.runInContext(fs.readFileSync(new URL('../../public/shared/coin-game-playtime.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replaceAll('export function ','function ')+';globalThis.clock=createCoinGamePlaytime("coin-cjddzsp",getOwner);',ctx)
 await ctx.clock.flush();assert.equal(posts.length,0)
 now=at+1;await ctx.clock.flush();assert.equal(posts.length,1);assert(rows[key])
 owner='b';await ctx.clock.flush();assert.equal(posts.length,1)
 owner='a';ok=true;await ctx.clock.flush();assert.deepEqual(posts[1],posts[0]);assert.equal(rows[key],undefined)
 await ctx.clock.flush();assert.equal(posts.length,2)
})

 test('manual refresh publishes current coin time independently of live account sync',async()=>{
 const at=Date.parse('2026-12-05T08:31:00Z');let now=at,serial=0;const rows:any={},posts:any[]=[],events:any={};
 const storage={getItem:(k:string)=>rows[k]||null,setItem:(k:string,v:string)=>{rows[k]=v;Object.defineProperty(storage,k,{configurable:true,enumerable:true,value:v})},removeItem:(k:string)=>{delete rows[k];Reflect.deleteProperty(storage,k)}};
 const ctx=vm.createContext({Date:{now:()=>now},localStorage:storage,crypto:{randomUUID:()=>String(++serial)},window:{addEventListener:(n:string,f:Function)=>events[n]=f,removeEventListener(){}},document:{hidden:false,addEventListener(){},removeEventListener(){}},navigator:{},setInterval(){return 1},clearInterval(){},setTimeout(){return 1},clearTimeout(){},AbortController,fetch:async(_u:any,o:any)=>{posts.push(JSON.parse(o.body));return{ok:true}}});
 vm.runInContext(fs.readFileSync(new URL('../../public/shared/coin-game-playtime.js',import.meta.url),'utf8').replaceAll('export function ','function ')+';globalThis.clock=createCoinGamePlaytime("coin-cjddzsp",()=>"a");',ctx);
 await ctx.clock.flush();ctx.clock.record({start:at-4000,end:at-2000});await ctx.clock.flush();assert.equal(posts.length,0);
 assert.equal(playtimeUploadDue({intervals:[{start:at-4000,end:at-2000}]},now),true);
 const waits:Promise<any>[]=[];events['ucg999-coin-playtime-sync']({detail:{waits}});await Promise.all(waits);assert.equal(posts.length,1);assert.equal(posts[0].intervals[0].end-posts[0].intervals[0].start,2000);
 await ctx.clock.flush(true);assert.equal(posts.length,1,'repeated refresh does not duplicate time');
 ctx.clock.record({start:at+2000,end:at+4000});await ctx.clock.flush();assert.equal(posts.length,1);now=Date.parse('2026-12-05T08:40:00Z');await ctx.clock.flush();assert.equal(posts.length,2);
 });
