(() => {
  'use strict';
  // V641C's special-play payout table bypasses the normal BET multiplication.
  // Keep its table and flags, multiply the result before the original WIN write.
  // Clear D0 before each byte table load instead of masking it afterwards,
  // leaving room for multiplication without changing the surrounding layout.
  const offset=0x362c4;
  const before='70001039001f0fae207c0007a293103000000280000000ff720892402001207c0007a47e103000000280000000ff6074';
  const after ='70001039001f0fae207c0007a29310300000720892407000207c0007a47e1030100072001239001f101cc0c14e716074';
  const words=hex=>Uint8Array.from(hex.match(/../g),x=>parseInt(x,16)).map((_,i,bytes)=>bytes[i^1]);
  const original=words(before),fixed=words(after);
  const header=words('00104000000000c000000178000001ba');
  const matches=(heap,at,bytes)=>at>=0&&at+bytes.length<=heap.length&&bytes.every((value,i)=>heap[at+i]===value);
  window.sdmg641Payout={
    install(heap){
      let found=-1;
      // Locate the exact decoded program in this core's heap. Never guess a
      // pointer or modify a different ROM; require its header and full routine.
      for(let at=heap.indexOf(0x70,offset+1);at!==-1;at=heap.indexOf(0x70,at+1)){
        const address=at-1,base=address-offset;
        if(address%2||base<0||base+0x80000>heap.length||!matches(heap,base,header))continue;
        if(!matches(heap,address,original)&&!matches(heap,address,fixed))continue;
        if(found!==-1)throw Error('结算程序匹配不唯一，请刷新重试');
        found=address;
      }
      if(found===-1)throw Error('游戏结算程序校验失败，请刷新重试');
      heap.set(fixed,found);
      if(!matches(heap,found,fixed))throw Error('游戏结算修复未完成，请刷新重试');
      return {version:1,address:found};
    },
  };
})();
