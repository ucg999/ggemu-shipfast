(()=>{
 'use strict';
 let ptr=0,frames=0,inserted=0,paidOut=0,won=0,lastScore=null,depositOp=null,clearOp=null;
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const memory=()=>new DataView(HEAPU8.buffer,ptr,32768);
 const raw=()=>{if(!ptr||frames<120)return null;const m=memory(),credit=m.getUint32(0x11c,true),score=m.getUint32(0x124,true);if(credit!==m.getUint32(0x120,true)||credit!==m.getUint32(0x12c,true)||credit+score>999999)return null;return {rawCredit:credit,score,state:m.getUint32(0x1ec,true),pendingBet:m.getUint32(0x1c4,true),input:m.getUint32(0x1b98,true),output:m.getUint32(0x1b9c,true)};};
 const writeCredit=value=>{for(const a of [0x11c,0x120,0x12c])memory().setUint32(a,value,true);};
 const native=window.chessc2Native={
  frame(p,n){if(n!==32768)return;ptr=p;frames++;const v=raw();if(!v)return;if(lastScore!==null&&inserted>0&&!depositOp&&!clearOp&&v.score>lastScore)won+=v.score-lastScore;lastScore=v.score;},
  won:()=>won,
  read(){const v=raw();if(!v)return null;const empty=v.rawCredit===0&&v.score===0&&v.pendingBet===0;const idle=v.state===2&&v.pendingBet===0||empty;return {...v,credit:v.rawCredit+v.score,inserted,paidOut,stage:idle?4:5,attract:empty,canDeposit:idle,bet:idle?0:1,win:idle?0:v.score};},
  async wait(fn,timeout=12000){let left=timeout,last=performance.now();while(!fn()){await sleep(30);const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)left-=Math.min(250,now-last);last=now;if(left<=0)throw Error('游戏操作尚未确认，请稍后重试');}},
  async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&native.read(),30000);},
  async deposit(amount,id){
   if(!Number.isInteger(amount)||amount<1||amount>5000)throw Error('投币金额无效');
   if(!depositOp){const v=native.read();if(!v?.canDeposit||v.credit+amount>999999)throw Error('请先完成本局或退分');depositOp={id,amount,before:v.rawCredit,score:v.score,input:v.input,sent:false};}
   const op=depositOp;if(op.id!==id||op.amount!==amount)throw Error('请先完成上次投币');
   if(!op.sent){if(window.chessc2Pulse('Digit5','5',true)===false)throw Error('游戏尚未就绪');op.sent=true;op.frame=frames;}
   try{await native.wait(()=>raw()?.input===op.input+5);}catch(e){if(raw()?.input===op.input&&frames-op.frame>=60)op.sent=false;throw e;}
   if(raw()?.rawCredit!==op.before+5||raw()?.score!==op.score)throw Error('原版入分不匹配，请保留页面');
   writeCredit(op.before+amount);inserted+=amount;depositOp=null;
  },
  async clear(amount,id){
   if(!clearOp){const v=native.read();if(!v||v.bet||v.credit!==amount)throw Error('请完成本局奖励后退分');clearOp={id,amount,score:v.score,total:v.rawCredit,output:v.output,sent:false};}
   const op=clearOp;if(op.id!==id||op.amount!==amount)throw Error('请先完成上次退分');
   if(op.score){
    const v=raw();if(v.score===op.score&&v.output===op.output&&!op.sent){if(window.chessc2Pulse('KeyW','w',true)===false)throw Error('游戏尚未就绪');op.sent=true;}
    await native.wait(()=>{const v=raw();return v?.score===0&&v.output===op.output+op.score;});
   }
   if(raw()?.rawCredit!==op.total)throw Error('退分本金不匹配，请保留页面');
   writeCredit(0);lastScore=0;paidOut+=op.amount;clearOp=null;
  }
 };
})();
