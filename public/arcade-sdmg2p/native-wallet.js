(() => {
 'use strict';
 let ptr=0,frames=0,inserted=0,paidOut=0,won=0,lastCredit=null,depositOp=null;
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 // M68000 RAM words are stored in the host's little-endian word order.
 const memory=()=>new DataView(HEAPU8.buffer,ptr,16384);
 const native=window.sdmg2pNative={
  frame(pointer,length){if(length!==16384)return;ptr=pointer;frames++;const v=native.read();if(!v)return;
   if(lastCredit!==null&&v.credit>lastCredit&&inserted>0&&!depositOp)won+=v.credit-lastCredit;
   lastCredit=v.credit;
   window.sdmg2pChanceCycle?.sample(pointer,length);
   if(window.sdmg2pSessionClosing&&!depositOp&&!window.sdmg2pWallet?.state().busy&&!v.bet&&!native.settlingAtBoundary){
    native.settlingAtBoundary=true;window.__arcadeGame.paused=true;Module.pauseMainLoop();
   }
  },
  settlingAtBoundary:false,
  resumeBoundary(){if(!native.settlingAtBoundary)return;native.settlingAtBoundary=false;window.__arcadeGame.paused=false;Module.resumeMainLoop();Module.startArcadeClock();},
  won:()=>won,
  read(){
   if(!ptr||frames<120)return null;
   const m=memory(),credit=m.getUint16(0x1b4,true),copy=m.getUint16(0x1b6,true),state=m.getUint16(0x52,true);
   if(credit!==copy||credit>19999)return null;
   const attract=!!m.getUint8(0xe3^1)&&credit===0;
   // pauseMainLoop stops the next frame; the current frame may already enter
   // the next hand's setup. Retain the observed settlement boundary until exit.
   const idle=native.settlingAtBoundary||state===0x2e01||attract;
   return {credit,inserted,paidOut,state,attract,stage:idle?4:5,bet:idle?0:1,canDeposit:idle,win:0};
  },
  async wait(predicate,timeout=12000){let left=timeout,last=performance.now();while(!predicate()){await sleep(30);const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)left-=Math.min(250,now-last);last=now;if(left<=0)throw Error('游戏尚未完成操作，请稍后重试');}},
  async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),30000);},
  async deposit(amount,id){
   if(amount!==1)throw Error('本游戏每次投 1 个游戏币');
   if(!depositOp){const v=native.read();if(!v?.canDeposit)throw Error('请先完成本局并收分再投币');if(v.credit>=2000)throw Error('游戏余分已达上限，请先退币');depositOp={id,before:v.credit,coinBefore:memory().getUint16(0xb5c,true),sent:false};}
   const op=depositOp;if(op.id!==id)throw Error('请先完成上次投币');
   if(!op.sent){window.sdmg2pPulse('Digit5','5');op.sent=true;op.sentFrame=frames;}
   try{await native.wait(()=>memory().getUint16(0xb5c,true)===(op.coinBefore+1)%65536);}
   catch(error){if(memory().getUint16(0xb5c,true)===op.coinBefore&&frames-op.sentFrame>=60)op.sent=false;throw error;}
   if(native.read()?.credit!==op.before+1)throw Error('原版入分不匹配，请保留页面');
   lastCredit=op.before+1;inserted++;depositOp=null;
  },
  async clear(amount){const v=native.read();if(!v||v.bet||v.credit!==amount)throw Error('请完成本局并收分后退币');
   for(const a of [0x1b4,0x1b6])memory().setUint16(a,0,true);
   lastCredit=0;paidOut+=amount;await native.wait(()=>native.read()?.credit===0);
  }
 };
})();
