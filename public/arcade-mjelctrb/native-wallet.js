(()=>{'use strict';let frames=0,inserted=0,paidOut=0;const file='/sta/mjelctrb/wallet.sta';const native=window.mjelctNative={
 frame(count,out){frames++;inserted=count%65536;paidOut=out%65536;window.mjelctRoundExit?.sample(native.read());},
 read(){if(!window.Module?.ramPtr||Module.ramLength!==4096||frames<90)return null;const r=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+4096),digits=Array.from(r.slice(0xd80,0xd84));if(digits.some(n=>n>9))return null;const phase=r[0x708],mode=r[0xc02];return{credit:digits.reduce((n,d)=>n*10+d,0),bet:phase===0?0:r[0xd84],rawBet:r[0xd84],inserted,paidOut,phase,mode,starts:new DataView(r.buffer,r.byteOffset,4096).getUint32(0xe3c,true)};},
 clearChallengeScore(){const value=native.read();if(!value||(value.phase===2&&!window.mjelctRoundExit?.canClear()))throw Error('请等待本局结束后结算');HEAPU8.fill(0,Module.ramPtr+0xd80,Module.ramPtr+0xd85);},

 async wait(predicate,timeout=15000){let left=timeout,last=performance.now();while(!predicate()){await new Promise(r=>setTimeout(r,40));const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)left-=Math.min(250,now-last);last=now;if(left<=0)throw Error('原机未确认操作，请稍后重试，不会重复扣币');}},
 async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),30000);},pulse(code,key){pulseKey(code,key);},
 async snapshot(){if(__arcadeGame.paused||document.hidden)throw Error('请保持页面可见以完成记录');if(Module.FS.analyzePath(file).exists)Module.FS.unlink(file);JSMAME.save('wallet');await native.wait(()=>Module.FS.analyzePath(file).exists);return Module.FS.readFile(file).slice();}
};})();

