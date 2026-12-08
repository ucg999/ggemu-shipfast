import {test,beforeEach} from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore Browser module is shared with unbundled arcade pages.
import {localAddress,localDefaults,normalizeLocalConfig,loadLocalConfig,saveLocalConfig,requestLocalSpeech,transcribeLocal,localMessages,connectLocalAssistant} from '../../public/shared/ai-companion-local.js'
const calls:{url:string;options:any}[]=[]
beforeEach(()=>{const stored=new Map();Object.assign(globalThis,{localStorage:{getItem:(k:string)=>stored.get(k)||null,setItem:(k:string,v:string)=>stored.set(k,v)},window:{dispatchEvent:()=>{}},fetch:async(url:any,options:any)=>{calls.push({url:String(url),options});return new Response('{}')}});calls.length=0})

test('Qwen local TTS requests Chinese WAV with the selected voice and keeps caches separate from standard speech',async()=>{
 const qwen={...localDefaults,mode:'openai',localOnly:true,ttsEngine:'qwen3',tts:'http://127.0.0.1:8091/v1',ttsModel:'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice',voices:{xiaomei:'serena',sangbiao:'dylan',agent1:'uncle_fu'}}
 globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return new Response(new Uint8Array([1,2,3,4]))}
 const data={persona:'sangbiao',event:'preview'}
 await requestLocalSpeech(data,undefined,{...qwen,ttsEngine:'standard'})
 const first=await requestLocalSpeech(data,undefined,qwen)
 const cached=await requestLocalSpeech(data,undefined,qwen)
 assert.equal(calls.length,2);assert.equal(cached.cacheHit,true);assert(first.audio)
 const body=JSON.parse(calls[1].options.body);assert.equal(calls[1].url,'http://127.0.0.1:8091/v1/audio/speech')
 assert.equal(body.language,'Chinese');assert.equal(body.voice,'dylan');assert.equal(body.model,qwen.ttsModel);assert.equal(body.response_format,'wav')
 assert.equal(JSON.parse(calls[0].options.body).language,undefined);assert.equal(calls[1].options.credentials,'omit')
 assert.throws(()=>normalizeLocalConfig({...qwen,ttsEngine:'cloud'}),/本地语音方案/)
 assert.throws(()=>normalizeLocalConfig({...qwen,tts:'https://dashscope.aliyuncs.com/v1'}),/仅支持本机/)
})
test('one click connects only the recognized installed assistant and leaves failed attempts off',async()=>{
 globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return new Response('{}')}
 await assert.rejects(connectLocalAssistant(),/打开陪玩助手/);assert.equal(loadLocalConfig().mode,'off')
 globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return new Response(JSON.stringify({ready:true,mode:'local-generated',ttsModel:'Kokoro-82M-v1.1-zh'}))}
 await connectLocalAssistant();assert.equal(loadLocalConfig().mode,'bridge');assert.equal(loadLocalConfig().localOnly,true)
 assert(calls.every(call=>call.url==='http://127.0.0.1:8897/health'&&call.options.credentials==='omit'&&call.options.redirect==='error'))
})

