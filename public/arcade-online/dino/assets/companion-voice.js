(function(){
 'use strict';
 const endpoint=/^(localhost|127\.0\.0\.1)$/.test(location.hostname)?'http://127.0.0.1:8897/speak':null,settingsKey='dino-female-voice-v1';
 if(!endpoint)return; // Dynamic service is a local preview until a hosted endpoint is configured.
 let enabled=true,context,gain,source,serial=0,preview=false,round=null,owner='',memory;
 let request=null,busy=false,retryAt=0;
 const policy=DinoVoicePolicy.create(),learning=DinoVoicePolicy.createLearning();
 try{enabled=localStorage.getItem(settingsKey)!=='off';}catch{}
 const controls=document.createElement('div');controls.className='dino-voice-controls';
 const toggle=document.createElement('button'),listen=document.createElement('button');toggle.type=listen.type='button';listen.textContent='试听女声';controls.append(toggle,listen);
 const menu=document.querySelector('#utility-menu .utility-options');menu.insertBefore(controls,menu.querySelector('[data-action="close-menu"]'));
 function sync(){toggle.textContent=enabled?'AI女声开':'AI女声关';toggle.setAttribute('aria-pressed',String(enabled));}
 function loadMemory(){const id=window.UcgMemberAccess?.member?.id||'device';if(owner===id)return;stop();owner=id;memory=null;try{memory=JSON.parse(localStorage.getItem('dino-voice-memory-v1:'+owner)||'null');}catch{}if(!memory||memory.version!==1)memory={version:1,sessions:0,lowWarnings:0,recent:[]};if(!Array.isArray(memory.history))memory.history=[];}
 function saveMemory(){try{localStorage.setItem('dino-voice-memory-v1:'+owner,JSON.stringify(memory));}catch{}}
 function stop(){serial++;request?.abort();request=null;busy=false;if(source){try{source.stop();source.disconnect();}catch{}source=null;}preview=false;}
 function unlock(){if(!enabled)return;try{if(!context){const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;context=new Audio();gain=context.createGain();gain.gain.value=.72;gain.connect(context.destination);}if(context.state==='suspended')return context.resume().catch(()=>{});}catch{listen.textContent='重新试听';}}
 async function speak(event,scene,demo=false){
  if(!enabled||(!demo&&(source||busy||performance.now()<retryAt)))return;stop();preview=demo;busy=true;const token=serial,startedRound=round,startedStage=scene?.stage,startedFrame=scene?.frame;
  const abort=new AbortController();request=abort;const timeout=setTimeout(()=>abort.abort(),30000);
  try{await unlock();if(token!==serial||!enabled||document.hidden)return;if(!context||context.state!=='running'||!endpoint)throw Error('语音服务未连接');
   const player=scene?.players?.[0],mate=scene?.players?.find(p=>p.slot===event.slot);
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal:abort.signal,cache:'no-store',body:JSON.stringify({event:event.type,scene:{enemies:scene?.enemies||0,hp:player?.hp||0,stage:scene?.stage||0,distance:Math.abs((mate?.x||0)-(player?.x||0))},memory:{sessions:memory.sessions,dangerHits:memory.dangerHits,separations:memory.separations,history:memory.history.slice(-6)}})});
   if(!response.ok)throw Error('语音生成暂不可用');const result=await response.json();
   if(typeof result.audio!=='string'||result.audio.length>1500000||typeof result.text!=='string'||result.text.length>80)throw Error('语音数据异常');
   const bytes=Uint8Array.from(atob(result.audio),c=>c.charCodeAt(0));const buffer=await context.decodeAudioData(bytes.buffer);if(token!==serial||!enabled||document.hidden)return;
   const game=window.__arcadeGame,current=game?.getCompanionVoiceScene?.();if(!demo&&(startedRound!==round||game?.paused||!game?.audio?.masterEnable||!current?.playing||current.stage!==startedStage||current.frame<startedFrame||!current.players.some(p=>p.slot===event.slot&&p.alive))){stop();return;}
   const playing=context.createBufferSource();playing.buffer=buffer;playing.connect(gain);source=playing;playing.onended=()=>{playing.disconnect();if(source===playing){source=null;preview=false;}};playing.start();memory.history=[...memory.history.slice(-7),result.text];saveMemory();listen.textContent='试听女声';
  }catch{if(token!==serial)return;preview=false;retryAt=performance.now()+30000;listen.textContent='语音未连接 · 重试';}
  finally{clearTimeout(timeout);if(token===serial){busy=false;request=null;}}
 }
 toggle.onclick=()=>{enabled=!enabled;try{localStorage.setItem(settingsKey,enabled?'on':'off');}catch{}if(!enabled)stop();else unlock();sync();};
 listen.onclick=()=>{enabled=true;sync();try{localStorage.setItem(settingsKey,'on');}catch{}unlock();loadMemory();speak({type:'preview',slot:2},window.__arcadeGame?.getCompanionVoiceScene?.(),true);};
 document.addEventListener('pointerdown',event=>{if(event.isTrusted)unlock();},{capture:true});
 document.addEventListener('keydown',event=>{if(event.isTrusted)unlock();},{capture:true});
 document.addEventListener('click',event=>{if(event.target.closest('[data-action="sound"]')&&event.target.closest('[data-action="sound"]').getAttribute('aria-pressed')==='false')stop();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();context?.suspend().catch(()=>{});}});
 window.addEventListener('pagehide',()=>{stop();saveMemory();});
 loadMemory();sync();
 setInterval(()=>{
  if(window.UcgCompanionGate){controls.remove();stop();return;}
  const game=window.__arcadeGame,scene=game?.getCompanionVoiceScene?.(),ticket=window.raidenCoinTicket,now=performance.now();
  loadMemory();const active=!!scene?.playing&&!scene.paused&&!document.hidden;
  if(active&&ticket&&ticket!==round){round=ticket;memory.sessions=Math.min(999999,(Number(memory.sessions)||0)+1);saveMemory();}
  const experience=learning.next(scene,now,ticket,active);
  if(experience){memory.dangerHits=Math.min(999999,(Number(memory.dangerHits)||0)+(experience.hit?1:0));memory.separations=Math.min(999999,(Number(memory.separations)||0)+(experience.separation?1:0));saveMemory();}
  const supportLevel=Math.min(3,Math.floor(((Number(memory.dangerHits)||0)+(Number(memory.separations)||0))/3));
  game?.applyCompanionLearning?.(supportLevel);
  const allowed=enabled&&!document.hidden&&!!context&&context.state==='running';
  if(!allowed||!scene||scene.paused||!scene.sound){if(!preview)stop();policy.next(scene,now,ticket,false);return;}
  if((!scene.playing||!scene.players.some(player=>player.slot>1&&player.alive))&&!preview)stop();
  const event=policy.next(scene,now,ticket,allowed);if(!event)return;
  if(event.type==='low')memory.lowWarnings=Math.min(999999,(Number(memory.lowWarnings)||0)+1);
  speak(event,scene);
 },500);
})();
