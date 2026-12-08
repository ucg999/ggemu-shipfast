(function(){'use strict';var held={},savedState=null;function status(text){var el=document.getElementById('status');el.textContent=text;el.style.display='block';window.setTimeout(function(){el.style.display='none';},1800);}function release(){held={};window.GENESIS_INPUT_STATE_1=0;document.querySelectorAll('.pressed').forEach(function(b){b.classList.remove('pressed');});}
function syncActions(){var state=window.GENESIS_INPUT_STATE_1||0;document.querySelectorAll('.md-actions [data-btn]').forEach(function(b){b.classList.toggle('pressed',!!(state&window['GENESIS_BTN_'+b.getAttribute('data-btn')]));});}
document.querySelectorAll('[data-btn]:not(.direction)').forEach(function(button){var key;button.addEventListener('pointerdown',function(e){e.preventDefault();button.setPointerCapture(e.pointerId);key=button.getAttribute('data-btn').split('+').reduce(function(mask,name){return mask|window['GENESIS_BTN_'+name];},0);held[e.pointerId]=key;window.GENESIS_INPUT_STATE_1|=key;button.classList.add('pressed');syncActions();});['pointerup','pointercancel','lostpointercapture'].forEach(function(name){button.addEventListener(name,function(e){delete held[e.pointerId];var mask=0;Object.keys(held).forEach(function(id){mask|=held[id];});window.GENESIS_INPUT_STATE_1=mask|(window.MD_DIRECTION_MASK||0);button.classList.remove('pressed');syncActions();});});});window.addEventListener('blur',release);document.addEventListener('visibilitychange',release);
function toggleSound(){if(window.GENESIS_AUDIO_CONTEXT)window.GENESIS_AUDIO_CONTEXT.resume();if(window.toggleSoundGenesis)window.toggleSoundGenesis();['sound','screen-sound'].forEach(function(id){var button=document.getElementById(id);if(!button)return;button.textContent=window.GENESIS_SOUND_ENABLED?'声音开':'声音关';button.setAttribute('aria-pressed',String(!!window.GENESIS_SOUND_ENABLED));});}
document.getElementById('screen-sound').onclick=toggleSound;
document.getElementById('orientation').onclick=function(){release();document.body.classList.toggle('manual-landscape');this.textContent=document.body.classList.contains('manual-landscape')?'竖屏':'横屏';};
document.getElementById('save').onclick=function(){if(!window.GENESIS_GAME_BOOTED)return status('游戏尚未启动');if(window.GENESIS_PICO_STATE_SAVE()){var ptr=window.GENESIS_PICO_GET_STATE_BUFFER(),size=window.GENESIS_PICO_GET_STATE_SIZE();savedState=window.GENESIS.HEAPU8.slice(ptr,ptr+size);status('已保存本次即时存档');}else status('存档失败');};
function boot(){try{var rom=new Uint8Array(window.GBA_ROM_LENGTH),offset=0;window.GBA_ROM_CHUNKS.forEach(function(chunk){var text=atob(chunk);for(var i=0;i<text.length;i++)rom[offset++]=text.charCodeAt(i);});window.GBA_ROM_CHUNKS=null;embedGenesis({container:'game',name:'Streets of Rage 2',rom:rom.buffer,soundEnabled:true,showMobileControls:false,player1:{up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight',start:'Enter',mode:'ShiftRight',a:'KeyA',b:'KeyS',c:'KeyD',x:'KeyQ',y:'KeyW',z:'KeyE'},cbStarted:function(){document.getElementById('status').textContent='怒之铁拳2·超级忍者神龟 · MD 测试版';}});}catch(e){document.getElementById('status').textContent='启动失败：'+e.message;}}
var welcome=document.createElement('div');
welcome.className='welcome-screen';
welcome.innerHTML='<h1>欢迎来到你的游戏时间</h1><p>怒之铁拳2 · 超级忍者神龟</p><button type="button">确定，开始游戏</button>';
document.getElementById('game').appendChild(welcome);
welcome.querySelector('button').addEventListener('click',function(){
  welcome.remove();
  if(window.picoRuntimeReady)boot();else window.onPicoReady=boot;
  resumeGameAudio();
},{once:true});
})();

function resumeGameAudio(){var context=window.GENESIS_AUDIO_CONTEXT;if(context&&context.state==='suspended')context.resume().catch(function(){});}
document.addEventListener('pointerdown',resumeGameAudio,true);
document.addEventListener('keydown',resumeGameAudio,true);

