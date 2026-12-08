(function(){
 'use strict';
 var canvas=document.getElementById('video'),ctx=canvas.getContext('2d',{alpha:false}),panel=document.getElementById('loading-panel'),begin=document.getElementById('begin'),message=document.getElementById('result-message');
 var core=null,loaded=false,running=false,paused=false,busy=false,frame=0,last=0,clock=0,coinFrames=0,startFrames=0,pixels,held=new Map();
 var keys={ArrowLeft:1,ArrowRight:2,ArrowUp:4,ArrowDown:8,KeyZ:16,KeyX:32,KeyC:64,KeyV:128};
 function release(){held.clear();window.__arcadeGame.keypad.currentDown=4095;document.querySelectorAll('[data-bit]').forEach(b=>b.classList.remove('active'));}
 function pause(){paused=true;release();clock=0;window.kof97Audio?.reset();}
 function resume(){paused=false;last=0;clock=0;}
 function notice(text){document.getElementById('site-status').textContent=text;}
 function credits(){if(!core)return 0;var n=core._peekbyte(0xd00034);return (n>>4)*10+(n&15);}
 // MVS BIOS CREDIT CHECK uses backup RAM D00034 (BCD), not BIOS input buffers.
 function setCredits(n){if(!Number.isInteger(n)||n<0||n>99)throw Error('余币数无效');core._pokebyte(0x3a001d,0);core._pokebyte(0xd00034,((Math.floor(n/10)<<4)|(n%10)));core._pokebyte(0x3a000d,0);if(credits()!==n)throw Error('原机余币写入失败');}
 function hp(address){var n=core?core._peekword(address):0;return n>=32768?0:n;}
 // This TS program reads the MVS soft DIP at 10FD8E and copies it to 10DBA0.
 // Native levels are zero-based: 7 is Lv.8. Do not alter health or AI decision timers.
 function highestDifficulty(){var mode=core._peekbyte(0x10fdaf);if(mode!==1&&mode!==2)return;for(var address of [0x10fd8e,0x10dba0])if(core._peekbyte(address)!==7)core._pokebyte(address,7);}
 window.__arcadeGame={get loaded(){return loaded},get paused(){return paused||!running||document.hidden},pause,runStable:resume,keypad:{currentDown:4095},
  // During cold MVS setup USER_MODE can become 1 before the ROM finishes clearing
  // the credit bank. Do not sell a coin while that startup reset can erase it.
  get coinsReady(){return !!(loaded&&core&&frame>=1200&&core._peekbyte(0x10fdaf)>=1)},
  pulsePaidCoin(){if(!this.coinsReady||this.paused||coinFrames>0||credits()>=99)throw Error('暂时不能投币，请稍后重试');coinFrames=8;},
  audio:{get masterEnable(){return window.kof97Audio?.enabled!==false},baseVolume:.65,jsAudio:{get gain(){return window.kof97Audio?.gain}}},
  getJoinCredits:credits,setJoinCredits:setCredits,
  getLeaderboardSnapshot(){return {playing:!!(running&&!paused&&!document.hidden&&core&&core._peekbyte(0x10fdaf)===2&&core._peekbyte(0x10fdb6)===1&&hp(0x108238)>0)}},
  getCompanionVoiceScene(){var playing=this.getLeaderboardSnapshot().playing;return {playing,paused:this.paused,sound:this.audio.masterEnable,frame,stage:core?core._peekbyte(0x10a7ea):0,players:playing?[{slot:1,hp:hp(0x108238),x:core._peekword(0x108118)}]:[],opponent:playing?{hp:hp(0x108438),x:core._peekword(0x108318)}:null,enemies:playing?1:0}}
 };
 window.GGEMU_GAME_RUNNING=()=>running&&!paused&&!document.hidden;
 window.kof97FullPreview={get loaded(){return loaded},get frame(){return frame},get mask(){var b=0;held.forEach(n=>b|=n);return b},get running(){return running},get paused(){return paused},credits};
 async function load(){if(busy)return;busy=true;begin.hidden=true;begin.disabled=true;message.textContent='正在准备完整 Neo Geo 核心…';
  try{core=await createKof97Core();var list=window.KOF97_FULL_ROMS,done=0,next=0;
   async function worker(){while(next<list.length){var item=list[next++],response=await fetch('./assets/'+item.file);if(!response.ok)throw Error('资源下载失败：'+item.index);var buffer=await response.arrayBuffer();if(buffer.byteLength!==item.bytes)throw Error('资源长度错误：'+item.index);if(crypto.subtle){var hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),n=>n.toString(16).padStart(2,'0')).join('');if(hash!==item.sha256)throw Error('资源校验失败：'+item.index)}var ptr=core._malloc(item.bytes);if(!ptr)throw Error('设备可用内存不足');core.HEAPU8.set(new Uint8Array(buffer),ptr);core._setrom(item.index,ptr,item.bytes);message.textContent='完整资源 '+(++done)+' / '+list.length;}}
   var results=await Promise.allSettled([worker(),worker(),worker()]);var failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;
   if(core._initcore())throw Error('Neo Geo 核心初始化失败');canvas.width=304;canvas.height=224;pixels=ctx.createImageData(304,224);loaded=true;busy=false;panel.hidden=true;canvas.hidden=false;running=true;resume();requestAnimationFrame(tick);
  }catch(e){busy=false;loaded=false;core=null;begin.hidden=false;begin.disabled=false;begin.textContent='重新加载';message.textContent=(e.message||'加载失败')+'，请重试。';}
 }
 function tick(now){if(loaded){var delta=last?now-last:0;last=now;if(running&&!paused&&!document.hidden){clock+=Math.min(delta,50);var steps=0;while(clock>=1000/59.18&&steps<3){var mask=0;held.forEach(n=>mask|=n);mask=(mask&1)<<2|(mask&2)<<2|(mask&4)>>2|(mask&8)>>2|mask&240;var down=window.__arcadeGame.keypad.currentDown;if(window.raidenCoinInput)down=window.raidenCoinInput(down);var raw=(~down)&1023;mask|=((raw&16)?8:0)|((raw&32)?4:0)|((raw&64)?1:0)|((raw&128)?2:0)|((raw&1)?16:0)|((raw&2)?32:0)|((raw&256)?64:0)|((raw&512)?128:0);highestDifficulty();core._buttons(0,mask,startFrames>0||(raw&8)?1:0,coinFrames>0?1:0);core._buttons(1,0,0,0);if(core._stepcore()){pause();notice('游戏运行中断。请重新打开本页重试。');break;}coinFrames=Math.max(0,coinFrames-1);startFrames=Math.max(0,startFrames-1);frame++;window.kof97Audio?.push(core);clock-=1000/59.18;steps++;}if(steps){var ptr=core._framebuffer();pixels.data.set(core.HEAPU8.subarray(ptr,ptr+pixels.data.length));ctx.putImageData(pixels,0,0);}}else clock=0;}requestAnimationFrame(tick);}
 begin.onclick=()=>{if(!loaded){load();return;}panel.hidden=true;canvas.hidden=false;running=true;resume();};
 function coin(){if(!running||paused||document.hidden)return;window.requestRaidenCoin?.();}
 function start(){if(!running||paused||document.hidden)return;startFrames=8;}
 document.getElementById('coin').onclick=coin;document.getElementById('start').onclick=start;
 document.getElementById('pause').onclick=function(){if(!running)return;if(paused){resume();this.textContent='暂停'}else{pause();this.textContent='继续'}};
 document.querySelectorAll('[data-bit]').forEach(button=>{button.onpointerdown=e=>{e.preventDefault();if(paused||!running)return;button.setPointerCapture(e.pointerId);held.set(e.pointerId,Number(button.dataset.bit));button.classList.add('active')};for(var event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,e=>{held.delete(e.pointerId);button.classList.remove('active')})});
 window.addEventListener('keydown',e=>{if(e.isTrusted)return;if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||document.querySelector('dialog[open]'))return;if(keys[e.code]){e.preventDefault();if(!paused)held.set(e.code,keys[e.code])}if(!e.repeat&&e.code==='Digit5')coin();if(!e.repeat&&(e.code==='Digit1'||e.code==='Enter'))start()});window.addEventListener('keyup',e=>held.delete(e.code));window.addEventListener('blur',release);document.addEventListener('visibilitychange',()=>{release();clock=0;last=0;window.kof97Audio?.reset()});
 for(var name of ['touchmove','dblclick','contextmenu','gesturestart'])document.addEventListener(name,e=>{if(e.target.closest('dialog,.save-dialog-backdrop,.web-settings-overlay,.ai-runtime-finder'))return;e.preventDefault()},{passive:false});
 var dialog=document.getElementById('cheats-dialog'),wasPlaying=false;
 document.getElementById('companion-settings').onclick=()=>{wasPlaying=running&&!paused;pause();dialog.hidden=false};
 function close(){dialog.hidden=true;if(wasPlaying)resume();wasPlaying=false;}
 document.getElementById('close-settings').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 load();
})();


