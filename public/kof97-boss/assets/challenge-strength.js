(function(){
 'use strict';
 function rate(stage,total){
  if(total===35)return stage<7?2:stage<14?2.25:stage<21?2.5:stage<28?2.75:3;
  return [2,2,2.25,2.5,2.75,3][Math.max(0,Math.min(5,stage))];
 }
 function enforce(core){
  [0x10fd8e,0x10dba0].forEach(function(address){
   if(core._peekbyte(address)!==7)core._pokebyte(address,7);
  });
 }
 window.Kof97ChallengeStrength={rate,enforce};
})();
