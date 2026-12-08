export function offlineChineseVoices(){return (globalThis.speechSynthesis?.getVoices?.()||[]).filter(v=>v.localService===true&&/^zh(?:[-_]|$)/i.test(v.lang))}
export async function waitForOfflineVoice(signal){
 if(offlineChineseVoices().length)return;
 await new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);globalThis.speechSynthesis?.removeEventListener?.('voiceschanged',done);signal?.removeEventListener('abort',done);resolve()};globalThis.speechSynthesis?.addEventListener?.('voiceschanged',done);signal?.addEventListener('abort',done,{once:true});timer=setTimeout(done,1200)});
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 if(!offlineChineseVoices().length)throw Error('本机没有可用的中文离线音色；预设语音仍可使用。');
}
export function createSystemVoiceSource(text,persona,volume=1){
 const voices=offlineChineseVoices();if(!voices.length)throw Error('没有中文离线音色');
 const utterance=new SpeechSynthesisUtterance(String(text).slice(0,100));
 const pattern=persona==='xiaomei'?/huihui|yaoyao|xiaoxiao|female|女/i:/kangkang|male|男/i;
 utterance.voice=voices.find(v=>pattern.test(v.name))||voices[0];utterance.lang=utterance.voice.lang;utterance.rate=1.02;utterance.pitch=persona==='agent1'?.8:persona==='sangbiao'?.9:1.08;utterance.volume=Math.max(0,Math.min(1,volume));
 let active=false,ended=false;const source={onended:null,start(){active=true;speechSynthesis.speak(utterance)},stop(){if(active&&!ended){ended=true;speechSynthesis.cancel();source.onended?.()}},disconnect(){}};
 utterance.onend=utterance.onerror=()=>{if(ended)return;ended=true;source.onended?.()};return source;
}
