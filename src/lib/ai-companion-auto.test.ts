import {test,beforeEach} from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore shared browser modules
import {chooseAutoLine,requestAutomaticSpeech,saveAutoConfig,loadAutoConfig} from '../../public/shared/ai-companion-auto.js'
// @ts-ignore shared browser module
import {saveLocalConfig,localDefaults} from '../../public/shared/ai-companion-local.js'
// @ts-ignore shared browser module
import {offlineChineseVoices} from '../../public/shared/ai-companion-system-voice.js'
beforeEach(()=>{const stored=new Map();Object.assign(globalThis,{localStorage:{getItem:(k:string)=>stored.get(k)||null,setItem:(k:string,v:string)=>stored.set(k,v)},window:{dispatchEvent(){}},fetch:async()=>new Response(new Uint8Array([1,2,3]))})})
test('preset is available by default and only uses static same-site audio',async()=>{
 const calls:string[]=[];globalThis.fetch=async(url:any)=>{calls.push(String(url));return new Response(new Uint8Array([1,2,3]))}
 assert.deepEqual(loadAutoConfig(),{enabled:true,mode:'preset'})
 const data=await requestAutomaticSpeech({persona:'agent1',event:'preview'})
 assert.equal(data.preset,true);assert(data.audio);assert(calls.every(u=>u.startsWith('/shared/companion-auto/v1/')))
})
test('an existing explicit voice-off preference remains off until the player enables it',()=>{
 saveLocalConfig({...localDefaults,mode:'off'});assert.equal(loadAutoConfig().enabled,false);saveAutoConfig({enabled:true,mode:'preset'});assert.equal(loadAutoConfig().enabled,true)
})
test('optional system speech selects only installed Chinese local voices, never remote voices',()=>{
 const old=(globalThis as any).speechSynthesis
 try{(globalThis as any).speechSynthesis={getVoices:()=>[{name:'remote',localService:false,lang:'zh-CN'},{name:'english',localService:true,lang:'en-US'},{name:'local',localService:true,lang:'zh-CN'}]};assert.deepEqual(offlineChineseVoices().map((v:any)=>v.name),['local'])}finally{(globalThis as any).speechSynthesis=old}
})
test('unknown or invalid facts never produce low-health, crowd or victory claims',()=>{
 for(const event of ['low','crowd','clear','stage','round-win','round-loss','good-hit'])assert.equal(chooseAutoLine({persona:'xiaomei',event,scene:{known:false}}).event,'company')
 assert.equal(chooseAutoLine({persona:'xiaomei',event:'low',scene:{known:true,hp:0}}).event,'company')
 assert.equal(chooseAutoLine({persona:'xiaomei',event:'round-win',scene:{known:true,round:{wins:0}}}).event,'company')
 assert.equal(chooseAutoLine({persona:'xiaomei',event:'round-win',scene:{known:true,round:{wins:1}}}).event,'round-win')
 const one=chooseAutoLine({persona:'xiaomei',event:'company'}),two=chooseAutoLine({persona:'xiaomei',event:'company',memory:{history:[one.text]}});assert.notEqual(one.text,two.text)
})
test('unavailable improvisation falls back to real preset data without changing the selected mode',async()=>{
 saveLocalConfig({...localDefaults,mode:'openai',localOnly:true});saveAutoConfig({enabled:true,mode:'improv'})
 globalThis.fetch=async(url:any)=>{if(String(url).startsWith('http'))throw Error('Model unavailable');return new Response(new Uint8Array([1,2,3]))}
 const data=await requestAutomaticSpeech({persona:'sangbiao',event:'chat',scene:{known:false}})
 assert.equal(data.fallback,true);assert.equal(data.preset,true);assert(data.audio);assert.equal(loadAutoConfig().mode,'improv')
})
test('muting or aborting never turns into a fallback voice after exit',async()=>{
 saveAutoConfig({enabled:false});assert.equal((await requestAutomaticSpeech({persona:'xiaomei'})).skip,true)
 saveAutoConfig({enabled:true});const ctrl=new AbortController();ctrl.abort();await assert.rejects(requestAutomaticSpeech({persona:'agent1',event:'stage',scene:{known:true}},ctrl.signal),{name:'AbortError'})
})
test('slow improvisation times out into preset audio, while user cancellation remains silent',async(t)=>{
 t.mock.timers.enable({apis:['setTimeout']});saveLocalConfig({...localDefaults,mode:'openai',localOnly:true});saveAutoConfig({enabled:true,mode:'improv'});
 globalThis.fetch=async(url:any,options:any)=>{if(String(url).startsWith('http'))return new Promise((resolve,reject)=>{if(options.signal.aborted)reject(new DOMException('Aborted','AbortError'));else options.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})});return new Response(new Uint8Array([1,2,3]))}
 const pending=requestAutomaticSpeech({persona:'agent1',event:'chat',scene:{known:false}});t.mock.timers.tick(8000);const result=await pending;assert.equal(result.fallback,true);assert(result.audio)
})
test('questions and invented unknown victories fall back instead of becoming automatic commentary',async()=>{
 saveLocalConfig({...localDefaults,mode:'openai',localOnly:true});saveAutoConfig({enabled:true,mode:'improv'});
 for(const text of ['你想聊些什么？','你已经通关了。']){
  globalThis.fetch=async(url:any)=>String(url).startsWith('http')?new Response(JSON.stringify({choices:[{message:{content:text}}]})):new Response(new Uint8Array([1,2,3]))
  const result=await requestAutomaticSpeech({persona:'sangbiao',event:'chat',scene:{known:false}});assert.equal(result.fallback,true)
 }
})
