(() => {
  'use strict';
  // The collect loop latches the player's choice before arriving here. The
  // existing comparison at 182C displays 1..6 as small and 8..13 as big,
  // then runs the original win/loss animation and accounting.
  const offset = 0x1820;
  const signature = [0x30,0x4e,0x03,0x02,0x19,0x00,0x30,0x6d,0x03,0x02,0x19,0x05,0xe5,0x5b];
  let address = -1;
  const byte = new Uint8Array(1);
  window.JzcfFairGuess = {
    prepare(heap) {
      if (address < 0) {
        const matches = [];
        for (let i = heap.indexOf(signature[0],offset); i >= 0; i = heap.indexOf(signature[0],i+1)) {
          if (heap[i-offset+0x75c2] === 5 && heap[i-offset+0x75c0] === 0x75 && signature.every((b,j)=>heap[i+j]===b)) matches.push(i);
        }
        if(matches.length !== 1) throw Error('猜大小未能确认原机版本');
        address = matches[0];
      }
      // 252 is divisible by 12. Reject the four excess byte values.
      do { crypto.getRandomValues(byte); } while (byte[0] >= 252);
      const face = byte[0] % 12;
      heap.set([0x75,0x5b,face < 6 ? face+1 : face+2,0x02,0x18,0x2c],address);
    },
    restore(heap) { if(address >= 0) heap.set(signature.slice(0,6),address); },
  };
})();
