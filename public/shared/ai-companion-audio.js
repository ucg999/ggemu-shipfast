export function createCompanionAudio(storage) {
 if(storage===undefined){try{storage=localStorage}catch{storage=null}}
 const key='ucg-ai-audio-mix-v1';let saved;try{saved=JSON.parse(storage?.getItem(key)||'null')}catch{}
 const clamp=(value,max,fallback)=>Number.isFinite(Number(value))?Math.max(0,Math.min(max,Number(value))):fallback;
 const settings={game:clamp(saved?.game??35,100,35),ai:clamp(saved?.ai??130,200,130)},voices=new Set();
 function applyGame(){const game=window.__arcadeGame,gain=game?.audio?.jsAudio?.gain;if(gain)gain.value=game.audio.masterEnable===false?0:(game.audio.baseVolume||.75)*settings.game/100}
 const api={
  get gameLevel(){return settings.game/100},get aiLevel(){return settings.ai/100},
  set(kind,value){if(!['game','ai'].includes(kind))return;settings[kind]=clamp(value,kind==='game'?100:200,settings[kind]);try{storage.setItem(key,JSON.stringify(settings))}catch{}applyGame();for(const gain of voices)gain.gain.value=settings.ai/100;for(const input of document.querySelectorAll('[data-ai-volume]')){input.value=String(settings[input.dataset.aiVolume]);input.nextElementSibling.textContent=input.value+'%'}},
  attachVoice(gain){voices.add(gain);gain.gain.value=settings.ai/100;return()=>voices.delete(gain)},applyGame,
  controls(parent){const box=document.createElement('div');box.className='ai-volume-controls';for(const [kind,title,max]of [['game','游戏音量',100],['ai','AI陪玩音量',200]]){const label=document.createElement('label'),text=document.createElement('span'),input=document.createElement('input'),output=document.createElement('output');text.textContent=title;input.type='range';input.min='0';input.max=String(max);input.step='5';input.dataset.aiVolume=kind;input.value=String(settings[kind]);input.setAttribute('aria-label',title);output.textContent=settings[kind]+'%';input.oninput=()=>api.set(kind,input.value);label.append(text,input,output);box.append(label)}parent.append(box)},
 };window.UcgAudioMix=api;return api;
}
