(() => {
 'use strict';
 let ptr=0,frames=0,inserted=0,paidOut=0,won=0,lastCredit=null,depositOp=null;
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const memory=()=>new DataView(HEAPU8.buffer,ptr,32768);
 const native=window.tswxpNative={
  frame(pointer,length){if(length!==32768)return;ptr=pointer;frames++;const v=native.read();if(!v)return;
   // Only count credit awarded by a played round. Deposits happen outside stage 5/6.
   if(lastCredit!==null&&v.credit>lastCredit&&inserted>0&&!depositOp)won+=v.credit-lastCredit;
   lastCredit=v.credit;
  },
  won:()=>won,
  read(){if(!ptr||frames<120)return null;const m=memory(),credit=m.getUint32(0x278,true);
   if(credit!==m.getUint32(0x27c,true)||credit>999999)return null;
   const state=m.getUint32(0x24c,true),stage=state>>>16,waiting=state===0x40002;
   const wager=m.getUint32(0x2b8,true),win=m.getUint32(0x2f8,true);
   const attract=m.getUint32(0x288,true)===0||(credit===0&&wager===0&&win===0);
   const canDeposit=attract||stage===3||waiting;
   return {credit,inserted,paidOut,stage,state,wager,attract,canDeposit,bet:attract?0:(waiting&&m.getUint32(0x2b8,true)===0||stage===3)?0:1,win:m.getUint32(0x2f8,true)};
  },
  async wait(predicate,timeout=12000){let left=timeout,last=performance.now();while(!predicate()){await sleep(30);const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)left-=Math.min(250,now-last);last=now;if(left<=0)throw Error('游戏尚未完成操作，请稍后重试');}},
  async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),30000);},
  async deposit(amount,id){
   if(!Number.isInteger(amount)||amount<1||amount>100000)throw Error('投币金额无效');
   if(!depositOp){const v=native.read();if(!v||!v.canDeposit)throw Error('请先完成本局并收分再投币');if(v.credit+amount>999999)throw Error('游戏余分已达上限，请先退币');depositOp={id,amount,before:v.credit,coinBefore:memory().getUint32(0x288,true),sent:false};}
   const op=depositOp;if(op.id!==id)throw Error('请先完成上次投币');
   if(!op.sent){await native.wait(()=>window.tswxpPulse('Digit5','5',true)!==false,3000);op.sent=true;op.sentFrame=frames;}
   try{await native.wait(()=>memory().getUint32(0x288,true)===op.coinBefore+100&&native.read()?.state===0x40002);}
   catch(error){if(memory().getUint32(0x288,true)===op.coinBefore&&frames-op.sentFrame>=60)op.sent=false;throw Error('投币暂未确认，请点击投币重试，不会重复扣币');}
   const v=native.read();if(v.credit!==op.before+100)throw Error('原版入分不匹配，请保留页面');
   const credit=op.before+amount;for(const a of [0x278,0x27c])memory().setUint32(a,credit,true);
   lastCredit=credit;await native.wait(()=>memory().getUint32(0x280,true)===credit);inserted+=amount;depositOp=null;
  },
  async clear(amount){const v=native.read();if(!v||v.bet||v.credit!==amount||![3,4].includes(v.stage))throw Error('请完成本局并收分后退币');
   for(const a of [0x278,0x27c])memory().setUint32(a,0,true);
   lastCredit=0;paidOut+=amount;await native.wait(()=>native.read()?.credit===0&&memory().getUint32(0x280,true)===0);
  }
 };
})();
