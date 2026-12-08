// Player-owned inference only. Never proxy prompts, recordings or keys through the website.
import {waitForOfflineVoice} from './ai-companion-system-voice.js';
export const LOCAL_CONFIG_KEY='ucg-companion-local-v1';
export const localDefaults={mode:'off',localOnly:false,bridge:'http://127.0.0.1:8897',chat:'http://127.0.0.1:11434/v1',chatModel:'qwen2.5:3b',tts:'http://127.0.0.1:8880/v1',ttsModel:'kokoro',asr:'',asrModel:'whisper-1',voices:{xiaomei:'zf_001',sangbiao:'zm_009',agent1:'zm_009'}};
const personas={xiaomei:['小美','温柔俏皮的女玩家'],sangbiao:['丧彪','爽朗讲义气的男玩家'],agent1:['智能体1号','认真又有冷幽默的机器人']};
export function localAddress(value){
 let url;try{url=new URL(String(value))}catch{throw Error('请输入完整的本机地址，例如 http://127.0.0.1:8897')}
 if(!['http:','https:'].includes(url.protocol)||!['127.0.0.1','localhost'].includes(url.hostname)||url.username||url.password||url.search||url.hash)throw Error('仅支持本机 localhost 或 127.0.0.1 地址，不接云端服务。');
 return url.href.replace(/\/+$/,'');
}
const field=value=>typeof value==='string'?value.trim().slice(0,160):'';
function model(value){const name=field(value);if(!name||/cloud|https?:|[\r\n]/i.test(name))throw Error('请选择已下载的本地模型，不使用 cloud 模型。');return name}
export function normalizeLocalConfig(input){
 const c={...localDefaults,...input,voices:{...localDefaults.voices,...input?.voices}};
 c.ttsEngine=c.ttsEngine??'standard';if(!['standard','qwen3','system'].includes(c.ttsEngine))throw Error('请选择支持的本地语音方案。');
 if(!['off','bridge','openai'].includes(c.mode))throw Error('请选择本地连接方式。');
 if(c.mode==='off')return {...c,mode:'off',localOnly:false};
 if(c.localOnly!==true)throw Error('请确认本地软件已关闭云端功能。');
 if(c.mode==='bridge')c.bridge=localAddress(c.bridge);
 else{c.chat=localAddress(c.chat);c.chatModel=model(c.chatModel);if(c.ttsEngine==='system'){c.asr='';return c}c.tts=localAddress(c.tts);c.asr=field(c.asr)?localAddress(c.asr):'';c.ttsModel=model(c.ttsModel);c.asrModel=model(c.asrModel);for(const id of Object.keys(personas))c.voices[id]=model(c.voices[id])}
 return c;
}
export function loadLocalConfig(){try{return normalizeLocalConfig(JSON.parse(localStorage.getItem(LOCAL_CONFIG_KEY)||'null')||localDefaults)}catch{return {...localDefaults,voices:{...localDefaults.voices}}}}
export function saveLocalConfig(input){const c=normalizeLocalConfig(input);localStorage.setItem(LOCAL_CONFIG_KEY,JSON.stringify(c));window.dispatchEvent(new Event('ucg-companion-local-change'));return c}
export const localVoiceEnabled=()=>loadLocalConfig().mode!=='off';
export const localMicEnabled=()=>{const c=loadLocalConfig();return c.mode==='bridge'||c.mode==='openai'&&!!c.asr};
// Compatibility grants live only in this document and cover one exact base URL.
const verifiedLocalTargets=new Set();
const userInitiated=()=>globalThis.navigator?.userActivation?.isActive===true;
async function localFetch(base,path,options={},fromUser=false){
 const target=localAddress(base),url=target+path;
 let rememberTarget=false;
 if(typeof location!=='undefined'&&!['localhost','127.0.0.1'].includes(location.hostname)){
  let state='unknown';try{const permission=await globalThis.navigator?.permissions?.query({name:'loopback-network'});if(['granted','prompt','denied'].includes(permission?.state))state=permission.state}catch{}
  if(state==='denied'){verifiedLocalTargets.delete(target);throw Error('浏览器未允许本地连接，请在网站权限中允许后再测试。');}
  if(state!=='granted'&&!fromUser&&!(state==='unknown'&&verifiedLocalTargets.has(target)))throw Error('请先点“开启语音”，允许浏览器连接陪玩助手。');
  rememberTarget=state==='unknown'&&fromUser;
 }
 try{
  const response=await fetch(url,{...options,mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',targetAddressSpace:'loopback'});
  if(!response.ok)throw Error(response.status===429?'陪玩正在准备，请稍后重试。':'陪玩助手暂时不可用，请重新打开后再试。');
  if(rememberTarget&&!options.signal?.aborted)verifiedLocalTargets.add(target);
  return response;
 }catch(error){if(error.name==='AbortError')throw error;if(error instanceof TypeError)throw Error('未连上本机软件。请启动服务、允许本网站跨域和浏览器本地连接权限。');throw error}
}
const jsonPost=(body,signal)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
async function json(response){if(Number(response.headers.get('Content-Length'))>3000000)throw Error('本机返回内容过大。');const body=await response.text();if(body.length>3000000)throw Error('本机返回内容过大。');return JSON.parse(body)}
const clean=(value,n=80)=>String(value??'').replace(/[\r\n<>]/g,' ').slice(0,n);
export function localMessages(data){
 const [name,style]=personas[data.persona]||personas.xiaomei,m=data.memory||{},s=data.scene||{},g=data.game||{};
 const facts=s.known?`片刻前的战况：玩家血量${Number(s.hp)||0}，附近敌人${Number(s.enemies)||0}，对手血量${s.opponentHp==null?'未知':Number(s.opponentHp)||0}。只描述这些已知事实，不猜招式和胜负。`:'具体战况未知，不猜血量、招式、敌人和胜负。';
 const system=`你是AI陪玩${name}，${style}。陪玩家玩《${clean(g.title,40)}》。${g.voiceOnly?'你只在旁边聊天和加油，不操作角色。':''}用一两句自然中文口语，最多60字，不带角色前缀或动作描述。不能执行充值、投币、账户操作，不能声称做了这些事。不会的攻略坦白说，不编按键。${facts}真实相处次数${Math.max(0,Number(m.sessions)||0)}。一起玩过：${(m.games||[]).slice(-3).map(x=>clean(x,30)).join('、')}。不要重复最近的话：${(m.history||[]).slice(-3).map(x=>clean(x)).join('；')}。`;
 const messages=[{role:'system',content:system}];
 if(data.event==='conversation')for(const turn of (m.dialogue||[]).slice(-3)){if(typeof turn.user==='string'&&typeof turn.assistant==='string')messages.push({role:'user',content:clean(turn.user,160)},{role:'assistant',content:clean(turn.assistant,100)})}
 const topics={banter:'轻松开个小玩笑',curious:'随口聊个有趣想法，最多问一个问题',cheer:'像朋友一样鼓励我',company:'自然陪我聊一句',reminisce:'只根据真实经历聊一句，不捏造往事',watch:'像坐在我身边看游戏一样随口接一句',coach:'只分享确定的基础建议，不编招式',react:'根据已知战况自然反应一句'};
 messages.push({role:'user',content:data.event==='conversation'?clean(data.message,160):(topics[data.topic]||topics.company)+'。事件：'+clean(data.event,30)+'。不要复述任务，直接说那句话。'});return messages;
}
function base64(bytes){let raw='';for(let i=0;i<bytes.length;i+=32768)raw+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(raw)}
function audioBytes(value){if(typeof value!=='string'||value.length>2800000)throw Error('本机语音数据异常。');return Uint8Array.from(atob(value),c=>c.charCodeAt(0))}
const cache=new Map();
async function cacheId(c,text,id){const bytes=new TextEncoder().encode(JSON.stringify([2,c.tts,c.ttsModel,c.voices[id],c.ttsEngine,c.ttsEngine==='qwen3'?'Chinese':'Auto',id,text]));return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')}
async function disk(action,key,value){
 if(typeof indexedDB==='undefined')return;
 return new Promise(resolve=>{let db,finished=false;const done=v=>{if(finished)return;finished=true;clearTimeout(timer);db?.close();resolve(v)},timer=setTimeout(()=>done(),600);try{const open=indexedDB.open('ucg-companion-local-audio-v1',1);open.onupgradeneeded=()=>open.result.createObjectStore('audio',{keyPath:'key'});open.onerror=()=>done();open.onsuccess=()=>{db=open.result;if(finished){db.close();return}const tx=db.transaction('audio',action==='get'?'readonly':'readwrite'),store=tx.objectStore('audio');tx.onerror=()=>done();if(action==='get'){const req=store.get(key);req.onsuccess=()=>done(req.result&&Date.now()-req.result.at<30*86400000?req.result.audio:undefined)}else{store.put({key,at:Date.now(),audio:value});const all=store.getAll();all.onsuccess=()=>{let size=0;for(const [n,row] of all.result.sort((a,b)=>b.at-a.at).entries()){size+=row.audio.length;if(n>=32||size>24000000||Date.now()-row.at>30*86400000)store.delete(row.key)}};tx.oncomplete=()=>done(true)}}}catch{done()}});
}
async function synthesize(c,text,id,signal,fromUser){
 if(c.ttsEngine==='system'){await waitForOfflineVoice(signal);return {systemSpeech:true}}
 const key=await cacheId(c,text,id);if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 let saved=cache.get(key)||await disk('get',key);if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 if(saved)return {audio:saved,cacheHit:true};
 const response=await localFetch(c.tts,'/audio/speech',jsonPost({model:c.ttsModel,input:text,voice:c.voices[id],response_format:'wav',...(c.ttsEngine==='qwen3'?{language:'Chinese'}:{})},signal),fromUser);
 if(Number(response.headers.get('Content-Length'))>2000000)throw Error('本机声音过长，请缩短回复。');const bytes=new Uint8Array(await response.arrayBuffer());if(!bytes.length||bytes.length>2000000)throw Error('本机语音数据异常。');
 const audio=base64(bytes);cache.set(key,audio);while(cache.size>8)cache.delete(cache.keys().next().value);void disk('put',key,audio);return {audio,cacheHit:false};
}
const intros={xiaomei:'我是小美，这局陪你一起玩，咱们慢慢打。',sangbiao:'我是丧彪，玩游戏嘛，咱们开心最重要。',agent1:'智能体一号已就位，快乐陪玩程序开始执行。'};
export async function requestLocalSpeech(data,signal,config=loadLocalConfig()){
 const fromUser=userInitiated(); // Preserve this test action across chat/TTS awaits.
 const c=normalizeLocalConfig(config);if(c.mode==='off')throw Error('语音未连接，请先点“开启语音”。');if(!personas[data.persona])throw Error('请选择陪玩人物。');
 if(c.ttsEngine==='system')await waitForOfflineVoice(signal);
 if(c.mode==='bridge'){
  const result=await json(await localFetch(c.bridge,'/speak',jsonPost(data,signal),fromUser));
  if(result.skip===true)return result;if(result.persona!==data.persona)throw Error('本机返回了不同人物的声音。');audioBytes(result.audio);return result;
 }
 let text;
 if(['preview','greeting'].includes(data.event))text=intros[data.persona];
 else if(data.event==='insufficient')text='游戏里没有余币啦，请在外面投币后再一起玩。';
 else{
  const messages=localMessages(data);if(data.event!=='conversation')messages[0].content+='玩家不会回复你，只主动解说和陪伴，不提问、不等待回应。只根据已知战况，不编造胜负或操作。';
  const response=await json(await localFetch(c.chat,'/chat/completions',jsonPost({model:c.chatModel,messages,stream:false,max_tokens:96,temperature:.85},signal),fromUser));
  const content=response.choices?.[0]?.message?.content;if(typeof content!=='string')throw Error('本地聊天模型没有返回对白。');text=content.replace(/<think>[\s\S]*?<\/think>/g,'').trim().slice(0,80);if(!text)throw Error('本地聊天模型没有返回对白。');
  if(data.event!=='conversation'&&(/[？?]/.test(text)||/通关|赢下整场|整场获胜/.test(text)||data.scene?.known!==true&&/血量|生命值|掉血|受伤|敌人|对手|赢了|赢啦|获胜|击败|过关|打中/.test(text)))throw Error('解说缺少可靠战况，改用预设语音。');
 }
 const result=await synthesize(c,text,data.persona,signal,fromUser);return {text,persona:data.persona,source:'player-local',...result};
}
export async function transcribeLocal(audio,signal){
 const fromUser=userInitiated(),c=loadLocalConfig();if(c.mode==='bridge')return json(await localFetch(c.bridge,'/transcribe',jsonPost({audio},signal),fromUser));
 if(c.mode!=='openai'||!c.asr)throw Error('先填写本地语音识别接口，也可以用文字对话。');
 const form=new FormData();form.append('file',new Blob([audioBytes(audio)],{type:'audio/wav'}),'speech.wav');form.append('model',c.asrModel);
 return json(await localFetch(c.asr,'/audio/transcriptions',{method:'POST',body:form,signal},fromUser));
}

export async function connectLocalAssistant(signal){
 const result=await json(await localFetch(localDefaults.bridge,'/health',{signal},userInitiated()));
 if(result.ready!==true||result.mode!=='local-generated'||result.ttsModel!=='Kokoro-82M-v1.1-zh')throw Error('请先打开陪玩助手，再试一次。');
 return saveLocalConfig({...localDefaults,mode:'bridge',localOnly:true});
}
