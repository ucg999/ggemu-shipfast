(function(){
  'use strict';
  var last=0;
  function pulse(){
    if(window.MD_HAPTICS_ENABLED===false)return;var now=Date.now();if(now-last<80)return;
    var mini=window.xhs&&window.xhs.miniTool;
    if(!mini||typeof mini.vibrateShort!=='function')return;
    last=now;
    try{var result=mini.vibrateShort({type:'light'});if(result&&result.catch)result.catch(function(){});}catch(error){}
  }
  document.querySelector('.controls').addEventListener('pointerdown',pulse,true);
  var pad=document.querySelector('.dpad'),observer;
  if(window.MutationObserver){observer=new MutationObserver(function(changes){if(changes.some(function(change){return change.target.classList.contains('pressed');}))pulse();});observer.observe(pad,{subtree:true,attributes:true,attributeFilter:['class']});}
})();
