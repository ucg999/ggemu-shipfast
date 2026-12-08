(() => {
 'use strict';
 let frames=0,inserted=0;
 const native=window.sdmg641Native={
  frame(count){frames++;inserted=count;window.sdmg641Streak?.sample(native.read());},
  read(){if(!window.Module?.ramPtr||Module.ramLength!==16384||frames<120)return null;const m=new DataView(HEAPU8.buffer,Module.ramPtr,16384);return {credit:m.getUint16(0x342,true),bet:0,inserted:inserted%65536,paidOut:0,phase:m.getUint8(0x18e^1),win:m.getUint16(0x32e,true)};},
  clearChallengeScore(){
    if(!native.read())throw Error('原机尚未就绪');
    const ram=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+Module.ramLength);
    const view=new DataView(ram.buffer,ram.byteOffset,ram.byteLength);
    view.setUint16(0x342,0,true);view.setUint16(0x32e,0,true);
  },
  async wait(predicate,timeout=15000){let remaining=timeout,last=performance.now();while(!predicate()){await new Promise(r=>setTimeout(r,40));const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)remaining-=Math.min(250,now-last);last=now;if(remaining<=0)throw Error('原机暂未确认投币，请点击投币重试，不会重复扣币');}},
  async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),30000);},
  pulse(code,key){pulseKey(code,key);},
  // Fun-mode state is intentionally not restored after leaving the page.
  async snapshot(){return null;}
 };
})();
