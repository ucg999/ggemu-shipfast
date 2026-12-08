(() => {
 'use strict';
 const prefix='ggemu-sdmg2p-original-reach-cycle-v1:';
 let pending=null,activeSpecial=null;
 const patches=[[0x34422,0x4a39,0x5a39],[0x34428,0x6626,0x6636],[0x3442a,0x4a39,0x5a39],[0x38072,0x4a39,0x5939]];
 const label=(n,special)=>{const el=document.getElementById('cycle-mode');if(el)el.textContent=' · 第'+n+'局 '+(special?'听牌必胡':'普通');};
 const owner=()=>window.sdmg2pWallet?.rankState().memberId||'browser';
 const readCount=key=>{const n=Number(localStorage.getItem(key)||0);return Number.isSafeInteger(n)&&n>=0?n:0;};
 window.sdmg2pChanceCycle={
  prepare(ptr,len,romPtr,romLength){
   pending=null;activeSpecial=null;
   if(len!==16384||!romPtr||romLength!==0x80000)return;
   const m=new DataView(HEAPU8.buffer,ptr,len),rom=new DataView(HEAPU8.buffer,romPtr,romLength);
   if(patches.some(([a,normal,special])=>![normal,special].includes(rom.getUint16(a,true)))||rom.getUint32(0x38074,true)!==0x0cc00010)return;
   // Restore every modified instruction, not just the bonus flag instruction.
   for(const [a,normal]of patches)rom.setUint16(a,normal,true);
   for(const a of [0xd08,0xd0a])m.setUint8(a^1,0);
   // Native rewards use cc0 == 1. Preserve them; discard only the retired cheat's underflow value.
   if(m.getUint8(0xcc0^1)>1)m.setUint8(0xcc0^1,0);
   if(m.getUint8(0xcc0^1)===1){const el=document.getElementById('cycle-mode');if(el)el.textContent=' · 满贯模式';return;}
   if(!window.sdmg2pWallet?.state().ready||window.sdmg2pSessionClosing||m.getUint8(0xe3^1)||m.getUint16(0x52,true)!==0x2e00||!m.getUint16(0x1b4,true))return;
   try{
    const id=owner(),key=prefix+id,completed=readCount(key),special=(completed+1)%5===0;
    localStorage.setItem(key,String(completed));
    pending={id,key,completed,special};
    // Use the cabinet's ordinary Reach Win flag; never enable the yakuman patch.
    label(completed+1,special);
   }catch{pending=null;}
  },
  sample(ptr,len){
   if(len!==16384)return;
   const m=new DataView(HEAPU8.buffer,ptr,len);
   if(m.getUint8(0xe3^1))return;
   if(pending&&m.getUint8(0x1b8^1)){
    const p=pending;pending=null;if(p.id!==owner())return;
    try{localStorage.setItem(p.key,String(p.completed+1));activeSpecial=p.special;}catch{activeSpecial=false;}
   }
   const state=m.getUint16(0x52,true);
   if(activeSpecial!==null&&!m.getUint8(0xcc0^1)&&state>=0x2e00&&state<=0x2e1b){
    // The native 0x36452 gate recognises d08 == 1 only after Reach.
    m.setUint8(0xd08^1,activeSpecial?1:0);m.setUint8(0xd0a^1,0);
   }
  }
 };
})();
