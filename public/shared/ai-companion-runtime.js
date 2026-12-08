import {requestAutomaticSpeech as requestLocalSpeech,autoEnabled as localVoiceEnabled,AUTO_KEY as LOCAL_CONFIG_KEY} from './ai-companion-auto.js';
import {createSystemVoiceSource} from './ai-companion-system-voice.js';
import { createTalkDirector } from './ai-companion-talk-policy.js?v=3';
import { createCompanionAudio } from './ai-companion-audio.js?v=1';
const localMicEnabled=()=>false;
import { mountLocalSettings } from './ai-companion-local-settings.js';
// Identity stays in this browser; inference is exclusively player-owned loopback.
if(window.top===window && !window.UcgCompanionGate){
 const key='ucg-ai-companion-session-v1',profiles={xiaomei:'小美',sangbiao:'丧彪',agent1:'智能体1号'};
 const sameGamePage=target=>target.origin===location.origin&&target.pathname.replace(/\/index\.html$/,'/')===location.pathname.replace(/\/index\.html$/,'/');
 let session=null,validated=false,states=[],ctx,source,abort,serial=0,inflight=false,forceSpeaking=false,muted=false,nextVoice=0,speaker=0,previous=null,frameDialog=null,lastInput=0,activeSpeech=null;
 const avatarCache=new Map();
 const learning=window.DinoVoicePolicy?.createLearning();
 const talkDirector=createTalkDirector();
 const audioMix=createCompanionAudio();
 let talkTarget='',talkPhase='idle',quickTalk=null,quickInvite=null,talkNotice=0,finderResume=null;
 const funded=seat=>!!seat&&(seat.paid||seat.seen||seat.nativeActive);
 const preferredTalkId=()=>funded(states.find(s=>s.persona===talkTarget))?talkTarget:states.find(funded)?.persona||states[0]?.persona;
 let nextCreditNotice=0,pendingCreditNotice=null;
 let nextFriendlyVoice=0;
 const chat={cancel(){},bind(){},busy:false,recording:false};
 const gate=window.UcgCompanionGate={
  get active(){return validated},
  get usesGameCredits(){return validated&&!!session?.nativeCredits},
  nameFor(slot){return validated?profiles[states.find(s=>s.slot===slot)?.persona]||'':''},
  avatarFor(slot){const seat=validated&&states.find(s=>s.slot===slot);return seat?'/shared/ai-companion/avatars/'+seat.persona+'.webp':''},
  imageFor(slot){const url=this.avatarFor(slot);if(!url)return null;if(!avatarCache.has(url)){const img=new Image();img.src=url;avatarCache.set(url,img)}const img=avatarCache.get(url);return img.complete&&img.naturalWidth?img:null},
  allow(slot,active){const seat=validated&&states.find(s=>s.slot===slot);if(!seat||!(seat.permit||funded(seat))||!window.raidenCoinTicket)return false;const game=window.__arcadeGame,ownedGame=game?.getLeaderboardSnapshot?.().playing;if(!ownedGame&&!seat.seen)return false;seat.nativeActive=!!active;if(active){game.confirmCompanionCredit?.(slot);seat.paid=true;seat.seen=true;seat.permit=false;seat.queued=false;seat.waiting=false;rememberVisit(seat);return true;}if(seat.seen&&!seat.permit)seat.waiting=true;return seat.permit;},
  hasSlot(slot){return validated&&states.some(s=>s.slot===slot)},
  statusFor(slot){const s=validated&&states.find(s=>s.slot===slot);return s?{persona:s.persona,permit:s.permit,seen:s.seen,queued:s.queued,nativeActive:s.nativeActive}:null},
  audioStatus(){return {invited:validated,muted,volume:audioMix.aiLevel,context:ctx?.state||'not-started',generating:inflight,playing:!!source,topic:activeSpeech?.topic||null}},
  queued(slot){const s=states.find(s=>s.slot===slot);if(s)s.queued=false;},
  wantsCoin(slot){return validated&&!!states.find(s=>s.slot===slot)?.queued},
 };
 function stop(){serial++;abort?.abort();abort=null;inflight=false;forceSpeaking=false;activeSpeech=null;try{source?.stop()}catch{}source=null;}
 function unlock(){try{ctx??=new AudioContext();if(ctx.state==='suspended')void ctx.resume()}catch{}}
 function memory(persona){try{return JSON.parse(localStorage.getItem('ucg-ai-friend-v1:'+session.owner+':'+persona)||'null')||{visits:0,games:[],history:[],dangerHits:0,separations:0}}catch{return {visits:0,games:[],history:[],dangerHits:0,separations:0}}}
 function save(persona,value){try{localStorage.setItem('ucg-ai-friend-v1:'+session.owner+':'+persona,JSON.stringify(value))}catch{}}
 function rememberVisit(seat){if(seat.visited)return;seat.visited=true;const mem=memory(seat.persona);mem.visits=Math.min(999999,(Number(mem.visits)||0)+1);mem.games=[...new Set([...(mem.games||[]),session.game.id])].slice(-64);mem.titles=[...new Set([...(mem.titles||[]),session.game.title])].slice(-16);save(seat.persona,mem)}
 function observe(){
  let w=window;try{const inner=document.querySelector('iframe')?.contentWindow;if(inner?.GGEMU_GAME_RUNNING||inner?.__arcadeGame)w=inner}catch{}
  const game=w.__arcadeGame,scene=game?.getCompanionVoiceScene?.();
  if(scene)return {...scene,game};
  const native=game?.getLeaderboardSnapshot?.();
  const recentInput=Date.now()-lastInput<120000&&!!w.document.querySelector('canvas')&&!w.document.querySelector('dialog[open]');
  const active=game?.loaded?!game.paused&&(native?.playing??recentInput):typeof w.GGEMU_GAME_RUNNING==='function'?!!w.GGEMU_GAME_RUNNING():w.GENESIS_GAME_BOOTED?!w.GENESIS_GAME_PAUSED:recentInput;
  return {game,playing:active,paused:!!game?.paused,sound:game?.audio?.masterEnable!==false,players:[],enemies:null,stage:null};
 }
 async function speak(seat,event,scene,force=false,message='',topic='company'){
  if(!['preview','insufficient'].includes(event)&&!funded(seat))return;
  if(muted&&event!=='preview')return;
  if(!localVoiceEnabled()){if(force)setStatus('请先开启自动语音。');return;}
  if(!validated||document.hidden||(!force&&(muted||source||inflight||!ctx||ctx.state!=='running')))return;
  if(force&&event!=='conversation')chat.cancel();
  if(force){unlock();stop()}else stop();forceSpeaking=force;activeSpeech={topic,event};const token=serial,startSession=session,startStage=scene?.stage,mem=memory(seat.persona),requestedAt=performance.now();inflight=true;const controller=new AbortController();abort=controller;const timer=setTimeout(()=>controller.abort(),event==='conversation'?60000:50000);
  try{
   const p=scene?.players?.[0],mate=scene?.players?.find(p=>p.slot===seat.slot);
   const data=await requestLocalSpeech({persona:seat.persona,event:event==='greeting'?'preview':event,variant:Math.floor(Math.random()*3),topic,message:message||undefined,game:{id:session.game.id,title:session.game.title,voiceOnly:session.game.team===false},scene:{known:!!scene?.playing&&!!scene?.players?.length,enemies:scene?.enemies??0,hp:p?.hp||0,opponentHp:scene?.opponent?.hp,round:scene?.round,stage:scene?.stage||0,distance:Math.abs((mate?.x||0)-(p?.x||0))},memory:{sessions:mem.visits,history:mem.history.slice(-6),games:mem.titles?.slice(-3)||[],tips:Array.isArray(mem.tips)?mem.tips.slice(-3):[],dialogue:Array.isArray(mem.dialogue)?mem.dialogue.slice(-4):[],dangerHits:mem.dangerHits,separations:mem.separations}},abort.signal);
   if(data?.skip===true&&data.persona===seat.persona)return;if(data.persona!==seat.persona||!data.systemSpeech&&(typeof data.audio!=='string'||data.audio.length>2800000))throw Error('语音数据异常');
   const buffer=data.systemSpeech?null:await ctx.decodeAudioData(Uint8Array.from(atob(data.audio),c=>c.charCodeAt(0)).buffer);const currentScene=observe(),spectatorChat=session?.game.team===false&&topic!=='react';if(token!==serial||session!==startSession||document.hidden||(!force&&(!spectatorChat&&(!currentScene.playing||currentScene.stage!==startStage))))return;
   if(!force&&topic==='react'&&performance.now()-requestedAt>10000)return;
   const current=observe();if(!force&&topic==='react'&&((event==='low'&&!(current.players?.[0]?.hp<15))||(event==='crowd'&&!(current.enemies>=4))))return;
   let s;
   if(data.systemSpeech){s=createSystemVoiceSource(data.text,seat.persona,Math.min(1,audioMix.aiLevel));source=s;s.onended=()=>{if(source===s){source=null;forceSpeaking=false;activeSpeech=null;nextVoice=Math.max(nextVoice,Date.now()+5000)}}}
   else{const volume=ctx.createGain(),compressor=ctx.createDynamicsCompressor(),detach=audioMix.attachVoice(volume);s=ctx.createBufferSource();compressor.threshold.value=-6;compressor.knee.value=6;compressor.ratio.value=12;s.buffer=buffer;s.connect(volume);volume.connect(compressor);compressor.connect(ctx.destination);source=s;s.onended=()=>{detach();s.disconnect();volume.disconnect();compressor.disconnect();if(source===s){source=null;forceSpeaking=false;activeSpeech=null;nextVoice=Math.max(nextVoice,Date.now()+(session?.game.id==='sf2cemtbd'?2500:5000))}}}
   if(data.fallback)setStatus('即兴解说暂不可用，正在使用预设语音。');s.start();if(data){mem.history=[...mem.history.slice(-7),String(data.text).slice(0,80)];if(typeof data.tipId==='string')mem.tips=[...(Array.isArray(mem.tips)?mem.tips.slice(-2):[]),data.tipId.slice(0,40)];if(event==='conversation')mem.dialogue=[...(Array.isArray(mem.dialogue)?mem.dialogue.slice(-3):[]),{user:message.slice(0,160),assistant:String(data.text).slice(0,100)}];save(seat.persona,mem)}
  }catch(error){if(token===serial){forceSpeaking=false;setStatus(error.message||'本地语音暂未连接，请检查自己的软件。');if(event==='conversation')throw error;}}
  finally{clearTimeout(timer);if(token===serial){inflight=false;abort=null}}
 }
 function setStatus(text){const node=document.querySelector('[data-ai-status]');if(node)node.textContent=text;}
 function updateTalkButtons(){for(const b of document.querySelectorAll('[data-ai-talk]')){const id=b.dataset.aiTalk||preferredTalkId(),name=profiles[id]||'陪玩',active=id===talkTarget&&talkPhase!=='idle';b.disabled=!localMicEnabled()||!funded(states.find(s=>s.persona===id));b.textContent=active?{requesting:'正在打开麦克风…',recording:'正在听，松开发送',recognizing:'正在听懂…',replying:name+'正在回应…'}[talkPhase]:'按住和'+name+'说话';b.setAttribute('aria-label','按住与'+name+'语音对话');b.setAttribute('aria-pressed',String(active&&talkPhase==='recording'))}if(talkPhase!=='idle')setStatus({requesting:'允许麦克风后，按住说话。',recording:'松手发送，最长15秒。',recognizing:'正在听懂你说的话…',replying:'陪玩正在回应你…'}[talkPhase])}
 function placeQuickInvite(){if(!quickInvite)return;const desktop=matchMedia('(min-width:1000px) and (hover:hover) and (pointer:fine)').matches,target=document.querySelector(desktop?'.ai-left-actions':'.function-bar');if(target&&quickInvite.parentNode!==target){target.append(quickInvite);window.dispatchEvent(new Event('ucg-companion-actions-changed'))}}
 function ensureQuickInvite(){if(!quickInvite){quickInvite=document.createElement('button');quickInvite.type='button';quickInvite.className='ai-quick-invite';quickInvite.textContent='我要找个陪玩';quickInvite.onclick=finder}if(quickInvite.disabled!==validated)quickInvite.disabled=validated;const title=validated?'本局已邀请，外面有余币时自动进场':'';if(quickInvite.title!==title)quickInvite.title=title;placeQuickInvite()}
 function placeQuickTalk(){if(!quickTalk)return;const desktop=matchMedia('(min-width:1000px) and (hover:hover) and (pointer:fine)').matches,target=document.querySelector(desktop?'.ai-left-actions':'.function-bar');if(target&&quickTalk.parentNode!==target){target.append(quickTalk);window.dispatchEvent(new Event('ucg-companion-actions-changed'))}}
 function ensureQuickTalk(){}
 function render(){
  ensureQuickInvite();
  const box=document.querySelector('[data-ai-roster]');if(!box||chat.recording)return;const signature=JSON.stringify([validated,states.map(s=>[s.slot,s.persona,s.permit,s.nativeActive,s.busy])]);if(box.dataset.signature===signature)return;box.dataset.signature=signature;box.replaceChildren();const invite=document.querySelector('[data-ai-invite]');if(invite)invite.hidden=validated;
  if(!validated){const p=document.createElement('p');p.textContent='选一位陪玩，一起玩这局。';box.append(p);return;}
  for(const seat of states){const row=document.createElement('div');row.className='ai-runtime-seat';const avatar=document.createElement('img');avatar.src='/shared/ai-companion/avatars/'+seat.persona+'.webp';avatar.alt=profiles[seat.persona]+'头像';avatar.width=avatar.height=32;row.append(avatar);const label=document.createElement('span');label.textContent=(seat.slot?seat.slot+'P · ':'')+profiles[seat.persona];row.append(label);
   const sample=document.createElement('button');sample.type='button';sample.textContent='听声音';sample.onclick=()=>{unlock();void speak(seat,'preview',observe(),true)};row.append(sample);

   const status=document.createElement('small');status.textContent=seat.slot===0&&funded(seat)?'语音陪伴中':seat.permit?'正在进场':seat.nativeActive?'陪玩中':'有余币时自动加入';row.append(status);box.append(row);}updateTalkButtons();ensureQuickTalk();
 }
 function warnNoCredits(seat,reason='game'){const now=Date.now();if(!seat||now<nextCreditNotice||muted)return;if(chat.busy||forceSpeaking){pendingCreditNotice={seat,reason};return;}pendingCreditNotice=null;nextCreditNotice=now+45000;setStatus(reason==='browser-balance'?'浏览币不足，暂时不能再投币。':'游戏里没有余币啦，请在外面投币。');reason!=='browser-balance'&&void speak(seat,'insufficient',observe(),true)}
 function autoEnter(scene){
  const game=scene.game;if(!game?.loaded)return;
  for(const seat of states.filter(s=>s.slot>0&&s.permit)){if(game.checkCompanionCredit?.(seat.slot)==='refunded'){seat.permit=false;seat.queued=false;seat.retryAt=Date.now()+2000;}}
  if((game.getMidJoinCredits?.()??game.getJoinCredits?.()??0)<1){const waiting=states.find(s=>!s.permit&&!s.nativeActive);if(waiting)warnNoCredits(waiting);}
  if(!scene.playing)return;
  let sharedPending=states.some(s=>s.slot>0&&s.permit&&!s.seen&&game.getCompanionCreditMode?.()!=='transfer');
  for(const seat of states){if(seat.permit||seat.nativeActive||Date.now()<(seat.retryAt||0))continue;
   const credits=game.getMidJoinCredits?.()??game.getJoinCredits?.()??0;
   if(credits<1){warnNoCredits(seat);break;}
   if(seat.slot===0){if(!game.setJoinCredits)continue;game.setJoinCredits(Math.max(0,game.getJoinCredits()-1));}
   else if(game.getCompanionCreditMode?.()==='transfer'){if(!game.reserveCompanionCredit(seat.slot))continue;}
   else{if(sharedPending)break;sharedPending=true;}
   seat.permit=true;seat.seen=false;seat.queued=false;seat.paid=seat.paid||seat.slot===0;if(seat.paid)rememberVisit(seat);setStatus('正在使用游戏内余币，让陪玩进场。');
  }
 }
 function friendlySpeech(scene){
  const game=scene.game;game?.setCompanionHitObservation?.(states.some(s=>s.slot>0&&s.nativeActive&&funded(s)));
  const events=game?.drainCompanionHits?.()||[],now=performance.now();if(now<nextFriendlyVoice||source||inflight||chat.busy||muted)return;
  for(const event of events){if(now-event.at>4000||event.stage!==scene.stage)continue;const slot=event.from===1?event.to:event.from,seat=states.find(s=>s.slot===slot&&funded(s)&&s.nativeActive);if(!seat)continue;nextFriendlyVoice=now+18000;void speak(seat,event.from===1?'friendly-received':'friendly-given',scene,true);break;}
 }
 function end(){if(!session)return;observe().game?.setCompanionHitObservation?.(false);chat.cancel();stop();quickTalk?.remove();quickTalk=null;sessionStorage.removeItem(key);session=null;validated=false;states=[];render();document.querySelector('[data-ai-floating]')?.remove();}
 async function activate(){
  let value;try{value=JSON.parse(sessionStorage.getItem(key)||'null')}catch{return}
  if(!value||value.entered||!value.ticket||!value.game||value.source!=='player-local-v1')return;
  const target=new URL(value.game.href,location.origin);if(!sameGamePage(target))return;
  if(target.pathname==='/gba'&&target.searchParams.get('cartridge')!==new URLSearchParams(location.search).get('cartridge'))return;
  session=value;stop();validated=false;
  try{const slots={dino:3,dinodw:3,ffight:2,captcomm:4,wof:3,knights:3,raiden:2,fireshrk:2,karatblz:4,sf2cemtbd:1,kof97ts:1};const count=slots[value.game.id];if(!count||!Array.isArray(value.seats)||!value.seats.length||value.seats.length>3)throw Error('陪玩游戏不匹配');const used=new Set(),names=new Set();for(const s of value.seats){if(!profiles[s.persona]||!Number.isInteger(s.slot)||(count===1?s.slot!==0:s.slot<2||s.slot>count)||used.has(s.slot)||names.has(s.persona))throw Error('陪玩人物或P位无效');used.add(s.slot);names.add(s.persona)}session.nativeCredits=true;states=value.seats.map(s=>({...s,permit:false,paid:false,seen:false,nativeActive:false,queued:false,visited:false}));validated=true;session.entered=true;sessionStorage.setItem(key,JSON.stringify(session));render();ensurePanel();}
  catch(e){setStatus(e.message);sessionStorage.removeItem(key);session=null;validated=false;render()}
 }
 function finder(){
  if(frameDialog)return;if(validated){setStatus('请先结束本局陪玩，再重新邀请。');return;}
  const game=observe().game;finderResume=game?.loaded&&!game.paused?game:null;if(finderResume){game.keypad.currentDown|=4095;game.pause()}
  const id=document.documentElement.dataset.arcadeGame||new URLSearchParams(location.search).get('cartridge')||'dino';
  const dialog=document.createElement('dialog'),frame=document.createElement('iframe');frameDialog=dialog;dialog.className='ai-runtime-finder';dialog.setAttribute('aria-label','选择AI陪玩');frame.title='我要找个陪玩';frame.src='/zh-CN/multiplayer?companion=1&ingame=1&game='+encodeURIComponent(id);dialog.append(frame);document.body.append(dialog);dialog.showModal();dialog.oncancel=e=>{e.preventDefault();closeFinder()};
 }
 function resumeFinderGame(){if(finderResume&&!frameDialog&&!document.hidden){const game=finderResume;finderResume=null;game.runStable()}}
 function closeFinder(){frameDialog?.close();frameDialog?.remove();frameDialog=null;resumeFinderGame();}
 function ensurePanel(){
  if(document.querySelector('[data-ai-panel]'))return;
  const target=document.querySelector('#cheats-dialog .save-dialog'),panel=document.createElement('section');panel.dataset.aiPanel='';panel.className='ai-runtime-panel';
  panel.innerHTML='<div data-ai-roster></div><button type="button" data-ai-invite>我要找个陪玩</button><button type="button" data-ai-mute>语音开</button><p data-ai-status role="status"></p>';
  audioMix.controls(panel);
  mountLocalSettings(panel);

  panel.querySelector('[data-ai-invite]').onclick=finder;panel.querySelector('[data-ai-mute]').onclick=e=>{muted=!muted;if(muted){chat.cancel();stop()}else unlock();e.target.textContent=muted?'语音关':'语音开'};
  if(target)target.insertBefore(panel,target.children[1]||null);else if(validated){const floating=document.createElement('details');floating.dataset.aiFloating='';floating.className='ai-runtime-floating';const summary=document.createElement('summary');summary.textContent='陪玩 · '+states.map(s=>profiles[s.persona]).join(' / ');floating.append(summary,panel);document.body.append(floating)}
  render();
 }
 const hooked=new WeakSet();function hookInputs(doc){if(hooked.has(doc))return;hooked.add(doc);for(const type of ['pointerdown','keydown'])doc.addEventListener(type,e=>{if(e.isTrusted&&validated){lastInput=Date.now();unlock()}},{capture:true,passive:true})}hookInputs(document);
 window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==frameDialog?.querySelector('iframe')?.contentWindow)return;if(e.data?.type==='ucg-companion-hired'){closeFinder();void activate()}if(e.data?.type==='ucg-companion-finder-close')closeFinder()});
 window.addEventListener('ucg-member-logout',end);window.addEventListener('ucg-member-access-changed',e=>{if(session&&(e.detail?.id||'guest-local')!==session.owner)end()});window.addEventListener('ucg999-member-session-change',e=>{if(session&&(e.detail?.id||'guest-local')!==session.owner)end()});
 function localChanged(){chat.cancel();stop();for(const seat of states)seat.greeted=false;nextVoice=Date.now()+5000;setStatus(localVoiceEnabled()?'自动陪玩语音已开启。':'智能语音已关闭，陪玩人物保留。');updateTalkButtons()}
 window.addEventListener('ucg-companion-local-change',localChanged);window.addEventListener('storage',e=>{if(e.key===LOCAL_CONFIG_KEY)localChanged()});
 window.addEventListener('ucg-ai-companion-insufficient',e=>{if(validated)warnNoCredits(states.find(s=>!s.nativeActive)||states[0],e.detail?.reason)});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){chat.cancel();stop()}else resumeFinderGame()});window.addEventListener('blur',()=>chat.cancel());window.addEventListener('resize',()=>{placeQuickTalk();placeQuickInvite()});window.addEventListener('ucg-companion-actions-changed',placeQuickInvite);window.addEventListener('pagehide',()=>{if(validated)end()});window.addEventListener('popstate',()=>{if(validated)end()});
 const css=document.createElement('link');css.rel='stylesheet';css.href='/shared/ai-companion-runtime.css?v=5';css.onload=()=>window.paintWholeConsole?.(true);document.head.append(css);
 setTimeout(()=>{placeQuickInvite();placeQuickTalk()},0);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{ensurePanel();void activate()},{once:true});else{ensurePanel();void activate()}
 setInterval(()=>{
  if(!validated)return;
  render();
  const expected=new URL(session.game.href,location.origin);if(!sameGamePage(expected)||(expected.pathname==='/gba'&&expected.search!==location.search)){end();return;}
  try{document.querySelectorAll('iframe').forEach(f=>{if(f.contentDocument)hookInputs(f.contentDocument)})}catch{}
  const scene=observe();audioMix.applyGame();if(document.hidden||scene.paused){if(!forceSpeaking)stop();previous=scene;return;}
  const game=scene.game;
  autoEnter(scene);
  if(states.some(funded)&&!ctx&&!muted){unlock();if(ctx?.state==='suspended')setStatus('点一下游戏画面，即可打开陪玩声音。')}
  if(pendingCreditNotice&&!chat.busy&&!forceSpeaking){const notice=pendingCreditNotice;pendingCreditNotice=null;let needed=notice.reason==='browser-balance';if(needed){try{needed=Number(localStorage.getItem('game-adventure-coin-balance')||0)<1}catch{}}else needed=states.some(s=>!s.permit&&!s.nativeActive);if(needed)warnNoCredits(notice.seat,notice.reason);}
  friendlySpeech(scene);
  const experience=learning?.next(scene,performance.now(),window.raidenCoinTicket||session.ticket,scene.playing&&!scene.paused&&states.some(funded));
  for(const seat of states.filter(funded)){const mem=memory(seat.persona);if(experience){mem.dangerHits=Math.min(999999,(Number(mem.dangerHits)||0)+(experience.hit?1:0));mem.separations=Math.min(999999,(Number(mem.separations)||0)+(experience.separation?1:0));save(seat.persona,mem)}game?.applyCompanionLearning?.(Math.min(3,Math.floor(((mem.dangerHits||0)+(mem.separations||0))/3)),seat.slot)}
  if(game?.loaded){for(const seat of states.filter(s=>s.slot&&(funded(s)||s.permit))){if(game.setCompanionMode){if(game.getCompanionMode?.(seat.slot)!=='immediate')game.setCompanionMode('immediate',seat.slot)}else if(typeof game.companion?.mode==='function'){if(game.companion.players?.[seat.slot-2]?.mode!=='immediate')game.companion.mode(seat.slot,'immediate')}else if(game.companion?.setAllowed&&!game.companion.allowed)game.companion.setAllowed(true)}}
  if(game?.loaded&&game.queueAiCompanionCoin){for(const seat of states.filter(s=>s.queued)){if(game.queueAiCompanionCoin(seat.slot))seat.queued=false}}
  render();const spectator= session.game.team===false;
  if(!source&&!inflight&&!chat.busy&&!muted&&ctx?.state==='running'){const newcomer=states.find(s=>funded(s)&&!s.greeted);if(newcomer){newcomer.greeted=true;void speak(newcomer,'greeting',scene,true)}}
  if(!scene.playing&&!(spectator&&game?.loaded&&states.some(funded)))return;
  const before=previous;if(scene.players?.length&&before?.stage!=null&&scene.stage!==before.stage&&(!spectator||activeSpeech?.topic==='react'))stop();
  if(before&&scene.frame<before.frame){stop();previous=scene;return;}previous=scene;
  const eligible=states.filter(funded),now=Date.now();if(eligible.length&&now>=nextVoice&&!chat.busy&&!source&&!inflight&&!muted&&ctx?.state==='running'){const seat=eligible[speaker++%eligible.length],plan=talkDirector.next(scene,before,now,memory(seat.persona).visits,session.game.team!==false,session.game.id==='sf2cemtbd'?'spectator':'standard');nextVoice=now+plan.delay;void speak(seat,plan.event,scene,false,'',plan.topic)}
 },1000);
}
