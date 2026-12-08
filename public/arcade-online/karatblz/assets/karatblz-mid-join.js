(function () {
 'use strict';
 var CREDIT_BYTE=0x5b98^1;
 var lastStage=null;
 var P1_STATUS=0x100e2, P2_STATUS=0x10162, ACTIVE=0x20;
 function capture(game) {
  var core=game.core,length=core._savestate();
  if(length!==game.coreStateLength)throw new Error('无法备份当前进度');
  return core.HEAPU8.slice(core._statebuffer(),core._statebuffer()+length);
 }
 function restore(game,bytes) {
  var core=game.core;
  core.HEAPU8.set(bytes,core._statebuffer());
  if(core._loadstate(bytes.length)!==0)throw new Error('场景读取失败');
 }
 function decode(source,length) {
  var PNG=window.png.PNG;
  var encoded=atob(source);
  var buffer=new PNG({width:1,height:1}).data.constructor;
  var rgba=PNG.sync.read(buffer.from(encoded,'binary'),{checkCRC:true}).data;
  if(rgba.length/4*3<length)throw new Error('加入场景数据不完整');
  var bytes=new Uint8Array(length);
  for(var i=0;i<length;i++)bytes[i]=rgba[Math.floor(i/3)*4+i%3];
  return bytes;
 }
 window.KaratblzMidJoin={
  credits:function(game){return game.core.HEAPU8[game.core._mainram()+CREDIT_BYTE];},
  enter:function(game,character){
   var scenes=window.KARATBLZ_JOIN_SCENES.filter(function(scene){return scene.character===character&&scene.stage!==lastStage;});
   if(!scenes.length)throw new Error("没有可用的加入场景");
   var scene=scenes[Math.floor(Math.random()*scenes.length)];
   var credits=this.credits(game);
   if(credits<1)throw new Error('请先投币，再中途加入');
   var length=game.coreStateLength,payload=decode(scene.png,length+0x80),backup=capture(game);
   var core=game.core,base=core._mainram();
   try{
    restore(game,payload.subarray(0,length));
    var ram=new DataView(core.HEAPU8.buffer,base,0x10280);
    if(ram.getUint16(P1_STATUS,true)!==ACTIVE||ram.getUint16(P2_STATUS,true)!==ACTIVE)throw new Error('加入场景角色校验失败');
    if(ram.getUint16(0x5ba4,true)!==scene.stage||ram.getUint16(0x100ea,true)!==character)throw new Error("加入场景信息校验失败");
    core.HEAPU8[base+CREDIT_BYTE]=credits-1;
   }catch(error){
    restore(game,backup);
    game.present();
    throw error;
   }
   game.keypad.currentDown=1023;
   game.clearAudio();
   game.companion.reset();
   game.companion.players[0].idle=payload.slice(length);
   game.rebaseRankScore();
   game.present();
   lastStage=scene.stage;
  }
 };
})();



