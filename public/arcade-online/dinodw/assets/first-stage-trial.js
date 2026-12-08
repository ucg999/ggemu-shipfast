(function(){'use strict';
var proto=window.ArcadeGame.prototype,advance=proto.advanceFrame,run=proto.runStable,restore=proto.defrost;
var overlay=document.createElement('div');overlay.className='trial-complete';overlay.hidden=true;overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','trial-heading');overlay.innerHTML='<section><h2 id="trial-heading">第一关挑战成功！</h2><p>想玩所有就关注进群，更多玩法让你挑战</p><button type="button">再挑战一次</button></section>';document.body.appendChild(overlay);overlay.querySelector('button').addEventListener('click',function(){location.reload()});
function block(game){game._firstStageFinished=true;game.keypad.currentDown=1023;game.pause();overlay.hidden=false;window.dispatchEvent(new Event('arcade-trial-complete'));return true}
function check(game){if(game._firstStageFinished)return true;if(!game.loaded||!machine)return false;var bus=machine.bus,stage=bus.read8(0xff84d9);if(bus.read8(0xff84cc)===1&&game.isPlayerActive(1)&&stage===0)game._firstStageArmed=true;if(stage>=1&&stage<=7&&game._firstStageArmed)return block(game);return false}
proto.advanceFrame=function(){if(check(this))return;advance.call(this);check(this)};
proto.runStable=function(){if(!check(this))return run.call(this)};
proto.defrost=function(state){var bytes=state&&state.cpu&&state.cpu.bus&&state.cpu.bus.work&&state.cpu.bus.work.bytes;if(bytes instanceof ArrayBuffer&&new Uint8Array(bytes)[0x84d9]>0)throw new Error('本试玩仅开放第一关，该存档已超出试玩范围；原存档保留');restore.call(this,state);this._firstStageFinished=false;this._firstStageArmed=false;overlay.hidden=true};
})();
