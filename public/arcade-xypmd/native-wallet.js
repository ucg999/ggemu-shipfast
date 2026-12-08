(() => {
  'use strict';
  let pointer=0,frames=0,inserted=0,paidOut=0,won=0,lastCredit=null,lastBet=0,depositOp=null;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const memory=()=>new DataView(HEAPU8.buffer,pointer,0x20000);
  // M68000 RAM is exposed as host-endian 16-bit words, high word first.
  const read32=offset=>memory().getUint16(offset,true)*65536+memory().getUint16(offset+2,true);
  const write32=(offset,value)=>{memory().setUint16(offset,Math.floor(value/65536),true);memory().setUint16(offset+2,value&65535,true);};
  const writeCredit=value=>{write32(0xb36c,value);write32(0xb370,value);};
  function raw(){
    if(!pointer||frames<120)return null;
    const credit=read32(0xb36c),copy=read32(0xb370),bet=read32(0xb670);
    if(credit!==copy||credit>999999||bet>999999)return null;
    return {rawCredit:credit,credit,score:0,bet,pendingBet:bet,input:read32(0xb3f2)};
  }
  const native=window.xypmdNative={
    frame(p,n){
      if(n!==0x20000)return;pointer=p;frames++;
      const value=raw();if(!value)return;
      if(lastCredit!==null&&inserted>0&&!depositOp&&value.credit>lastCredit)won+=Math.max(0,value.credit-lastCredit-Math.max(0,lastBet-value.bet));
      lastCredit=value.credit;lastBet=value.bet;
    },
    won:()=>won,
    read(){const value=raw();return value?{...value,inserted,paidOut,stage:value.bet?5:4,attract:!value.credit&&!value.bet,canDeposit:!value.bet,win:0}:null;},
    async wait(test,timeout=15000){let remaining=timeout,last=performance.now();while(!test()){await sleep(30);const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)remaining-=Math.min(250,now-last);last=now;if(remaining<=0)throw Error('游戏操作尚未确认，请稍后重试');}},
    async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),45000);},
    async deposit(amount,id){
      if(!Number.isInteger(amount)||amount<1||amount>1000)throw Error('投币金额无效');
      if(!depositOp){const value=native.read();if(!value?.canDeposit||value.credit+amount>999999)throw Error('请先等待本场结算');depositOp={id,amount,before:value.credit,input:value.input,sent:false};}
      const op=depositOp;if(op.id!==id||op.amount!==amount)throw Error('请先完成上次投币');
      if(!op.sent){if(window.xypmdPulse('Digit5','5',true,40)===false)throw Error('游戏尚未就绪');op.sent=true;op.frame=frames;}
      try{await native.wait(()=>raw()?.input===op.input+1);}catch(error){if(raw()?.input===op.input&&frames-op.frame>=60)op.sent=false;throw error;}
      const value=raw();if(value?.credit!==op.before+1||value.bet)throw Error('原版入分不匹配，请保留页面重试');
      writeCredit(op.before+amount);lastCredit=op.before+amount;inserted+=amount;depositOp=null;
    },
    async clear(amount){
      const value=native.read();if(!value||value.bet||value.credit!==amount||depositOp)throw Error('请等待本场结算后退分');
      // The website returns the complete balance; the original hopper is not connected.
      writeCredit(0);lastCredit=0;paidOut+=amount;
    }
  };
})();
