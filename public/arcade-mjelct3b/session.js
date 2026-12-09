(()=>{'use strict';let phase=0,prepared=false,started=false,won=false,previous=null,startBase=0,idleFrames=0,closed=false;const failure=document.getElementById('challenge-failure');const exit=()=>{if(closed)return;closed=true;window.mjelctSessionClosing=true;location.assign('/zh-CN/mahjong');};window.mjelctRoundExit={
 start(){},
 sample(value){if(window.MahjongSave?.restoring||closed||failure.open||!value||!window.mjelctWallet?.state().invested)return;
 if(value.phase===2&&!prepared){prepared=true;started=false;won=false;startBase=previous?.starts??value.starts;idleFrames=0;}
 if(prepared&&!started&&value.starts!==startBase){started=true;window.MahjongChallenge.active();}
 if(started&&previous){const coins=(value.inserted-previous.inserted+65536)%65536;if(value.credit-previous.credit-coins>0)won=true;}
 phase=value.phase;previous={...value};
 if(phase===2){idleFrames=0;return;}
 if(!prepared){if(!value.bet)window.MahjongChallenge.boundary(value);return;}
 if(++idleFrames<12)return;
 const failed=!won;prepared=false;started=false;won=false;idleFrames=0;
 if(failed)window.MahjongChallenge.fail();else window.MahjongChallenge.boundary(value);
 },
 snapshot(){return{phase,prepared,started,won,previous,startBase,idleFrames};},
 restore(v){if(typeof v?.prepared!=='boolean'||typeof v.started!=='boolean'||typeof v.won!=='boolean'||!Number.isInteger(v.idleFrames)||v.idleFrames<0||v.idleFrames>12)throw Error('电子基盘牌局存档不完整');({phase,prepared,started,won,previous,startBase,idleFrames}=v);}
};document.getElementById('exit-game').onclick=exit;document.getElementById('challenge-exit').onclick=exit;})();