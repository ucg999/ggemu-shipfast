(function(){'use strict';var desktop=matchMedia('(min-width: 1000px) and (hover: hover) and (pointer: fine)');function layout(){var shell=document.querySelector('.console-shell'),frame=document.querySelector('.screen-frame'),w=shell.clientWidth,h=shell.clientHeight,wide=desktop.matches||w>h;document.body.classList.toggle('web-desktop',desktop.matches);document.body.classList.toggle('karatblz-wide',wide);if(wide){var gw=Math.floor(desktop.matches ? Math.min(innerWidth-400,(innerHeight-160)*1.5) : Math.min(w-420,(h-115)*4/3));frame.style.width=Math.max(160,gw)+'px';document.querySelector('.function-bar').style.width=Math.min(600,Math.max(160,gw))+'px';frame.style.top=Math.max(0,Math.floor((h-(gw*(desktop.matches?2/3:.75)+60)-55)/2))+'px';}else{frame.style.width='';frame.style.top='';document.querySelector('.function-bar').style.width='';}if(desktop.matches)document.querySelector('[data-action="orientation"]').textContent=document.fullscreenElement?'退出全屏':'大屏';if(window.paintWholeConsole)window.paintWholeConsole(true);}window.addEventListener('resize',layout);document.querySelector('[data-action="orientation"]').addEventListener('click',function(){setTimeout(layout,0)});desktop.addEventListener('change',layout);
document.addEventListener('fullscreenchange',layout);
document.querySelector('[data-action="orientation"]').addEventListener('click',function(event){
  if(!desktop.matches)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  var result=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  if(result)result.catch(function(){});
},true);
layout();})();

