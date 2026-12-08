(function(){'use strict';window.EJS_player='#game';window.EJS_core='mame2003_plus';window.EJS_gameName='wlcc';window.EJS_gameID=2026102104;window.EJS_pathtodata='https://cdn.emulatorjs.org/stable/data/';window.EJS_language='zh-CN';window.EJS_disableAutoLang=true;window.EJS_startOnLoaded=true;window.EJS_volume=.8;window.EJS_fixedSaveInterval=30000;window.EJS_Buttons={playPause:true,restart:true,mute:true,settings:true,fullscreen:true,saveState:true,loadState:true,screenRecord:true,gamepad:true,cheat:false,volume:true,saveSavFiles:true,loadSavFiles:true,quickSave:true,quickLoad:true,screenshot:false,cacheManager:false,exitEmulation:false};window.EJS_ready=function(){var tip=document.getElementById('loading-tip');if(tip)tip.remove();};
  fetch('./verified/wlcc.zip')
    .then(response => {
      if (!response.ok) throw new Error('ROM download failed');
      return response.blob();
    })
    .then(rom => {
      const url = URL.createObjectURL(rom);
      window.addEventListener('pagehide', event => {
        if (!event.persisted) URL.revokeObjectURL(url);
      });
      window.EJS_gameUrl = url + '#wlcc.zip';
      window.EJS_gameName = 'wlcc.zip';
      const loader = document.createElement('script');
      loader.src = window.EJS_pathtodata + 'loader.js';
      loader.onerror = showLoadError;
      document.head.appendChild(loader);
    })
    .catch(showLoadError);

  function showLoadError() {
    const tip = document.getElementById('loading-tip');
    if (tip) tip.textContent = '游戏资源加载失败，请刷新重试。';
  }
})();
