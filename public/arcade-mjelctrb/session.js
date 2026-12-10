(()=>{'use strict';let prepared=false,started=false,won=false,previous=null,ended=false,closed=false;const failure=document.getElementById('challenge-failure');const exit=()=>{if(closed)return;closed=true;window.mjelctSessionClosing=true;location.assign('/zh-CN/mahjong');};window.mjelctRoundExit={
start(){},canClear:()=>ended,
sample(value){if(window.MahjongSave?.restoring||closed||failure.open||!value||!window.mjelctWallet?.state().invested)return;
// Mode 8 includes the sea-bottom/last-chance sequence. Only leave the hand at preparation or attract.
if(value.mode===8&&!prepared){prepared=true;started=true;won=false;ended=false;window.MahjongChallenge.active();}
if(started&&previous){const coins=(value.inserted-previous.inserted+65536)%65536;if(value.credit-previous.credit-coins>0||value.mode===16)won=true;}
const finished=prepared&&(value.mode===2||(value.phase===0&&value.mode!==8&&value.mode!==16));previous={...value};
if(finished){ended=true;prepared=false;started=false;if(!won)window.MahjongChallenge.fail();else window.MahjongChallenge.boundary(value);return;}
if(!prepared&&!value.bet)window.MahjongChallenge.boundary(value);
},
snapshot(){return{reserve:window.mjelctNative?.reserve||0,version:3,cards:window.mjelctCards?.snapshot(),prepared,started,won,previous,ended};},
restore(v){if(typeof v?.prepared!=='boolean'||typeof v.started!=='boolean'||typeof v.won!=='boolean')throw Error('电子基盘牌局存档不完整');({prepared,started,won,previous}=v);ended=v.ended===true;window.mjelctNative?.restoreReserve?.(v.reserve);window.mjelctCards?.restore(v.cards);}
};document.getElementById('exit-game').onclick=exit;document.getElementById('challenge-exit').onclick=exit;})();
