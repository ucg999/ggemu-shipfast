// Only pending wagers are changed. Credit, cards, odds and settled records stay native.
(()=>{
 'use strict';
 let amount=1;const timers=new Map(),positions=new Map([[256,0],[1024,1]]);
 function read(){
  const module=window.Module,base=module?.cjddzspRAM;
  if(!base||!module.cjddzspBootReady||window.__arcadeGame?.paused||base+0x11028>HEAPU8.length)return null;
  const memory=new DataView(HEAPU8.buffer),at=offset=>memory.getUint32(base+offset,true);
  if(at(0x100)!==0x40002||!window.cjddzspWallet?.canPlay())return null;
  const credit=at(0x174),stakes=[at(0x11000),at(0x11004),at(0x11008)],total=stakes[0]+stakes[1];
  if(!Number.isSafeInteger(credit)||credit>999999||at(0x178)!==credit||at(0x17c)!==credit||stakes.some(n=>n>999999)||at(0x1a0)!==total||at(0x1100c)!==total)return null;
  const multiplier=memory.getUint16(base+0x11026,true);if(![1,3].includes(multiplier))return null;const limit=Math.min(500,Math.max(0,Math.floor(credit/multiplier)));return{base,memory,credit,stakes,total,limit,multiplier};
 }
 function place(bit){
  const index=positions.get(bit),state=read();
  if(index===undefined||!state||state.total>=state.limit)return false;
  const increment=Math.min(amount,state.limit-state.total);state.memory.setUint32(state.base+0x11000+index*4,state.stakes[index]+increment,true);
  state.memory.setUint32(state.base+0x1100c,state.total+increment,true);
  state.memory.setUint32(state.base+0x1a0,state.total+increment,true);
  return true;
 }
 function stop(id){clearTimeout(timers.get(id));timers.delete(id);}
 window.xydnStake={
  setAmount(value){if([1,10,100].includes(value))amount=value;},get amount(){return amount;},
  handles(bit){if(!positions.has(bit))return false;const base=window.Module?.cjddzspRAM;if(!base||base+0x104>HEAPU8.length)return true;return new DataView(HEAPU8.buffer).getUint32(base+0x100,true)===0x40002;},place,
  start(id,bit){if(timers.has(id)||!place(bit))return;const repeat=()=>{if(!timers.has(id))return;if(!place(bit)){stop(id);return;}timers.set(id,setTimeout(repeat,100));};timers.set(id,setTimeout(repeat,350));},
  stop,
  release(){for(const id of [...timers.keys()])stop(id);}
 };
const choices=[...document.querySelectorAll('[data-stake-amount]')];function select(value){window.xydnStake.setAmount(value);for(const button of choices)button.setAttribute('aria-pressed',String(Number(button.dataset.stakeAmount)===value));for(const [code,label]of [['KeyZ','押左边'],['KeyC','押右边']]){const button=document.querySelector('[data-code="'+code+'"]');if(button)button.title=label+'，每次加押'+value+'分';}}for(const button of choices)button.onclick=()=>select(Number(button.dataset.stakeAmount));select(1);
})();
