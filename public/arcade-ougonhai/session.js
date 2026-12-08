(() => {
  'use strict';
  let started=false,sawBet=false,won=false,idleFrames=0,previous=null,closed=false;
  const exit=()=>{if(closed)return;closed=true;window.ougonSessionClosing=true;location.replace('/zh-CN/mahjong');};
  window.ougonRoundExit={
    snapshot(){return{started,sawBet,won,idleFrames,previous};},
    restore(value){if(typeof value?.started!=='boolean'||typeof value.sawBet!=='boolean'||typeof value.won!=='boolean'||!Number.isInteger(value.idleFrames)||value.idleFrames<0||value.idleFrames>30)throw Error('本局存档信息不完整');({started,sawBet,won,idleFrames,previous}=value);},
    start(){if(!started&&window.ougonWallet?.state().invested>0){window.MahjongChallenge.active();started=true;sawBet=false;won=false;idleFrames=0;previous=window.ougonNative.read();}},
    sample(value){
      if(window.MahjongSave?.restoring||closed||failure.open||!started||!value)return;
      if(value.bet>0)sawBet=true;
      // Original coin pulse adds one credit; deposits must never count as a win.
      if(previous){const coins=(value.inserted-previous.inserted+65536)%65536;if(value.credit-previous.credit-coins>0)won=true;}
      previous=value;
      if(!sawBet||value.bet>0){idleFrames=0;return;}
      // Allow the native payout to finish before judging the completed hand.
      if(++idleFrames<30)return;
      if(!won){started=false;sawBet=false;won=false;idleFrames=0;previous=null;fail();return;}
      started=false;sawBet=false;won=false;idleFrames=0;window.MahjongChallenge.boundary(value);
    },
  };
  const failure=document.getElementById('challenge-failure');
  const fail=()=>window.MahjongChallenge.fail();
  document.getElementById('challenge-exit').onclick=exit;
  document.getElementById('exit-game').onclick=exit;
})();
