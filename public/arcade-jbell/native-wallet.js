(() => {
 'use strict';
 let pointer=0,frames=0,inserted=0,paidOut=0,won=0,lastCredit=null,depositOp=null,lastFinish=-60,baseAward=null;
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const memory=()=>new DataView(HEAPU8.buffer,pointer,4096);
 function raw(){
  if(!pointer||frames<120)return null;
  const m=memory(),bank=m.getUint32(0x483,true),copy=m.getUint32(0x487,true),bet=m.getUint8(0x4b6),mode=m.getUint8(0x48f),phase=m.getUint8(0x48e);
  const score=mode===1&&phase===6?Math.max(0,m.getUint32(0x800,true)-Math.max(0,bank-(baseAward?.bank??bank))):mode===3?m.getUint32(0x6a1,true):0;
  if(bank!==copy||bank+score>999999||bet>1)return null;
  return {rawCredit:bank,score,credit:bank+score,bet,pendingBet:bet,input:m.getUint32(0x2db,true),mode,phase,spinning:mode===1&&phase===3};
 }
 const writeCredit=amount=>{for(const a of [0x483,0x487])memory().setUint32(a,amount,true);};
 const native=window.jbellNative={
  frame(p,n){if(n!==4096)return;pointer=p;frames++;const value=raw();if(!value)return;if(value.mode===1&&value.phase===6){if(!baseAward)baseAward={bank:value.rawCredit};}else baseAward=null;if(lastCredit!==null&&inserted>0&&!depositOp&&value.rawCredit>lastCredit)won+=value.rawCredit-lastCredit;lastCredit=value.rawCredit;},
  won:()=>won,
  read(){const value=raw();return value?{...value,inserted,paidOut,stage:value.bet?5:4,attract:!value.credit&&!value.bet,canDeposit:!value.bet&&!value.score,win:value.score}:null;},
  async wait(test,timeout=15000){let left=timeout,last=performance.now();while(!test()){await sleep(30);const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)left-=Math.min(250,now-last);last=now;if(left<=0)throw Error('游戏操作尚未确认，请稍后重试');}},
  async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),45000);},
  async deposit(amount,id){
   if(!Number.isInteger(amount)||amount<1||amount>1000)throw Error('投币金额无效');
   if(!depositOp){const value=native.read();if(!value?.canDeposit||value.credit+amount>999999)throw Error('请先完成本局并收分');depositOp={id,amount,before:value.rawCredit,input:value.input,sent:false};}
   const op=depositOp;if(op.id!==id||op.amount!==amount)throw Error('请先完成上次投币');
   if(!op.sent){if(window.jbellPulse('Digit5','5',true,40)===false)throw Error('游戏尚未就绪');op.sent=true;op.frame=frames;}
   try{await native.wait(()=>raw()?.input===op.input+25);}catch(error){if(raw()?.input===op.input&&frames-op.frame>=60)op.sent=false;throw error;}
   const value=raw();if(value.rawCredit!==op.before+25||value.bet||value.score)throw Error('原版入分不匹配，请保留页面重试');
   writeCredit(op.before+amount);lastCredit=op.before+amount;inserted+=amount;depositOp=null;
  },
  finish(){
   const value=raw();if(!value?.bet||frames-lastFinish<45)return;
   const code=value.score?'KeyG':value.mode===1&&value.phase===3?'KeyZ':value.mode===1&&value.phase===1?'Digit1':null;
   if(code){lastFinish=frames;window.jbellPulse(code,code==='Digit1'?'1':code.slice(-1).toLowerCase(),true,100);}
  },
  async clear(amount){
   const value=raw();if(!value||value.bet||value.score||value.credit!==amount||depositOp)throw Error('请等待本局结束并收分');
   // Website cashout retires the complete balance without a physical hopper.
   writeCredit(0);lastCredit=0;paidOut+=amount;
  }
 };
})();