test('only loopback HTTP addresses are accepted; cloud, LAN, credentials and redirects are excluded',()=>{
 for(const address of ['https://api.example.com/v1','http://localhost.evil/v1','http://192.168.1.2:8880','file:///a','http://user:pass@localhost:8880','http://127.0.0.1:8880?target=cloud','http://127.0.0.1:8880/#key'])assert.throws(()=>localAddress(address))
 for(const address of ['http://localhost:8880','http://127.0.0.1:8880'])assert.equal(localAddress(address+'/'),address)
})
test('off is the default and sends no requests; offline confirmation and local model names are required',async()=>{
 assert.equal(loadLocalConfig().mode,'off');await assert.rejects(requestLocalSpeech({persona:'xiaomei',event:'chat'}),/未连接/);assert.equal(calls.length,0)
 assert.throws(()=>normalizeLocalConfig({...localDefaults,mode:'bridge'}),/关闭云端/)
 assert.throws(()=>normalizeLocalConfig({...localDefaults,mode:'openai',localOnly:true,chatModel:'qwen3:cloud'}),/cloud/)
})
test('a disconnected local service never falls back to website or cloud inference',async()=>{
 saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true});globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});throw new TypeError('Failed to fetch')}
 await assert.rejects(requestLocalSpeech({persona:'xiaomei',event:'preview'}),/本机软件/);assert.equal(calls.length,1);assert.equal(calls[0].url,'http://127.0.0.1:8897/speak');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.credentials,'omit')
})
test('chat and synthesis use separate local endpoints and never pass an account ID or API key',async()=>{
 saveLocalConfig({...localDefaults,mode:'openai',localOnly:true});globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return String(url).endsWith('/chat/completions')?Response.json({choices:[{message:{content:'慢慢来，我陪着你。'}}]}):new Response(new Uint8Array([82,73,70,70,1,2,3,4]),{headers:{'Content-Type':'audio/wav'}})}
 const result=await requestLocalSpeech({persona:'xiaomei',event:'conversation',message:'你好',game:{title:'恐龙快打'},memory:{dialogue:[{user:'还记得我吗',assistant:'记得一起玩过'}]},owner:'private-account-id',apiKey:'not-forwarded'})
 assert.equal(result.text,'慢慢来，我陪着你。');assert.equal(result.source,'player-local');assert.deepEqual(calls.map(c=>c.url),['http://127.0.0.1:11434/v1/chat/completions','http://127.0.0.1:8880/v1/audio/speech'])
 const payload=JSON.parse(calls[0].options.body);assert.equal(payload.stream,false);assert.equal(payload.messages.at(-1).content,'你好');assert(!calls.some(c=>String(c.options.body).includes('private-account-id')||String(c.options.body).includes('not-forwarded')))
})
test('missing or empty local chat output does not synthesize invented fallback speech',async()=>{
 saveLocalConfig({...localDefaults,mode:'openai',localOnly:true});globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return Response.json({choices:[{message:{content:''}}]})}
 await assert.rejects(requestLocalSpeech({persona:'xiaomei',event:'chat'}),/没有返回/);assert.equal(calls.length,1)
})
test('microphone audio stays local, optional recognizer must be configured first',async()=>{
 saveLocalConfig({...localDefaults,mode:'openai',localOnly:true});await assert.rejects(transcribeLocal('AQID'),/识别接口/);assert.equal(calls.length,0)
 saveLocalConfig({...localDefaults,mode:'openai',localOnly:true,asr:'http://127.0.0.1:9000/v1'});globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return Response.json({text:'一起玩'})};assert.equal((await transcribeLocal('AQID')).text,'一起玩');assert.equal(calls[0].url,'http://127.0.0.1:9000/v1/audio/transcriptions');assert(calls[0].options.body instanceof FormData)
})
test('cancel signal reaches the local service and known memory is bounded in prompts',async()=>{
 saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true});const controller=new AbortController();globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});throw new DOMException('Aborted','AbortError')};controller.abort();await assert.rejects(requestLocalSpeech({persona:'xiaomei',event:'preview'},controller.signal),{name:'AbortError'});assert.equal(calls[0].options.signal,controller.signal)
 const messages=localMessages({persona:'agent1',event:'conversation',message:'继续',game:{voiceOnly:true},memory:{dialogue:Array.from({length:30},()=>({user:'你好',assistant:'一起玩'}))}});assert.equal(messages.length,8);assert.match(messages[0].content,/不操作角色/);assert.match(messages[0].content,/具体战况未知/)
})
test('public pages wait for a player gesture when browser loopback permission has not been granted',async()=>{
 const oldNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),oldLocation=Object.getOwnPropertyDescriptor(globalThis,'location')
 try{
  Object.defineProperty(globalThis,'location',{configurable:true,value:{hostname:'ucg999.com'}})
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{permissions:{query:async()=>({state:'prompt'})},userActivation:{isActive:false}}})
  saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true});await assert.rejects(requestLocalSpeech({persona:'xiaomei',event:'preview'}),/开启语音/);assert.equal(calls.length,0)
 }finally{if(oldNavigator)Object.defineProperty(globalThis,'navigator',oldNavigator);else delete (globalThis as any).navigator;if(oldLocation)Object.defineProperty(globalThis,'location',oldLocation);else delete (globalThis as any).location}
})

let permissionModule=0
async function freshLocalModule(){return import('../../public/shared/ai-companion-local.js?permission-test='+ ++permissionModule)}
async function publicPage(navigatorValue:any,run:()=>Promise<void>){
 const descriptors=['navigator','location'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const)
 try{
  Object.defineProperty(globalThis,'location',{configurable:true,value:{hostname:'ucg999.com'}})
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:navigatorValue})
  await run()
 }finally{for(const [key,value] of descriptors)if(value)Object.defineProperty(globalThis,key,value);else delete (globalThis as any)[key]}
}
const bridgeReply=()=>Response.json({persona:'xiaomei',text:'一起玩',audio:'AQID'})

test('missing, unsupported and unknown permission queries require a first user action',async()=>{
 for(const permissions of [undefined,{query:async()=>{throw new TypeError('Unknown permission')}},{query:async()=>({state:'unsupported'})}]){
  await publicPage({permissions,userActivation:{isActive:false}},async()=>{
   const local=await freshLocalModule();local.saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true})
   await assert.rejects(local.requestLocalSpeech({persona:'xiaomei',event:'preview'}),/开启语音/)
  })
 }
 assert.equal(calls.length,0)
})

