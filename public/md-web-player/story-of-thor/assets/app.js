(function(){'use strict';var held={},savedState=null;function status(text){var el=document.getElementById('status');el.textContent=text;el.style.display='block';window.setTimeout(function(){el.style.display='none';},1800);}function release(){held={};window.GENESIS_INPUT_STATE_1=0;if(window.MD_INPUT)window.MD_INPUT.release();document.querySelectorAll('.pressed').forEach(function(b){b.classList.remove('pressed');});}
function syncActions(){var state=window.GENESIS_INPUT_STATE_1||0;document.querySelectorAll('.md-actions [data-btn]').forEach(function(b){b.classList.toggle('pressed',!!(state&window['GENESIS_BTN_'+b.getAttribute('data-btn')]));});}
function toggleSound(){if(window.GENESIS_AUDIO_CONTEXT)window.GENESIS_AUDIO_CONTEXT.resume();if(window.toggleSoundGenesis)window.toggleSoundGenesis();['sound','screen-sound'].forEach(function(id){var button=document.getElementById(id);if(!button)return;button.textContent=window.GENESIS_SOUND_ENABLED?'声音开':'声音关';button.setAttribute('aria-pressed',String(!!window.GENESIS_SOUND_ENABLED));});}
document.getElementById('screen-sound').onclick=toggleSound;
document.getElementById('orientation').onclick=function(){release();document.body.classList.toggle('manual-landscape');this.textContent=document.body.classList.contains('manual-landscape')?'竖屏':'横屏';};
document.getElementById('save').onclick=function(){if(!window.GENESIS_GAME_BOOTED)return status('游戏尚未启动');if(window.GENESIS_PICO_STATE_SAVE()){var ptr=window.GENESIS_PICO_GET_STATE_BUFFER(),size=window.GENESIS_PICO_GET_STATE_SIZE();savedState=window.GENESIS.HEAPU8.slice(ptr,ptr+size);status('已保存本次即时存档');}else status('存档失败');};
async function boot(){try{var rom=new Uint8Array(window.GBA_ROM_LENGTH),offset=0;var sliceStart = performance.now();
for (var index = 0; index < window.GBA_ROM_CHUNKS.length; index++) {
  var chunk = window.GBA_ROM_CHUNKS[index];
  if (typeof rom.setFromBase64 === 'function') offset += rom.subarray(offset).setFromBase64(chunk).written;
  else {
    var text = atob(chunk);
    for (var i = 0; i < text.length; i++) rom[offset++] = text.charCodeAt(i);
  }
  window.GBA_ROM_CHUNKS[index] = null;
  if (performance.now() - sliceStart >= 8) {
    await new Promise(resolve => setTimeout(resolve, 0));
    sliceStart = performance.now();
  }
}
if (offset !== rom.length) throw new Error('游戏数据不完整');
window.GBA_ROM_CHUNKS=null;embedGenesis({container:'game',name:'The Story of Thor',rom:rom.buffer,soundEnabled:true,showMobileControls:false,player1:{up:'UnmappedUp',down:'UnmappedDown',left:'UnmappedLeft',right:'UnmappedRight',start:'UnmappedStart',mode:'UnmappedMode',a:'UnmappedA',b:'UnmappedB',c:'UnmappedC',x:'UnmappedX',y:'UnmappedY',z:'UnmappedZ'},cbStarted:function(){document.getElementById('status').textContent='光之继承者 · MD';}});}catch(e){document.getElementById('status').textContent='启动失败：'+e.message;}}
if(window.picoRuntimeReady)boot();else window.onPicoReady=boot;
})();
