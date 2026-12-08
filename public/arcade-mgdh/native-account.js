(()=>{
 'use strict';
 let base=0,frames=0,last=null,won=0,coinPending=false;
 const api=window.mgdhNative={
  frame(pointer,length){
   if(length!==16384)return;base=pointer;frames++;
   const state=api.read();if(!state)return;
   if(last!==null&&state.credit>last){let increase=state.credit-last;if(coinPending){increase--;coinPending=false;}won+=Math.max(0,increase);}
   last=state.credit;
  },
  depositStarted(){coinPending=true;},
  depositFinished(){coinPending=false;},
  read(){
   if(!base||frames<120||typeof HEAPU8==='undefined')return null;
   const memory=new DataView(HEAPU8.buffer,base,16384),credit=memory.getUint16(0xa34,true);
   if(credit!==memory.getUint16(0xa36,true))return null;
   return {credit,won,inHand:memory.getUint8(0x1216^1)!==0};
  }
 };
 setInterval(()=>{const state=api.read();if(state)document.getElementById('native-credit').textContent=state.credit;},250);
})();
