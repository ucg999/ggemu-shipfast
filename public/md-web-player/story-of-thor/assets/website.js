(function () {
  'use strict';
  var menu=document.getElementById('menu'),original=menu.onclick,lastBackup=-1;
  function addButton(parent,label,run){var b=document.createElement('button');b.type='button';b.className='md-menu-item';b.textContent=label;b.onclick=run;parent.appendChild(b);return b;}
  function backup() {
    var native=window.MD_NATIVE_STATS?.read();
    if(!window.UcgMemberAccess.member||!native?.active||native.ticks===lastBackup)return Promise.resolve();
    var snapshot=window.MD_GAME.capture(),ticks=native.ticks;
    return window.gbaSaveStore.saveLeaveBackup(snapshot).then(function(){lastBackup=ticks;});
  }
  function exit() {
    var panel=window.MD_UI.panel('退出游戏'),message=document.createElement('p');message.textContent='退出前请先保存游戏进度。登录账号后可保存存档和离开备份。';panel.appendChild(message);
    addButton(panel,'去存档',function(){window.MD_UI.close();document.getElementById('save').click();});
    addButton(panel,'退出并返回游戏库',function(){backup().then(function(){location.href='/gba';}).catch(function(){message.textContent='离开备份失败，请先手动保存或导出存档卡。';});});
  }
  menu.onclick=function(){original();var panel=document.querySelector('.md-utility-panel>div');addButton(panel,'操作设置',window.MD_WEB_CONTROLS.open);addButton(panel,'退出游戏',exit);};
  window.addEventListener('pagehide',function(){void backup().catch(function(){});});
  document.addEventListener('visibilitychange',function(){if(document.hidden)void backup().catch(function(){});});
  window.GGEMU_GAME_RUNNING=function(){return !!(window.GENESIS_GAME_BOOTED&&!window.GENESIS_GAME_PAUSED);};
  window.GGEMU_WANTED_GAME_RUNNING=function(){return window.GGEMU_GAME_RUNNING()&&!!window.MD_NATIVE_STATS?.read()?.active;};
  window.MD_WEB_PLAYER={backup:backup};
  var desktop=matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)'),screenButton=document.querySelector('.md-landscape-dock button');
  function layout(){document.body.classList.toggle('md-web-desktop',desktop.matches);if(desktop.matches)screenButton.textContent=document.fullscreenElement?'退出全屏':'大屏';else screenButton.textContent='竖屏';}
  screenButton.addEventListener('click',function(e){if(!desktop.matches)return;e.preventDefault();e.stopImmediatePropagation();var task=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();if(task)task.catch(function(){});},true);
  window.addEventListener('resize',layout);document.addEventListener('fullscreenchange',layout);layout();
}());
