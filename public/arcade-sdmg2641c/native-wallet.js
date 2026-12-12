(() => {
 'use strict';
 let frames=0,inserted=0;
 const native=window.sdmg641Native={
  frame(count){frames++;inserted=count;window.sdmg641Streak?.sample(native.read());
   if(native.read()?.phase===1&&window.sdmg641Wallet?.canPlay())native.prepareBet(window.MahjongChallenge.multiplier());
  },
  read(){if(!window.Module?.ramPtr||Module.ramLength!==16384||frames<120)return null;const m=new DataView(HEAPU8.buffer,Module.ramPtr,16384);return {version:2,credit:m.getUint16(0xb5a,true),bet:m.getUint8(0x101c^1),inserted:inserted%65536,paidOut:0,phase:m.getUint8(0x18e^1),win:m.getUint16(0x32e,true)};},
  // V641C actual CREDIT and selected BET; 0x342 is a coin-in total, not winnings.
  prepareBet(amount){
    const value=native.read();
    if(!value||value.phase!==1||window.MahjongSave?.restoring||window.MahjongSave?.paused)return false;
    const bet=Math.max(1,Math.min(4,Math.floor(amount),value.credit));
    if(!Number.isFinite(bet)||value.credit<1)return false;
    const view=new DataView(HEAPU8.buffer,Module.ramPtr,16384);
    view.setUint8(0x101c^1,bet);view.setUint8(0xe33^1,bet);
    return native.read().bet===bet;
  },
  readForSaved(saved){
    const value=native.read();
    if(!value||saved?.version===2)return value;
    return {...value,credit:new DataView(HEAPU8.buffer,Module.ramPtr,16384).getUint16(0x342,true),bet:0};
  },
  clearChallengeScore(){
    if(!native.read())throw Error('原机尚未就绪');
    const ram=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+Module.ramLength);
    const view=new DataView(ram.buffer,ram.byteOffset,ram.byteLength);
    view.setUint16(0xb58,0,true);view.setUint16(0xb5a,0,true);view.setUint16(0x32e,0,true);
  },
  async wait(predicate,timeout=15000){let remaining=timeout,last=performance.now();while(!predicate()){await new Promise(r=>setTimeout(r,40));const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)remaining-=Math.min(250,now-last);last=now;if(remaining<=0)throw Error('原机暂未确认投币，请点击投币重试，不会重复扣币');}},
  async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),30000);},
  pulse(code,key){pulseKey(code,key);},
  // Fun-mode state is intentionally not restored after leaving the page.
  async snapshot(){return null;}
 };
})();
