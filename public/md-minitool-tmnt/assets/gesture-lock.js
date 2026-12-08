(function(){
  'use strict';
  function cancel(event){if(event.cancelable)event.preventDefault();}
  ['touchmove','gesturestart','gesturechange','gestureend'].forEach(function(name){document.addEventListener(name,cancel,{passive:false});});
  ['contextmenu','selectstart','dragstart','dblclick'].forEach(function(name){document.addEventListener(name,cancel,{passive:false});});
  function welcomeButton(event){return event.target.closest('#game .welcome-screen button');}
  function lockGameTouch(event){if(!welcomeButton(event))cancel(event);}
  var previous=0;
  document.addEventListener('touchend',function(event){if(welcomeButton(event))return;var now=Date.now();if(now-previous<300)cancel(event);previous=now;},{passive:false});
  document.addEventListener('touchstart',function(event){if(event.touches.length>1)cancel(event);},{passive:false});
  document.querySelectorAll('.controls,#game').forEach(function(zone){zone.addEventListener('touchstart',lockGameTouch,{passive:false});zone.addEventListener('touchend',lockGameTouch,{passive:false});});
})();
