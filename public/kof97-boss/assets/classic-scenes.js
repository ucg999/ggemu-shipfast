(function(){
 'use strict';
 const stages=[0,1,2,3,4,5];
 function choose(order){
  const pool=stages.slice();for(let i=pool.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[pool[i],pool[j]]=[pool[j],pool[i]];}
  let at=0;return order.map(boss=>boss===5?7:boss===3||boss===4?6:pool[at++]);
 }
 function build(core,seed,fighter,boss,scene){
  if(![0,1,2,3,4,5,6,7].includes(scene))throw Error('经典场景无效');
  core.HEAPU8.set(seed,core._statebuffer());if(core._loadstate(seed.length))throw Error('经典场景准备失败');
  for(let n=0;n<170;n++){
   core._pokebyte(0x10a7ea,scene);
   for(const address of [0x10a84b,0x10a84c,0x10a84d])core._pokebyte(address,fighter.nativeId);
   for(const address of [0x10a85c,0x10a85d,0x10a85e])core._pokebyte(address,boss.nativeId);
   core._pokebyte(0x10a857,fighter.alternate?7:0);core._pokebyte(0x10a868,boss.alt?7:0);
   core._buttons(0,n%30<6?16:0,0,0);core._buttons(1,0,0,0);
   if(core._stepcore())throw Error('经典场景初始化中断');
  }
  const length=core._savestate();if(!length)throw Error('经典场景初始化失败');
  return core.HEAPU8.slice(core._statebuffer(),core._statebuffer()+length);
 }
 function chooseOrochi(order){let pool=[],at=0;return order.map(id=>{if(id==='orochi-iori'||id==='orochi-leona')return 6;if(at>=pool.length){pool=choose([0,1,2]).slice(0,3);at=0;}return pool[at++];});}
 window.Kof97ClassicScenes={stages,choose,chooseOrochi,build};
})();
