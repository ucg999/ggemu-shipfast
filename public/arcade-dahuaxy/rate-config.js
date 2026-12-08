(() => {
 'use strict';
 const rates=[975,980,985,990,992,994,996,998,999,1000];
 const tableOffset=0x7d4f8,index=2,target=840;
 const ascii=(heap,at,text)=>[...text].every((char,i)=>heap[at+i]===char.charCodeAt(0));
 window.dahuaxyRateConfig={percent:84,apply(heap,state){
  const pointer=state.pointer;
  if(!Number.isSafeInteger(pointer)||pointer<0||pointer+0xb5d4>heap.length)throw Error('原机设置地址无效');
  if(heap[pointer+0xb51b]!==10||heap[pointer+0xb51d]!==2||heap[pointer+0xb51f]!==3)return null;
  if(state.bet)throw Error('请结束本局后重新进入，更新原机机率');
  const view=new DataView(heap.buffer,heap.byteOffset,heap.byteLength),matches=[];
  for(let at=tableOffset;at+40<=heap.length;at+=4){
   if(heap[at]!==207||heap[at+1]!==3)continue;
   if(!rates.every((value,i)=>view.getUint32(at+i*4,true)===value))continue;
   const base=at-tableOffset;
   if(base+0xa644c>heap.length||view.getUint32(base+0x7e104,true)!==0x000a0654)continue;
   if(!ascii(heap,base+0xa642e,' 85%')||!ascii(heap,base+0xa6438,' 96%'))continue;
   if(![99,200,250,300,400,500,700,800,990].every((n,i)=>view.getUint32(base+0x7ddac+i*4,true)===n))continue;
   if(![500,1000,2000,5000,9990].every((n,i)=>view.getUint32(base+0x7ddd0+i*4,true)===n))continue;
   if(![1,10,100,0].every((n,i)=>view.getUint32(base+0x771a8+i*4,true)===n))continue;
   if(view.getUint16(base+0xe41c,true)!==0x2864||view.getUint16(base+0xe684,true)!==0x2105)continue;
   matches.push(base);
  }
  if(matches.length!==1)throw Error('原机版本不匹配，84%设置未应用，请刷新重试');
  const base=matches[0];
  // Patch the verified native control value, not the amount returned by the wallet.
  view.setUint32(base+tableOffset+index*4,target,true);
  heap[base+0xa6430]='4'.charCodeAt(0);
  heap[pointer+0xb51a]=index;
  heap[pointer+0xb5ce]=index;
  // Keep native stake limits, clamping, debits, cancellation and awards in the ROM.
  view.setUint32(base+0x7ddac,10,true);
  view.setUint32(base+0x7ddd0,500,true);
  heap[pointer+0xb4fc]=0;heap[pointer+0xb5b0]=0;
  heap[pointer+0xb4fe]=0;heap[pointer+0xb5b2]=0;
  view.setUint16(base+0xe684,0x2101,true);
  state.mainRate=84;state.mainRateControl=target;state.normalBetMax=10;state.specialBetMax=500;
  return {percent:84,control:target,index};
 }};
})();
