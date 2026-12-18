(() => {
  'use strict';
  const block=event=>{if(event.cancelable)event.preventDefault();};
  document.addEventListener('dblclick',event=>{block(event);event.stopImmediatePropagation();},{capture:true,passive:false});
  for(const type of ['selectstart','dragstart','contextmenu'])document.addEventListener(type,block,{capture:true,passive:false});
  document.addEventListener('gesturestart',block,{passive:false});
  document.addEventListener('gesturechange',block,{passive:false});
  document.addEventListener('touchmove',event=>{if(event.touches.length>1)block(event);},{passive:false});
  document.addEventListener('wheel',event=>{if(event.ctrlKey)block(event);},{passive:false});
})();
