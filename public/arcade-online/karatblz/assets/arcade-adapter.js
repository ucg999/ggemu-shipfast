(function(){
 'use strict';
 var WIDTH=352,HEIGHT=240,RATE=22080,FPS=60;
 function crc(bytes){var v=-1;for(var i=0;i<bytes.length;i++){v^=bytes[i];for(var j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0);}return (v^-1)>>>0;}
 function ArcadeGame(){
  var self=this,down=1023;this.paused=true;this.loaded=false;this.frame=0;this.speedMultiplier=1;this.rankBestScore=0;this.rankScoreBase=0;this.rankLastRaw=0;this.timer=0;this.deadline=0;this.technique=null;this.forward=8;
  this.LOG_ERROR=1;this.logger=function(){};this.reportFPS=function(){};this.video={skipEvery:1,drawCallback:function(){}};this.mmu={cart:{code:'KARATBLZ-FBNEO-JS'}};
  this.image={width:352,height:240,rotation:'none',data:new Uint8ClampedArray(WIDTH*HEIGHT*4)};
  this.keypad={eatInput:true,pollGamepads:function(){}};
  Object.defineProperty(this.keypad,'currentDown',{get:function(){return down;},set:function(v){down=window.raidenCoinInput(v&1023);self.updateInput(down);}});
  this.audio={baseVolume:.8};var enabled=true,context=null,gain=null,node=null;
  this.sound={read:0,write:0,phase:0,left:new Float32Array(32768),right:new Float32Array(32768)};
  try{
   var Audio=window.AudioContext||window.webkitAudioContext;
   if(Audio){context=new Audio({latencyHint:'interactive'});gain=context.createGain();gain.gain.value=.8;gain.connect(context.destination);node=context.createScriptProcessor(1024,0,2);node.onaudioprocess=function(event){
    var l=event.outputBuffer.getChannelData(0),r=event.outputBuffer.getChannelData(1),s=self.sound,step=RATE/context.sampleRate;
    if(!enabled||self.paused){l.fill(0);r.fill(0);return;}
    for(var i=0;i<l.length;i++){
     if(s.write-s.read<2){l[i]=0;r[i]=0;continue;}
     var a=s.read&32767,b=(s.read+1)&32767,f=s.phase;
     l[i]=s.left[a]+(s.left[b]-s.left[a])*f;r[i]=s.right[a]+(s.right[b]-s.right[a])*f;
     s.phase+=step;var n=Math.floor(s.phase);s.phase-=n;s.read+=n;
    }
   };node.connect(gain);}
  }catch(error){console.warn('声音初始化失败',error);}
  Object.defineProperties(this.audio,{context:{get:function(){return context;}},jsAudio:{get:function(){return gain;}},enabled:{get:function(){return !!node;}},masterEnable:{get:function(){return enabled;},set:function(v){enabled=!!v;if(gain)gain.gain.value=enabled ? 0.8*(window.UcgAudioMix?.gameLevel??.35) : 0;if(!enabled)self.clearAudio();}}});
  this.companion=new window.KaratblzCompanion(this);
  this.ready=createKaratblzCore({printErr:function(message){console.warn(message);}}).then(function(core){self.core=core;return core;});
 }
 ArcadeGame.prototype.prepare=function(){return this.ready;};
 ArcadeGame.prototype.setLogger=function(fn){this.logger=fn;};
 ArcadeGame.prototype.setCanvasDirect=function(canvas){this.canvas=canvas;canvas.width=WIDTH;canvas.height=HEIGHT;};
 ArcadeGame.prototype.getFramePixels=function(){return this.image.data;};
 ArcadeGame.prototype.hasRom=function(){return this.loaded;};
 ArcadeGame.prototype.setRom=function(buffer){
  if(!this.core)throw new Error('Karate Blazers核心尚未准备好');var bytes=new Uint8Array(buffer),m=this.core;
  window.ARCADE_ROM_LAYOUT.forEach(function(entry,i){var data=bytes.subarray(entry.offset,entry.offset+entry.length);if(data.length!==entry.length||crc(data)!==entry.crc)throw new Error('游戏资源校验失败：'+entry.name);var at=m._malloc(data.length);if(!at)throw new Error('设备内存不足');m.HEAPU8.set(data,at);m._setrom(i,at);});
  var result=m._initcore();if(result!==0)throw new Error('Karate Blazers核心初始化失败：'+result);this.image.data=new Uint8ClampedArray(m.HEAPU8.buffer,m._framebuffer(),WIDTH*HEIGHT*4);this.loaded=true;this.coreStateLength=m._savestate();if(!this.coreStateLength)throw new Error("存档初始化失败");this.keypad.currentDown=1023;window.__arcadeGame=this;
  var self=this;window.__arcadeInfo=function(){return {runtimeVersion:'karatblz-fbneo-js-test1',frame:self.frame,pc:m._debugcore(0),subPc:m._debugcore(1),paused:self.paused,sourceRom:'karatblz.zip',width:WIDTH,height:HEIGHT,engine:'single-driver-pure-javascript',nativeWebAssembly:false};};return true;
 };
 ArcadeGame.prototype.bootUntilReady=async function(){var self=this;for(var f=0;f<600;f++){this.core._buttons(0,0,0);this.core._stepcore();this.frame++;if(f%12===11)await new Promise(function(resolve){setTimeout(resolve,0);});}this.clearAudio();};
 ArcadeGame.prototype.getJoinCredits=function(){
  return this.loaded ? window.KaratblzMidJoin.credits(this) : 0;
 };
 ArcadeGame.prototype.pulsePaidCoin=function(){
  this.paidCoinActive=true;
  this.updateInput(this.keypad.currentDown);
  clearTimeout(this.paidCoinTimer);
  var game=this;
  this.paidCoinTimer=setTimeout(function(){
   game.paidCoinActive=false;
   game.updateInput(game.keypad.currentDown);
  },120);
 };
 ArcadeGame.prototype.updateInput=function(down){if(!this.loaded)return;var pad=0;
  if(!(down&64))pad|=1;
  if(!(down&128))pad|=2;
  if(!(down&32))pad|=4;
  if(!(down&16))pad|=8;
  if(!(down&1))pad|=16;
  if(!(down&2))pad|=32;
  if(!(down&8))pad|=128;
  var horizontal=pad&12;
  if(horizontal===4||horizontal===8)this.forward=horizontal;
  if(this.technique){
   var age=this.technique.age;
   // Start Jump first, then add the direction on the next frame.
   var motion=age<0?0:age===0?32:this.technique.forward|32;
   pad=(pad&~44)|motion;
  }
  this.core._buttons(0,pad,this.paidCoinActive?1:0);};
 ArcadeGame.prototype.triggerTechnique=function(){
  if(!this.loaded||this.paused||this.technique)return false;
  var chordKeys=(this.forward===8?16:32)|2;
  this.technique={forward:this.forward,age:(this.keypad.currentDown&chordKeys)===chordKeys?0:-1};
  this.updateInput(this.keypad.currentDown);
  if(this.onTechniqueState)this.onTechniqueState(true);
  return true;
 };
 ArcadeGame.prototype.cancelTechnique=function(){
  if(!this.technique)return;
  this.technique=null;
  this.updateInput(this.keypad.currentDown);
  if(this.onTechniqueState)this.onTechniqueState(false);
 };

 ArcadeGame.prototype.clearAudio=function(){this.sound.read=this.sound.write=0;this.sound.phase=0;};
 ArcadeGame.prototype.present=function(){
  // The visible renderer reads the fixed native heap directly and rotates while scaling.
  // No intermediate game canvas or extra full-frame pixel copy is used.
  if(window.presentArcadePixels)window.presentArcadePixels(this.image);this.video.drawCallback();
 };
 ArcadeGame.prototype.advanceFrame=function(){
  if(!this.loaded)return;var m=this.core;if(this.companion)this.companion.tick();var result;try{result=m._stepcore();}finally{if(this.companion)this.companion.afterStep();}if(result!==0)throw new Error('Karate Blazers运行中断');this.frame++;if(this.technique){this.technique.age++;if(this.technique.age===2)this.cancelTechnique();else this.updateInput(this.keypad.currentDown);}this.captureLeaderboardScore();
  if(this.audio.masterEnable&&!this.paused){var at=m._audiobuffer()>>1,count=m._audiolength(),s=this.sound;if(s.write-s.read>RATE*.22)this.clearAudio();for(var i=0;i<count;i++){var p=s.write++&32767;s.left[p]=m.HEAP16[at+i*2]/32768;s.right[p]=m.HEAP16[at+i*2+1]/32768;}}
  if(this.frame%(this.video.skipEvery||1)===0)this.present();
 };
 ArcadeGame.prototype.pause=function(){this.paused=true;if(this.companion)this.companion.release();this.cancelTechnique();clearTimeout(this.timer);this.timer=0;this.deadline=0;this.clearAudio();this.keypad.currentDown=1023;};
 ArcadeGame.prototype.runStable=function(){
  if(!this.loaded||!this.paused)return;this.paused=false;this.deadline=performance.now();var self=this;this.clearAudio();
  function tick(){if(self.paused)return;try{for(var i=0;i<self.speedMultiplier;i++)self.advanceFrame();}catch(error){self.pause();self.logger(1,error.message||String(error));return;}self.deadline+=1000/FPS;var now=performance.now();if(now-self.deadline>60)self.deadline=now;self.timer=setTimeout(tick,Math.max(0,self.deadline-now));}tick();
 };
 ArcadeGame.prototype.freeze=function(){if(!this.loaded)throw new Error('游戏尚未准备好');var m=this.core,len=m._savestate();if(len!==this.coreStateLength)throw new Error('存档结构不一致');var data=m.HEAPU8.slice(m._statebuffer(),m._statebuffer()+len);if(this.companion)this.companion.cleanSave(data);return {arcadeFormat:2,gameId:'karatblz',playerSavePolicy:'solo-v1',cpu:{native:data.buffer,frame:this.frame},mmu:{arcade:'KARATBLZ-FBNEO-JS'},video:{format:2},coreVersion:'karatblz-fbneo-js-1',romCrcs:window.ARCADE_ROM_LAYOUT.map(function(r){return r.crc;})};};
 ArcadeGame.prototype.defrost=function(state){
  if(!state||state.arcadeFormat!==2||state.gameId!=='karatblz'||state.coreVersion!=='karatblz-fbneo-js-1'||!state.cpu||!(state.cpu.native instanceof ArrayBuffer)||state.cpu.native.byteLength!==this.coreStateLength)throw new Error('存档不适用于此版本Karate Blazers');
  var crcs=window.ARCADE_ROM_LAYOUT.map(function(r){return r.crc;});if(JSON.stringify(state.romCrcs)!==JSON.stringify(crcs))throw new Error('存档 ROM 版本不匹配');
  var m=this.core;this.cancelTechnique();this.forward=8;this.keypad.currentDown=1023;this.clearAudio();var data=new Uint8Array(state.cpu.native.slice(0));m.HEAPU8.set(data,m._statebuffer());if(m._loadstate(state.cpu.native.byteLength)!==0)throw new Error('存档结构校验失败');this.frame=Number(state.cpu.frame)||0;this.deadline=0;if(this.companion)this.companion.reset();this.rebaseRankScore();this.present();
 };
 ArcadeGame.prototype.rankRam=function(){
  return new DataView(this.core.HEAPU8.buffer,this.core._mainram(),0x10300);
 };
 ArcadeGame.prototype.isLiveMatch=function(ram){
  if(!this.loaded)return false;
  ram=ram||this.rankRam();
  // 0x27b0 is the playable stage loop. The attract-mode loop uses 0x2b70.
  return ram.getUint16(0x10000,true)===0&&ram.getUint16(0x10002,true)===0x27b0;
 };
 ArcadeGame.prototype.playerStatus=function(player,ram){
  if(!this.loaded||player<1||player>4)return 0;
  ram=ram||this.rankRam();
  return ram.getUint16(0x100e2+(player-1)*0x80,true);
 };
 ArcadeGame.prototype.isPlayerActive=function(player,ram){
  return this.playerStatus(player,ram)===0x20;
 };
 ArcadeGame.prototype.nativeRankScore=function(ram){
  return ram.getUint16(0x100dc,true)*65536+ram.getUint16(0x100de,true);
 };
 ArcadeGame.prototype.rebaseRankScore=function(){
  this.rankScoreBase=this.nativeRankScore(this.rankRam());
  this.rankLastRaw=this.rankScoreBase;
  if(window.karatblzPlayerIdentity)window.karatblzPlayerIdentity.reset();
 };
 ArcadeGame.prototype.captureLeaderboardScore=function(){
  var ram=this.rankRam();
  if(!this.isLiveMatch(ram)||!this.isPlayerActive(1,ram))return;
  var raw=this.nativeRankScore(ram);
  if(raw>99999999)return;
  if(raw<this.rankLastRaw)this.rankScoreBase=Math.min(raw,this.rankScoreBase);
  this.rankLastRaw=raw;
  this.rankBestScore=Math.max(this.rankBestScore,raw-this.rankScoreBase);
 };
 ArcadeGame.prototype.getLeaderboardSnapshot=function(){
  var ram=this.rankRam(),playing=this.isLiveMatch(ram)&&this.isPlayerActive(1,ram);
  return {scoreEligible:this.rankBestScore>0,playing:playing,score:this.rankBestScore};
 };

 window.ArcadeGame=ArcadeGame;
})();














