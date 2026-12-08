import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

test('in-game login starts the member clock without a second query or an old guest response overwriting it', async () => {
  let now=100000, tick:()=>void=()=>{}, resolveInitial:(v:unknown)=>void=()=>{}
  const events:Record<string,Function>={},inputs:Record<string,Function>={},values:Record<string,string>={},posts:any[]=[],identities:any[]=[]
  let queries=0,uuid=0
  const storage=new Proxy({getItem:(key:string)=>values[key]||null,setItem:(key:string,value:string)=>{values[key]=value},removeItem:(key:string)=>{delete values[key]}},{ownKeys:()=>Object.keys(values),getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})})
  const context=vm.createContext({
    location:{pathname:'/md-web-player/story-of-thor/index.html'},getCoinPlaytimeGameId:()=>null,
    window:{addEventListener:(name:string,fn:Function)=>{events[name]=fn}},
    document:{hidden:false,hasFocus:()=>true,querySelector:()=>null,addEventListener:(name:string,fn:Function)=>{inputs[name]=fn}},
    localStorage:storage,navigator:{},crypto:{randomUUID:()=>String(++uuid)},Date:{now:()=>now},
    setInterval:(fn:()=>void)=>{tick=fn},fetch:(_url:string,options?:any)=>{
      if(options?.method==='POST'){posts.push(JSON.parse(options.body));return Promise.resolve({ok:true})}
      queries++;return new Promise(resolve=>{resolveInitial=resolve})
    },
  })
  const source=fs.readFileSync(new URL('../../public/shared/member-static-playtime.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export function','function')
  vm.runInContext(source+';globalThis.startClock=startMemberGameplayClock;',context)
  context.startClock(()=>true,undefined,(member:unknown)=>identities.push(member))
  events['ucg-member-access-changed']({detail:{id:'member-test'}})
  resolveInitial({ok:true,json:async()=>({member:null})});await new Promise(resolve=>setImmediate(resolve))
  inputs.keydown({isTrusted:true});now+=2000;tick();now+=2000;tick()
  const waits:Promise<unknown>[]=[];events['ucg999-playtime-sync']({detail:{waits}});await Promise.all(waits)
  assert.equal(queries,1);assert.equal(posts.length,1);assert.equal(posts[0].memberId,'member-test');assert(posts[0].intervals.length>0)
  events['ucg-member-logout']();now+=2000;tick();now+=2000;tick()
  const after:Promise<unknown>[]=[];events['ucg999-playtime-sync']({detail:{waits:after}});await Promise.all(after)
  assert.equal(posts.length,1);assert.deepEqual(identities,['member-test',null])
})

test('MD native gameplay feeds the shared clocks while title screens and pauses are excluded', () => {
  let active=false,clock:()=>boolean=()=>false
  const window:any={GENESIS_GAME_BOOTED:true,GENESIS_GAME_PAUSED:false,MD_NATIVE_STATS:{read:()=>({active})}}
  const source=fs.readFileSync(new URL('../../public/shared/wanted-static-game.js',import.meta.url),'utf8')
    .replace(/^import .*;\r?\n/gm,'')
    .replace(/^const \{ start(?:Wanted|Member)GameplayClock \}=await import\(.*\);\r?\n/gm,'')
    .replace(/^const \{ getCoinPlaytimeGameId \}=await import\(.*\);\r?\n/gm,'')
  vm.runInNewContext(source,{window,location:{pathname:'/md-web-player/story-of-thor/index.html'},getCoinPlaytimeGameId:()=>null,startMemberGameplayClock:(playing:()=>boolean)=>{clock=playing},startWantedGameplayClock:()=>{}})
  assert.equal(clock(),false);active=true;assert.equal(clock(),true);window.GENESIS_GAME_PAUSED=true;assert.equal(clock(),false)
})
