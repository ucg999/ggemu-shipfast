(() => {
  'use strict';
  let wins=0,playing=false,won=false,idleFrames=0,closed=false;
  const display=()=>{const el=document.getElementById('win-streak');if(el)el.textContent=String(wins);};
  const exit=()=>{if(closed)return;closed=true;window.sdmg641SessionClosing=true;location.replace('/zh-CN/mahjong');};
  window.sdmg641Streak={
    // V641C native phase: 1=bet screen, 2=hand, 4=win settlement, 5=double-up.
    // Count only an observed hand, never attract mode or double-up winnings.
    sample(value){
      if(window.MahjongSave?.restoring||closed||failure.open||!value||!(window.sdmg641Wallet?.state().invested>0))return;
      if(value.phase===2&&!playing){playing=true;won=false;window.MahjongChallenge.active();}
      if(playing&&!won&&(value.phase===4||value.phase===5)&&value.win>0){won=true;wins++;display();}
      if(value.phase!==1){idleFrames=0;return;}
      if(!playing){window.MahjongChallenge.boundary(value);return;}
      if(++idleFrames<6)return;
      if(!won){wins=0;playing=false;won=false;idleFrames=0;display();fail();return;}
      playing=false;won=false;idleFrames=0;window.MahjongChallenge.boundary(value);
    },
    reset(){wins=0;playing=false;won=false;idleFrames=0;display();},
    snapshot(){return{wins,playing,won,idleFrames};},
    restore(value){if(!Number.isSafeInteger(value?.wins)||value.wins<0||typeof value.playing!=='boolean'||typeof value.won!=='boolean'||!Number.isInteger(value.idleFrames)||value.idleFrames<0||value.idleFrames>6)throw Error('连续满贯存档信息不完整');({wins,playing,won,idleFrames}=value);display();},
    count:()=>wins,
  };
  const failure=document.getElementById('challenge-failure');
  const fail=()=>window.MahjongChallenge.fail();
  document.getElementById('challenge-exit').onclick=exit;
  document.getElementById('exit-game').onclick=exit;
  display();
})();
