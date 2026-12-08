import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {JSDOM} from 'jsdom'

const source=readFileSync(new URL('../../public/shared/ai-companion-runtime.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'')
const sessionKey='ucg-ai-companion-session-v1'

function runtime({path='/arcade-online/dino/',href='/arcade-online/dino/index.html',owner='guest-local'}={}){
 const dom=new JSDOM('<!doctype html><div class="function-bar"></div><div id="cheats-dialog"><div class="save-dialog"></div></div>',{url:'https://ucg999.com'+path,runScripts:'outside-only'})
 const w=dom.window as any,intervals:(()=>void)[]=[],requests:string[]=[]
 w.matchMedia=()=>({matches:false})
 w.setInterval=(callback:()=>void)=>{intervals.push(callback);return intervals.length}
 w.setTimeout=()=>1
 w.fetch=(url:unknown)=>{requests.push(String(url));throw Error('Unexpected network request')}
 w.createCompanionChat=()=>({bind(){},cancel(){},recording:false,busy:false})
 w.createTalkDirector=()=>({next:()=>({delay:5000})})
 w.createCompanionAudio=()=>({controls(){},applyGame(){},aiLevel:1})
 w.requestLocalSpeech=()=>{requests.push('model');throw Error('Unexpected model request')}
 w.localVoiceEnabled=()=>false
 w.localMicEnabled=()=>false
 w.LOCAL_CONFIG_KEY='local-config-test'
 w.mountLocalSettings=()=>{}
 w.sessionStorage.setItem(sessionKey,JSON.stringify({source:'player-local-v1',ticket:'test-local-ticket',owner,game:{id:'dino',href,title:'恐龙快打',team:true},seats:[{slot:2,persona:'xiaomei'}],entered:false,nativeCredits:true}))
 w.eval(source)
 w.document.dispatchEvent(new w.Event('DOMContentLoaded'))
 return {w,requests,tick(){for(const callback of intervals)callback()},identity(type:string,detail:any){w.dispatchEvent(new w.CustomEvent(type,{detail}))},close(){dom.window.close()}}
}

test('directory redirects and index.html activate the same local companion and survive its periodic check',()=>{
 for(const [path,href] of [['/arcade-online/dino/','/arcade-online/dino/index.html'],['/arcade-online/dino/index.html','/arcade-online/dino/'],['/arcade-online/dino/index.html','/arcade-online/dino/index.html']]){
  const r=runtime({path,href});try{
   assert.equal(r.w.UcgCompanionGate.active,true)
   assert.equal(r.w.UcgCompanionGate.nameFor(2),'小美')
   assert.equal(JSON.parse(r.w.sessionStorage.getItem(sessionKey)).entered,true)
   r.tick();assert.equal(r.w.UcgCompanionGate.active,true)
   assert.deepEqual(r.requests,[])
  }finally{r.close()}
 }
})

test('canonical page matching still rejects another game, prefix paths and cross-origin sessions',()=>{
 for(const href of ['/arcade-online/ffight/index.html','/arcade-online/dino/index.html/extra','/arcade-online/dino','https://other.example/arcade-online/dino/index.html','http://ucg999.com/arcade-online/dino/index.html']){
  const r=runtime({href});try{assert.equal(r.w.UcgCompanionGate.active,false,href);assert.deepEqual(r.requests,[])}finally{r.close()}
 }
})

test('moving to a different game ends an active companion on the existing timer',()=>{
 const r=runtime();try{
  assert.equal(r.w.UcgCompanionGate.active,true)
  r.w.history.replaceState(null,'','/arcade-online/ffight/')
  r.tick();assert.equal(r.w.UcgCompanionGate.active,false)
  assert.equal(r.w.sessionStorage.getItem(sessionKey),null)
  assert.deepEqual(r.requests,[])
 }finally{r.close()}
})

for(const type of ['ucg-member-access-changed','ucg999-member-session-change']){
 test(`${type}: guest refresh retains the selection, while signing in ends it`,()=>{
  const r=runtime();try{
   for(const detail of [null,undefined,{id:null}]){r.identity(type,detail);assert.equal(r.w.UcgCompanionGate.active,true)}
   r.tick();assert.equal(r.w.UcgCompanionGate.active,true)
   r.identity(type,{id:'member-a'});assert.equal(r.w.UcgCompanionGate.active,false)
   assert.equal(r.w.sessionStorage.getItem(sessionKey),null)
   assert.deepEqual(r.requests,[])
  }finally{r.close()}
 })
 test(`${type}: member refresh retains the selection, but changed or missing identity ends it`,()=>{
  for(const detail of [{id:'member-b'},null]){
   const r=runtime({owner:'member-a'});try{
    r.identity(type,{id:'member-a'});assert.equal(r.w.UcgCompanionGate.active,true)
    r.identity(type,detail);assert.equal(r.w.UcgCompanionGate.active,false)
    assert.equal(r.w.sessionStorage.getItem(sessionKey),null)
    assert.deepEqual(r.requests,[])
   }finally{r.close()}
  }
 })
}

test('explicit logout still clears a guest companion',()=>{
 const r=runtime();try{
  r.w.dispatchEvent(new r.w.Event('ucg-member-logout'))
  assert.equal(r.w.UcgCompanionGate.active,false)
  assert.equal(r.w.sessionStorage.getItem(sessionKey),null)
  assert.deepEqual(r.requests,[])
 }finally{r.close()}
})