test('successful manual fallback allows only the same target in the current document',async()=>{
 const activation={isActive:true}
 await publicPage({userActivation:activation},async()=>{
  const local=await freshLocalModule();local.saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true})
  globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return bridgeReply()}
  await local.requestLocalSpeech({persona:'xiaomei',event:'preview'});activation.isActive=false
  await local.requestLocalSpeech({persona:'xiaomei',event:'chat'});assert.equal(calls.length,2)
  for(const bridge of ['http://127.0.0.1:8898','http://127.0.0.1:8897/another','http://localhost:8897']){
   local.saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true,bridge})
   await assert.rejects(local.requestLocalSpeech({persona:'xiaomei',event:'chat'}),/开启语音/)
  }
  local.saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true})
  const reopened=await freshLocalModule();await assert.rejects(reopened.requestLocalSpeech({persona:'xiaomei',event:'chat'}),/开启语音/)
  assert.equal(calls.length,2)
 })
})

test('failed or cancelled fallback tests do not authorize later automatic requests',async()=>{
 for(const failure of ['network','http','abort']){
  const activation={isActive:true}
  await publicPage({userActivation:activation},async()=>{
   const local=await freshLocalModule(),controller=new AbortController();local.saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true})
   globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});if(failure==='network')throw new TypeError('Offline');if(failure==='http')return new Response('{}',{status:503});controller.abort();return bridgeReply()}
   if(failure==='abort')await local.requestLocalSpeech({persona:'xiaomei',event:'preview'},controller.signal)
   else await assert.rejects(local.requestLocalSpeech({persona:'xiaomei',event:'preview'}))
   const count=calls.length;activation.isActive=false
   await assert.rejects(local.requestLocalSpeech({persona:'xiaomei',event:'chat'}),/开启语音/);assert.equal(calls.length,count)
  })
 }
})

test('known denied or prompt states override compatibility grants and granted stays automatic',async()=>{
 const activation={isActive:true};let state='unsupported'
 await publicPage({permissions:{query:async()=>({state})},userActivation:activation},async()=>{
  const local=await freshLocalModule();local.saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true})
  globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return bridgeReply()}
  await local.requestLocalSpeech({persona:'xiaomei',event:'preview'});activation.isActive=false
  state='prompt';await assert.rejects(local.requestLocalSpeech({persona:'xiaomei',event:'chat'}),/开启语音/)
  state='denied';await assert.rejects(local.requestLocalSpeech({persona:'xiaomei',event:'chat'}),/未允许/)
  state='unsupported';await assert.rejects(local.requestLocalSpeech({persona:'xiaomei',event:'chat'}),/开启语音/)
  assert.equal(calls.length,1);state='granted';await local.requestLocalSpeech({persona:'xiaomei',event:'chat'});assert.equal(calls.length,2)
 })
})

test('one explicit test can finish separate chat and TTS after transient activation ends',async()=>{
 const activation={isActive:true}
 await publicPage({userActivation:activation},async()=>{
  const local=await freshLocalModule();local.saveLocalConfig({...localDefaults,mode:'openai',localOnly:true})
  globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});activation.isActive=false;return String(url).endsWith('/chat/completions')?Response.json({choices:[{message:{content:'一起玩'}}]}):new Response(new Uint8Array([82,73,70,70,1,2,3,4]))}
  await local.requestLocalSpeech({persona:'xiaomei',event:'conversation',message:'你好'})
  assert.deepEqual(calls.map(c=>c.url),['http://127.0.0.1:11434/v1/chat/completions','http://127.0.0.1:8880/v1/audio/speech'])
  await local.requestLocalSpeech({persona:'xiaomei',event:'conversation',message:'继续'});assert.equal(calls.length,3)
  assert(calls.every(c=>c.options.credentials==='omit'&&c.options.redirect==='error'&&c.options.targetAddressSpace==='loopback'))
 })
})

test('recognition uses the same first-action guard and only reuses its tested target',async()=>{
 const activation={isActive:false}
 await publicPage({userActivation:activation},async()=>{
  const local=await freshLocalModule();local.saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true})
  globalThis.fetch=async(url:any,options:any)=>{calls.push({url:String(url),options});return String(url).endsWith('/transcribe')?Response.json({text:'一起玩'}):bridgeReply()}
  await assert.rejects(local.transcribeLocal('AQID'),/开启语音/);assert.equal(calls.length,0)
  activation.isActive=true;await local.requestLocalSpeech({persona:'xiaomei',event:'preview'});activation.isActive=false
  assert.equal((await local.transcribeLocal('AQID')).text,'一起玩');assert.equal(calls[1].url,'http://127.0.0.1:8897/transcribe')
  local.saveLocalConfig({...localDefaults,mode:'openai',localOnly:true,asr:'http://127.0.0.1:9000/v1'})
  await assert.rejects(local.transcribeLocal('AQID'),/开启语音/);assert.equal(calls.length,2)
 })
})
