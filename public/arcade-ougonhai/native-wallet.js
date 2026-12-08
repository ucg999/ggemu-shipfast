(() => {
  'use strict';
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const path='/sta/ougonhaib1/wallet.sta';
  let frames=0;
  const wins=window.ougonWins=window.createArcadeWins('ougonhaib1');
  const native=window.ougonNative={
    frame(){frames++;const value=native.read(),state=window.ougonWallet?.rankState();if(value){wins.sample({credit:value.credit,owner:state?.memberId,blocked:!state?.active});window.ougonRoundExit?.sample(value);}},
    read(){
      if(!window.Module?.ramPtr||Module.ramLength!==8192)return null;
      const ram=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+8192);
      const digits=Array.from(ram.subarray(0x8dd,0x8e2));
      if(digits.some(n=>n>9))return null;
      return {credit:digits.reduce((n,d)=>n*10+d,0),bet:ram[0x94c],inserted:(ram[0xb8a]<<8)|ram[0xb8b],paidOut:(ram[0xb8c]<<8)|ram[0xb8d]};
    },
  clearChallengeScore(){
    if(!native.read())throw Error('原机尚未就绪');
    const ram=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+Module.ramLength);
    ram.fill(0,0x8dd,0x8e2);ram[0x94c]=0;
  },
    async wait(predicate,timeout=12000){
      let remaining=timeout,last=performance.now();
      while(!predicate()){
        await sleep(40);const now=performance.now();
        if(!document.hidden&&!window.__arcadeGame?.paused)remaining-=Math.min(250,now-last);
        last=now;if(remaining<=0)throw Error('游戏尚未确认操作，请重试');
      }
    },
    async ready(){await native.wait(()=>window.__arcadeGame?.loaded&&frames>120&&native.read(),20000);},
    pulse(code,key){pulseKey(code,key);},
    async snapshot(){
      if(window.__arcadeGame.paused||document.hidden)throw Error('请回到游戏页面完成保存');
      if(Module.FS.analyzePath(path).exists)Module.FS.unlink(path);
      JSMAME.save('wallet');
      await native.wait(()=>Module.FS.analyzePath(path).exists);
      return Module.FS.readFile(path).slice();
    },
    async restore(bytes,expected){
      Module.FS.mkdirTree('/sta/ougonhaib1');Module.FS.writeFile(path,new Uint8Array(bytes));
      JSMAME.load('wallet');await sleep(300);
      if(expected)await native.wait(()=>{const value=native.read();return value&&value.inserted===expected.inserted&&value.paidOut===expected.paidOut;});
      // Migrate the old Auto Reach-off setting without changing the saved hand or credits.
      if(Module.ramPtr&&Module.ramLength===8192){
        HEAPU8[Module.ramPtr+0x812]|=0x10;
        HEAPU8[Module.ramPtr+0x822]=0x10;
      }
    }
  };
})();
