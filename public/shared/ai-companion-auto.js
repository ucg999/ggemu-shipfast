import {AUTO_LINES} from './companion-auto/v1/lines.js';
import {requestLocalSpeech,loadLocalConfig} from './ai-companion-local.js';
export const AUTO_KEY='ucg-companion-auto-v1';
export function loadAutoConfig(){try{const c=JSON.parse(localStorage.getItem(AUTO_KEY)||'null'),old=JSON.parse(localStorage.getItem('ucg-companion-local-v1')||'null');return {enabled:c?c.enabled!==false:old?.mode!=='off',mode:c?.mode==='improv'?'improv':'preset'}}catch{return {enabled:true,mode:'preset'}}}
export function saveAutoConfig(c){const next={enabled:c.enabled!==false,mode:c.mode==='improv'?'improv':'preset'};localStorage.setItem(AUTO_KEY,JSON.stringify(next));window.dispatchEvent(new Event('ucg-companion-local-change'));return next}
export const autoEnabled=()=>loadAutoConfig().enabled;
const cursor=new Map(),cache=new Map();
export function chooseAutoLine(data){
 const banks=AUTO_LINES[data.persona];if(!banks)throw Error('未知人物');let event=data.event==='greeting'?'preview':data.event;
 const s=data.scene||{};
 if(['low','crowd','clear','stage','round-win','round-loss','good-hit','player-hit','friendly-received','friendly-given'].includes(event)&&s.known!==true)event='company';
 if(event==='low'&&!(s.hp>0&&s.hp<25)||event==='crowd'&&!(s.enemies>=4)||event==='clear'&&s.enemies!==0)event='company';
 if(event==='round-win'&&!(s.round?.wins>0)||event==='round-loss'&&!(s.round?.losses>0))event='company';
 const lines=banks[event]||banks.company,recent=data.memory?.history||[],usable=lines.filter(x=>!recent.slice(-3).includes(x.text)),pool=usable.length?usable:lines.filter(x=>x.text!==recent.at(-1)),options=pool.length?pool:lines,key=data.persona+':'+event,n=cursor.get(key)||0;cursor.set(key,n+1);return {...options[n%options.length],event};
}
async function preset(data,signal){
 const item=chooseAutoLine(data);let audio=cache.get(item.url);
 if(!audio){const response=await fetch(item.url,{signal,credentials:'same-origin',cache:'force-cache',redirect:'error'});if(!response.ok)throw Error('预设语音暂未加载，请稍后再试。');const bytes=new Uint8Array(await response.arrayBuffer());if(signal?.aborted)throw new DOMException('Aborted','AbortError');if(bytes.length>400000)throw Error('语音文件异常');let raw='';for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));audio=btoa(raw);cache.set(item.url,audio);while(cache.size>32)cache.delete(cache.keys().next().value);}
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');return {text:item.text,audio,persona:data.persona,source:'preset-event-voice',preset:true};
}
export const requestPresetSpeech=preset;
export async function requestAutomaticSpeech(data,signal){
 if(!autoEnabled())return {skip:true,persona:data.persona};
 if(loadAutoConfig().mode==='improv'){
  const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();const timer=setTimeout(abort,8000);
  try{const c=loadLocalConfig();if(c.mode==='off')throw Error('未连接小模型');return await requestLocalSpeech({...data,event:data.event==='conversation'?'company':data.event,message:undefined},controller.signal,c)}
  catch(error){if(signal?.aborted)throw error;const result=await preset(data,signal);return {...result,fallback:true};}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
 }
 return preset(data,signal);
}
