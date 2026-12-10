(()=>{'use strict';let prepared=false,started=false,won=false,previous=null,ended=false,closed=false;const failure=document.getElementById('challenge-failure');const exit=()=>{if(closed)return;closed=true;window.tenkaiSessionClosing=true;location.assign('/zh-CN/mahjong');};window.tenkaiRoundExit={
start(){const value=window.tenkaiNative?.read();if(!prepared&&value?.mode===2&&(value.bet>0||value.credit===1))window.tenkaiModes?.prepare();},canClear:()=>ended,
sample(value){if(window.MahjongSave?.restoring||closed||failure.open||!value||!window.tenkaiWallet?.state().invested)return;
// Mode 8 includes the sea-bottom/last-chance sequence. Only leave the hand at preparation or attract.
if(value.mode===8&&!prepared){prepared=true;started=true;won=false;ended=false;window.tenkaiModes?.begin();window.MahjongChallenge.active();}
if(started&&previous){const coins=(value.inserted-previous.inserted+65536)%65536;if(value.credit-previous.credit-coins>0||value.mode===16)won=true;}
const finished=prepared&&(value.mode===2||(value.phase===0&&value.mode!==8&&value.mode!==16));previous={...value};
if(finished){window.tenkaiModes?.end();ended=true;prepared=false;started=false;if(!won)window.MahjongChallenge.fail();else {if(value.mode===2 && value.bet)window.tenkaiNative?.resetFinishedBet();window.MahjongChallenge.boundary(window.tenkaiNative?.read()||value);}return;}
if(!prepared&&!value.bet)window.MahjongChallenge.boundary(value);
},
snapshot(){return{reserve:window.tenkaiNative?.reserve||0,version:4,cards:window.tenkaiCards?.snapshot(),modes:window.tenkaiModes?.snapshot(),prepared,started,won,previous,ended};},
restore(v){if(typeof v?.prepared!=='boolean'||typeof v.started!=='boolean'||typeof v.won!=='boolean')throw Error('天开眼bb牌局存档不完整');({prepared,started,won,previous}=v);ended=v.ended===true;window.tenkaiNative?.restoreReserve?.(v.reserve);window.tenkaiModes?.restore(v.modes);window.tenkaiCards?.restore(v.cards);}
};document.getElementById('exit-game').onclick=exit;document.getElementById('challenge-exit').onclick=exit;})();

