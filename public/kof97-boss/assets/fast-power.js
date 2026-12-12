(function(){
 'use strict';
 const size=128,capacity=3;
 function read(core,player=0){const offset=player===1?0x200:0;return {player,gauge:core._peekbyte(0x1081e8+offset),stocks:core._peekbyte(0x1082e3+offset)};}
 function apply(core,before,multiplier=2,carry){
  if(multiplier<=1)return 0;
  const offset=before.player===1?0x200:0,after=read(core,before.player);
  if(before.gauge>=size||after.gauge>=size||before.stocks>capacity||after.stocks>capacity||after.stocks<before.stocks)return 0;
  const start=before.stocks*size+before.gauge,end=after.stocks*size+after.gauge;
  let gain=end-start;if(gain<=0)return 0;
  // The native full-bar conversion discards its remainder; its gain byte retains it.
  if(after.stocks>before.stocks){const hint=core._peekbyte(0x1082e0+offset);if(hint>=gain&&hint<=64&&before.gauge+hint>=size)gain=hint;}
  const extra=gain*(multiplier-1)+(carry?carry.value:0),bonus=Math.floor(extra);
  if(carry)carry.value=extra-bonus;
  const target=Math.min(capacity*size,start+gain+bonus),stocks=Math.floor(target/size),gauge=target%size;
  core._pokebyte(0x1082e3+offset,stocks);core._pokebyte(0x1081e8+offset,gauge);
  return gain;
 }
 window.Kof97FastPower={read,apply};
})();
