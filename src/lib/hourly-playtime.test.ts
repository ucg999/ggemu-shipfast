import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {stripTypeScriptTypes} from 'node:module'
import {createWantedSessionGate} from '../../public/shared/wanted-session.js'

async function setup(startStatus=200, memberId: string | null='test-member'){
 let now=1700000000000,serial=0,timer:Function=()=>{}
 const posts:any[]=[],events:any={},wevents:any={},data:any={}
 const storage={getItem:(k:string)=>data[k]??null,setItem:(k:string,v:string)=>{data[k]=v},removeItem:(k:string)=>delete data[k]}
 const document:any={hidden:false,hasFocus:()=>true,querySelector:()=>null,querySelectorAll:()=>[],addEventListener:(k:string,f:Function)=>events[k]=f,removeEventListener(){}}
 const settle=async()=>{for(let i=0;i<100;i++)await Promise.resolve()}
 const source=fs.readFileSync(new URL('../../public/shared/wanted-game-playtime.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export function','function')
 const request=async(_u:string,o:any)=>{
  const body=JSON.parse(o.body),status=body.action==='session-start'?startStatus:200
  posts.push(body)
  return { ok:status===200,status,json:async()=>({completed:body.submissions?.map((row:any)=>row.submissionKey)??[]}) }
 }
 vm.runInNewContext(source+'\nstartWantedGameplayClock(()=>true, memberId)',{ensureWantedSession:createWantedSessionGate({now:()=>now,storage,fetch:request}),memberId,document,location:{pathname:'/arcade-online/dino/index.html'},getCoinPlaytimeGameId:()=>null,window:{addEventListener:(k:string,f:Function)=>wevents[k]=f,removeEventListener(){}},localStorage:storage,navigator:{},crypto:{randomUUID:()=>String(++serial)},Date:class extends Date{static now(){return now}},performance:{now:()=>now},setInterval:(f:Function)=>{timer=f},clearInterval(){},fetch:request})
 const tick=async(input=true)=>{if(input)events.pointerdown?.({isTrusted:true});now+=2000;timer();await settle()}
 const manual=async()=>{const waits:Promise<any>[]=[];wevents['ucg999-playtime-sync']({detail:{waits}});await Promise.all(waits)}
 return {posts,tick,manual,events,wevents,document,settle}
}

test('wanted time remains local until the hour, then sends every checkpoint',async()=>{
 const t=await setup()
 for(let i=0;i<1799;i++)await t.tick()
 assert.equal(t.posts.filter(p=>p.action==='session').length,0)
 await t.tick()
 const requests=t.posts.filter(p=>p.action==='session-batch')
 assert.equal(requests.length,1)
 const rows=requests.flatMap(p=>p.submissions)
 assert.equal(rows.reduce((n,p)=>n+p.seconds,0),3598)
 assert.equal(new Set(rows.map(p=>p.submissionKey)).size,rows.length)
})

test('wanted manual refresh and exit send remaining time without double counting',async()=>{
 const t=await setup();for(let i=0;i<16;i++)await t.tick()
 t.document.hidden=true;t.events.visibilitychange();await t.settle()
 assert.equal(t.posts.filter(p=>p.action==='session').length,0)
 await t.manual();await t.manual()
 const submitted=()=>t.posts.flatMap(p=>p.submissions??[]).reduce((n,p)=>n+p.seconds,0)
 assert.equal(submitted(),30)
 t.document.hidden=false;for(let i=0;i<11;i++)await t.tick()
 t.wevents.pagehide();await t.settle()
 assert.equal(submitted(),50)
})

test('a guest rejection stops the active timer from retrying every two seconds',async()=>{
 const t=await setup(401)
 for(let i=0;i<300;i++)await t.tick()
 assert.equal(t.posts.filter(p=>p.action==='session-start').length,1)
 await t.tick()
 assert.equal(t.posts.filter(p=>p.action==='session-start').length,2)
 assert.equal(t.posts.filter(p=>p.action==='session-batch').length,0)
})

test('a visitor without a member identity makes no wanted requests', async () => {
 const t=await setup(200,null)
 for(let i=0;i<20;i++)await t.tick()
 assert.deepEqual(t.posts,[])
})

test('opening an idle game and manual refresh do not start a wanted session',async()=>{
 const t=await setup();for(let i=0;i<20;i++)await t.tick(false)
 await t.manual();assert.deepEqual(t.posts,[])
 await t.tick();assert.equal(t.posts.filter(p=>p.action==='session-start').length,1)
})

test('server time guard accepts the full hour but cannot credit it twice',async()=>{
 const source=fs.readFileSync(new URL('../routes/api.wanted.ts',import.meta.url),'utf8')
 const constants=source.match(/const (?:GAME|ONLINE)_TIME_BUCKET_SECONDS = \d+/g)!.join('\n')
 const fn=source.slice(source.indexOf('async function claimVerifiedSeconds('),source.indexOf('function normalizeGuestName('))
 let now=1700000000000,guard:any=null
 const db={prepare:(sql:string)=>({bind:(...args:any[])=>({
  first:async()=>({...guard}),
  run:async()=>{
   if(sql.includes('INSERT OR IGNORE'))guard??={available_seconds:0,updated_at_ms:args[2]}
   if(sql.includes('UPDATE wanted_time_guards')){
    if(guard.updated_at_ms!==args[4])return {meta:{changes:0}}
    guard={available_seconds:args[0],updated_at_ms:args[1]}
   }
   return {meta:{changes:1}}
  }
 })})}
 const context=vm.createContext({leaderboardDb:()=>db,Date:class extends Date{static now(){return now}}})
 vm.runInContext(stripTypeScriptTypes(constants+'\n'+fn),context)
 for(const kind of ['game','online']){
  guard=null
  assert.equal(await vm.runInContext(`claimVerifiedSeconds('member:a','${kind}',0)`,context),0)
  now+=3600000
  assert.equal(await vm.runInContext(`claimVerifiedSeconds('member:a','${kind}',3600)`,context),3600)
  assert.equal(await vm.runInContext(`claimVerifiedSeconds('member:a','${kind}',3600)`,context),0)
 }
})
