(()=>{'use strict';let reserve=0,frames=0,inserted=0,paidOut=0;const file='/sta/mjelctrb/wallet.sta';const native=window.mjelctNative={
 get frameCount(){return frames;},
 restoreReserve(amount=0){if(!Number.isSafeInteger(amount)||amount<0)throw Error('挑战总分存档无效');reserve=amount;},
 get reserve(){return reserve;},
 frame(count,out){frames++;inserted=count%65536;paidOut=out%65536;let value=native.read();
 if(value&&(value.credit-reserve>=7000||(reserve&&value.credit-reserve<1000))&&!window.MahjongSave?.restoring&&window.mjelctWallet?.state().invested){
   // Leave headroom in the four native credit digits and replenish playable credits as needed.
   const onMachine=value.credit-reserve;
   const transfer=onMachine>=7000?5000:onMachine<1000?-Math.min(5000,reserve):0;
   if(transfer){
     HEAPU8.set(Array.from(String(onMachine-transfer).padStart(4,'0'),Number),Module.ramPtr+0xd80);
     reserve+=transfer;
     value=native.read();
   }
 }
 window.mjelctRoundExit?.sample(value);},
 read(){if(!window.Module?.ramPtr||Module.ramLength!==4096||frames<90)return null;const r=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+4096),digits=Array.from(r.slice(0xd80,0xd84));if(digits.some(n=>n>9))return null;const phase=r[0x708],mode=r[0xc02];return{reserve,credit:reserve+digits.reduce((n,d)=>n*10+d,0),bet:phase===0?0:r[0xd84],rawBet:r[0xd84],inserted,paidOut,phase,mode,starts:new DataView(r.buffer,r.byteOffset,4096).getUint32(0xe3c,true)};},
 limitPendingBet(target){
   const value=native.read();
   if(value?.mode!==2||value.phase!==1||value.bet<=target||!Number.isInteger(target)||target<1||target>(window.MahjongGameConfig?.betLimit??10))return;
   // Each pending bet point has already been deducted from the four credit digits.
   const credit=value.credit-reserve+value.bet-target;
   const displayed=Math.min(9999,credit);
   HEAPU8.set(Array.from(String(displayed).padStart(4,'0'),Number),Module.ramPtr+0xd80);
   reserve+=credit-displayed;
   HEAPU8[Module.ramPtr+0xd84]=target;
 },
 prepareDeal(){
   const v=native.read();
   if(v?.mode!==2||v.phase!==1||window.MahjongSave?.restoring)return;
   // mjelctrb maps 7000–7fff to nvram. The native pre-deal countdown is at 7cc1.
   HEAPU8[Module.ramPtr+0xcc1]=0;
 },
 prepareRevive(){HEAPU8[Module.ramPtr+0xd84]=0;},
 clearChallengeScore(){const value=native.read();if(!value||(value.phase===2&&!window.mjelctRoundExit?.canClear()))throw Error('请等待本局结束后结算');reserve=0;HEAPU8.fill(0,Module.ramPtr+0xd80,Module.ramPtr+0xd85);},

 async wait(predicate,timeout=15000){let left=timeout,last=performance.now();while(!predicate()){await new Promise(r=>setTimeout(r,40));const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)left-=Math.min(250,now-last);last=now;if(left<=0)throw Error('原机未确认操作，请稍后重试，不会重复扣币');}},
 async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),30000);},pulse(code,key){pulseKey(code,key);},
 async snapshot(){if(__arcadeGame.paused||document.hidden)throw Error('请保持页面可见以完成记录');if(Module.FS.analyzePath(file).exists)Module.FS.unlink(file);JSMAME.save('wallet');await native.wait(()=>Module.FS.analyzePath(file).exists);return Module.FS.readFile(file).slice();}
};})();

