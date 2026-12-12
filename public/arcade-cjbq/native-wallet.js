// Native credit adapter for CJBQ V205CN. Wallet owns all deposits and withdrawals.
(()=>{
 'use strict';
 const credits=[0x1fc,0x200,0x204],meters=[0x20c,0x210,0x214,0x218],sleep=ms=>new Promise(r=>setTimeout(r,ms));
 let inserted=0,paidOut=0,transfer=null,lastDeposit=null;
 const native=window.cjddzspNative={
  frame(){window.UcgCoinTrial?.nativeSample?.();if(native.read()?.stage===4&&(Module.cjddzspInputMask&2040)&&!window.UcgCoinTrial?.allowInput?.('Digit1'))window.cjddzspReleaseInputs?.();},won:()=>0,
  read(){
   const base=window.Module?.cjddzspRAM;
   if(!window.__arcadeGame?.loaded||!Module.cjddzspBootReady||!base||base+0x300>HEAPU8.length)return null;
   const m=new DataView(HEAPU8.buffer),at=o=>m.getUint32(base+o,true),credit=at(0x1fc),stageCode=at(0x180),stage=stageCode>>>16;
   if(credit>999999||!credits.every(o=>at(o)===credit)||![3,4,5,6,7,8,9,10,11].includes(stage))return null;
   const demo=stage===3&&credit===0,bet=stageCode===0x40004||demo?0:Math.max(1,at(0x230));
   return{pointer:base,credit,rawCredit:credit,bet,stageCode,stage,canDeposit:stageCode===0x40004||demo,inserted,paidOut,score:0};
  },
  async wait(test,timeout=15000){let remaining=timeout,last=performance.now();while(!test()){await sleep(40);const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)remaining-=Math.min(250,now-last);last=now;if(remaining<=0)throw Error('原机尚未确认操作，请稍后重试');}},
  async ready(){await native.wait(()=>native.read()?.canDeposit,90000);document.getElementById('status').textContent='';},
  async deposit(amount,id){
   if(lastDeposit===id)return;
   if(!transfer){const s=native.read();if(!s?.canDeposit||!Number.isSafeInteger(amount)||amount<1||amount>1000||s.credit+Math.max(100,amount)>999999)throw Error('请完成本局后再投币');const m=new DataView(HEAPU8.buffer);transfer={id,amount,credit:s.credit,base:s.pointer,meters:meters.map(o=>m.getUint32(s.pointer+o,true)),sent:false};}
   const op=transfer;if(op.id!==id||op.amount!==amount)throw Error('请先完成上次投币');
   if(!op.sent){op.sent=true;await window.cjddzspPulse('Digit5','5',160);}
   if(!op.delivered){
    await native.wait(()=>{const s=native.read(),m=new DataView(HEAPU8.buffer);return s?.credit===op.credit+100&&meters.every((o,i)=>m.getUint32(op.base+o,true)===op.meters[i]+100);},5000);
    const m=new DataView(HEAPU8.buffer);for(const o of credits)m.setUint32(op.base+o,op.credit+amount,true);meters.forEach((o,i)=>m.setUint32(op.base+o,op.meters[i]+amount,true));op.delivered=true;
   }
   // Let the attract sequence leave its demo before enabling paid controls.
   await native.wait(()=>native.read()?.stageCode===0x40004,20000);
   inserted+=amount;lastDeposit=id;transfer=null;
  },
  async clear(amount){const s=native.read();if(!s||s.bet||transfer||s.credit!==amount)throw Error('请完成本局后再退币');const m=new DataView(HEAPU8.buffer);for(const o of credits)m.setUint32(s.pointer+o,0,true);paidOut+=amount;},
  finish(){},async cancel(){if(native.read()?.bet)throw Error('请完成本局后再退币');}
 };
})();
