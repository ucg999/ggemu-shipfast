(()=>{
 'use strict';
 let ptr=0,frames=0,last=null,won=0,depositOp=null;
 const memory=()=>new DataView(HEAPU8.buffer,ptr,32768);
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const api=window.lthypNative={
  frame(pointer,length){
   if(length!==32768)return;ptr=pointer;frames++;
   const m=memory();
   // Set the original coin handler's unit before it performs native bookkeeping and redraw.
   const awaiting=depositOp?.sent&&m.getUint32(0x16ac,true)===depositOp.coinBefore;
   m.setUint16(0xb2,awaiting?depositOp.amount:1,true);
   const state=api.read();if(!state)return;
   if(last!==null&&state.credit>last&&!depositOp)won+=state.credit-last;
   last=state.credit;
  },
  read(){
   if(!ptr||frames<120||typeof HEAPU8==='undefined')return null;
   const m=memory(),credit=m.getUint16(0x5e,true);if(credit!==m.getUint16(0x60,true))return null;
   const bet=m.getUint8(0x62),win=m.getUint16(0x5c,true);
   return {credit,bet,win,inHand:bet>0||win>0,won};
  },
  cancelUninserted(){
   if(!depositOp)return 0;
   const op=depositOp;
   if(memory().getUint32(0x16ac,true)!==op.coinBefore)return 0;
   if(frames-op.frame<90)throw Error('请等待原机确认投币');
   depositOp=null;memory().setUint16(0xb2,1,true);return op.amount;
  },
  resetDeposit(){if(api.read()?.credit===0){depositOp=null;memory().setUint16(0xb2,1,true);}},
  async deposit(amount,id){
   if(!Number.isInteger(amount)||amount<1||amount>100)throw Error('投币数量无效');
   if(!depositOp){const state=api.read();if(!state||state.inHand)throw Error('请先完成本局并收分');if(state.credit+amount>60000)throw Error('原机余分已达上限');depositOp={amount,id,before:state.credit,coinBefore:memory().getUint32(0x16ac,true),sent:false};}
   const op=depositOp;if(op.id!==id)throw Error('请先处理上次投币');
   if(!op.sent){op.sent=true;op.frame=frames;memory().setUint16(0xb2,amount,true);window.lthypPulse('Digit5','5');}
   for(let i=0;i<80;i++){
    await pause(100);
    if(memory().getUint32(0x16ac,true)===op.coinBefore+amount){
     const state=api.read();if(state?.credit===op.before+amount){last=state.credit;depositOp=null;memory().setUint16(0xb2,1,true);return;}
    }
   }
   if(memory().getUint32(0x16ac,true)===op.coinBefore&&frames-op.frame>90)op.sent=false;
   throw Error('投币尚未确认，请点击投币重试，不会重复扣币');
  }
 };
 setInterval(()=>{const state=api.read();if(state)document.getElementById('native-credit').textContent=state.credit;},250);
})();
