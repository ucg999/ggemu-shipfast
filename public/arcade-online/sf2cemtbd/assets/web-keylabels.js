(function(){
 'use strict';
 var keys={},nodes={},names={up:'上',down:'下',left:'左',right:'右',fire:'射击',bomb:'炸弹',coin:'投币',start:'开始'},bits={fire:0,bomb:1,coin:2,start:3};
 var gameId=document.documentElement.dataset.arcadeGame;
 if(gameId&&gameId!=='fireshrk'){names.fire='攻击';names.bomb='跳跃';}
 Object.assign(names,{fire:'轻拳',bomb:'轻脚',mediumPunch:'中拳',mediumKick:'中脚',heavyPunch:'重拳',heavyKick:'重脚'});
 Object.assign(bits,{mediumPunch:8,mediumKick:9,heavyPunch:10,heavyKick:11});
 function position(){
  if(!document.body.classList.contains('web-desktop'))return;
  var dpad=document.querySelector('.dpad').getBoundingClientRect();
  Object.keys(nodes).forEach(function(action){var node=nodes[action],x,y;
   if(action==='up'){x=dpad.left+dpad.width/2-17;y=dpad.top-27;}
   else if(action==='down'){x=dpad.left+dpad.width/2-17;y=dpad.bottom+5;}
   else if(action==='left'){x=dpad.left-35;y=dpad.top+dpad.height/2-11;}
   else if(action==='right'){x=dpad.right+3;y=dpad.top+dpad.height/2-11;}
   else{var bounds=document.querySelector('.controls [data-key="'+bits[action]+'"]').getBoundingClientRect();x=bounds.left+bounds.width/2-17;y=bounds.bottom+3;}
   node.style.left=Math.max(4,Math.min(innerWidth-38,x))+'px';node.style.top=Math.max(4,Math.min(innerHeight-26,y))+'px';
  });
 }
 window.updateRaidenKeyLabels=function(current){keys=current;Object.keys(names).forEach(function(action){
  var node=nodes[action];if(!node){node=document.createElement('button');node.type='button';node.className='web-key-label';node.onclick=function(){window.remapRaidenKey(action);};document.body.appendChild(node);nodes[action]=node;}
  var value=String(keys[action]||'').replace(/^Key|^Digit/,'');node.textContent=value;node.title=names[action]+'：'+value+'，点击修改';node.setAttribute('aria-label',node.title);
 });position();};
 window.addEventListener('resize',position);
 window.addEventListener('load',function(){var controls=document.querySelector('.controls');new MutationObserver(position).observe(controls,{subtree:true,attributes:true});position();});
})();
