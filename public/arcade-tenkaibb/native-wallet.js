(()=>{'use strict';let reserve=0,frames=0,inserted=0,paidOut=0;const file='/sta/tenkaibb/wallet.sta';const native=window.tenkaiNative={
 choosingCharacter(){const base=window.Module?.ramPtr;return !!base&&HEAPU8[base+0x992]===1&&HEAPU8[base+0x993]===0&&HEAPU8[base+0x9c4]===1;},
 get frameCount(){return frames;},
 restoreReserve(amount=0){if(!Number.isSafeInteger(amount)||amount<0)throw Error('挑战总分存档无效');reserve=amount;},
 get reserve(){return reserve;},
 frame(count,out){frames++;inserted=count%65536;paidOut=out%65536;let value=native.read();
 if(value&&(value.credit-reserve>=7000||(reserve&&value.credit-reserve<1000))&&!window.MahjongSave?.restoring&&window.tenkaiWallet?.state().invested){
   // Leave headroom in the four native credit digits and replenish playable credits as needed.
   const onMachine=value.credit-reserve;
   const transfer=onMachine>=7000?5000:onMachine<1000?-Math.min(5000,reserve):0;
   if(transfer){
     HEAPU8.set(Array.from(String(onMachine-transfer).padStart(4,'0'),Number),Module.ramPtr+0x938);
     reserve+=transfer;
     value=native.read();
   }
 }
 window.tenkaiRoundExit?.sample(value);},
 read(){if(!window.Module?.ramPtr||Module.ramLength!==8192||frames<150||!window.tenkaiModes?.ready)return null;const r=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+8192),v=new DataView(r.buffer,r.byteOffset,8192),mode=r[0x802];const digits=Array.from(r.slice(0x938,0x93c));if(digits.some(d=>d>9)||(mode<1||mode>16))return null;const bet=10*r[0x94a]+r[0x94b];return{reserve,credit:reserve+digits.reduce((sum,d)=>sum*10+d,0),bet:mode===1?0:bet,rawBet:bet,rate:r[0x99f],inserted,paidOut,phase:mode===1?0:mode===8?2:1,mode,starts:0};},
 resetFinishedBet(){HEAPU8.fill(0,Module.ramPtr+0x94a,Module.ramPtr+0x94c);HEAPU8.fill(0,Module.ramPtr+0x94e,Module.ramPtr+0x950);},
 prepareRevive(){native.resetFinishedBet();},
 clearChallengeScore(){const value=native.read();if(!value||(value.phase===2&&!window.tenkaiRoundExit?.canClear()))throw Error('请等待本局结束后结算');reserve=0;HEAPU8.fill(0,Module.ramPtr+0x938,Module.ramPtr+0x93c);HEAPU8.fill(0,Module.ramPtr+0x94a,Module.ramPtr+0x94c);HEAPU8.fill(0,Module.ramPtr+0x94e,Module.ramPtr+0x950);},

 async wait(predicate,timeout=15000){let left=timeout,last=performance.now();while(!predicate()){await new Promise(r=>setTimeout(r,40));const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)left-=Math.min(250,now-last);last=now;if(left<=0)throw Error('原机未确认操作，请稍后重试，不会重复扣币');}},
 async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),60000);},pulse(code,key){pulseKey(code,key);},
 async snapshot(){if(__arcadeGame.paused||document.hidden)throw Error('请保持页面可见以完成记录');if(Module.FS.analyzePath(file).exists)Module.FS.unlink(file);JSMAME.save('wallet');await native.wait(()=>Module.FS.analyzePath(file).exists);return Module.FS.readFile(file).slice();}
};})();


