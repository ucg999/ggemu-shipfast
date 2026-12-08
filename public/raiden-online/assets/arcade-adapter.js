(function(){
 'use strict';
 var WIDTH=224,HEIGHT=256,RATE=22050,FPS=59.6;
 function crc(bytes){var v=-1;for(var i=0;i<bytes.length;i++){v^=bytes[i];for(var j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0);}return (v^-1)>>>0;}
 function ArcadeGame(){
  var self=this,down=1023;this.paused=true;this.loaded=false;this.frame=0;this.speedMultiplier=1;this.rankBestScore=0;this.timer=0;this.deadline=0;
  this.LOG_ERROR=1;this.logger=function(){};this.reportFPS=function(){};this.video={skipEvery:1,drawCallback:function(){}};this.mmu={cart:{code:'RAIDEN-FBNEO-JS'}};
  this.image={width:256,height:224,rotation:'ccw',data:new Uint8ClampedArray(WIDTH*HEIGHT*4)};
  this.keypad={eatInput:true,pollGamepads:function(){}};
  Object.defineProperty(this.keypad,'currentDown',{get:function(){return down;},set:function(v){down=window.raidenCoinInput?window.raidenCoinInput(v&1023):(v|4)&1023;self.updateInput(down);}});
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
  this.ready=createRaidenCore({printErr:function(message){console.warn(message);}}).then(function(core){self.core=core;return core;});
  this.companion=window.RaidenCompanion.create(this);
 }
 ArcadeGame.prototype.prepare=function(){return this.ready;};
 ArcadeGame.prototype.setLogger=function(fn){this.logger=fn;};
 ArcadeGame.prototype.setCanvasDirect=function(canvas){this.canvas=canvas;canvas.width=WIDTH;canvas.height=HEIGHT;};
 ArcadeGame.prototype.getFramePixels=function(){return this.image.data;};
 ArcadeGame.prototype.hasRom=function(){return this.loaded;};
 ArcadeGame.prototype.setRom=function(buffer){
  this.hasPaidStart=false;
  if(!this.core)throw new Error('雷电核心尚未准备好');var bytes=new Uint8Array(buffer),m=this.core;
  window.ARCADE_ROM_LAYOUT.forEach(function(entry,i){var data=bytes.subarray(entry.offset,entry.offset+entry.length);if(data.length!==entry.length||crc(data)!==entry.crc)throw new Error('游戏资源校验失败：'+entry.name);var at=m._malloc(data.length);if(!at)throw new Error('设备内存不足');m.HEAPU8.set(data,at);m._setrom(i,at);});
  var result=m._initcore();if(result!==0)throw new Error('雷电核心初始化失败：'+result);this.image.data=new Uint8ClampedArray(m.HEAPU8.buffer,m._framebuffer(),WIDTH*HEIGHT*4);this.loaded=true;this.coreStateLength=m._savestate();this.keypad.currentDown=1023;window.__arcadeGame=this;
  var self=this;window.__arcadeInfo=function(){return {runtimeVersion:'raiden-fbneo-js-test1',frame:self.frame,pc:m._debugcore(0),subPc:m._debugcore(1),paused:self.paused,sourceRom:'raiden.zip',width:WIDTH,height:HEIGHT,engine:'single-driver-pure-javascript',nativeWebAssembly:false};};return true;
 };
 ArcadeGame.prototype.pulsePaidCoin=function(){var self=this;this.paidCoinActive=true;this.updateInput(this.keypad.currentDown);clearTimeout(this.paidCoinTimer);this.paidCoinTimer=setTimeout(function(){self.paidCoinActive=false;self.updateInput(self.keypad.currentDown);},120);};
 ArcadeGame.prototype.updateInput=function(down){if(!this.loaded)return;if(this.paidCoinActive)down&=~4;var pad=0;if(!(down&64))pad|=1;if(!(down&128))pad|=2;if(!(down&32))pad|=4;if(!(down&16))pad|=8;if(!(down&1))pad|=16;if(!(down&2))pad|=32;if(!(down&8)){
   pad|=128;
   if(!this.hasPaidStart){
    var ram=this.core.HEAPU8,offset=this.core._ramview(0)+0x404;
    this.hasPaidStart=Boolean(ram[offset]||ram[offset+1]);
   }
  }this.core._buttons(0,pad,(down&4)?0:1);};
 ArcadeGame.prototype.getJoinCredits=function(){
  if(!this.loaded||!this.core)return 0;
  var m=this.core,offset=m._ramview(0)+0x404;
  return m.HEAPU8[offset]|m.HEAPU8[offset+1]<<8;
 };
 ArcadeGame.prototype.clearAudio=function(){this.sound.read=this.sound.write=0;this.sound.phase=0;};
 ArcadeGame.prototype.present=function(){
  // The visible renderer reads the fixed native heap directly and rotates while scaling.
  // No intermediate game canvas or extra full-frame pixel copy is used.
  if(window.presentArcadePixels)window.presentArcadePixels(this.image);this.video.drawCallback();
 };
 ArcadeGame.prototype.advanceFrame=function(){
  if(!this.loaded)return;var creditsBefore=this.getJoinCredits();this.companion.tick();var m=this.core,result;try{result=m._stepcore();}finally{this.companion.afterStep();}if(result!==0)throw new Error('雷电运行中断');this.frame++;this.captureLeaderboardScore();
  if(this.hasPaidStart&&this.getJoinCredits()<creditsBefore)window.dispatchEvent(new CustomEvent("raiden-credit-used"));
  if(this.audio.masterEnable&&!this.paused){var at=m._audiobuffer()>>1,count=m._audiolength(),s=this.sound;if(s.write-s.read>RATE*.22)this.clearAudio();for(var i=0;i<count;i++){var p=s.write++&32767;s.left[p]=m.HEAP16[at+i*2]/32768;s.right[p]=m.HEAP16[at+i*2+1]/32768;}}
  if(this.frame%(this.video.skipEvery||1)===0)this.present();
 };
 ArcadeGame.prototype.pause=function(){this.paused=true;clearTimeout(this.timer);this.timer=0;this.deadline=0;this.clearAudio();this.keypad.currentDown=1023;if(this.core)this.core._buttons(1,0,0);};
 ArcadeGame.prototype.runStable=function(){
  if(!this.loaded||!this.paused)return;this.paused=false;this.deadline=performance.now();var self=this;this.clearAudio();
  function tick(){if(self.paused)return;try{for(var i=0;i<self.speedMultiplier;i++)self.advanceFrame();}catch(error){self.pause();self.logger(1,error.message||String(error));return;}self.deadline+=1000/FPS;var now=performance.now();if(now-self.deadline>60)self.deadline=now;self.timer=setTimeout(tick,Math.max(0,self.deadline-now));}tick();
 };
 ArcadeGame.prototype.freeze=function(){if(!this.loaded)throw new Error('游戏尚未准备好');var m=this.core,len=m._savestate();if(len!==this.coreStateLength)throw new Error('存档结构不一致');var data=m.HEAPU8.slice(m._statebuffer(),m._statebuffer()+len);window.RaidenCompanion.clearSavedPlayer2(data);return {arcadeFormat:2,gameId:'raiden',playerSavePolicy:'1p-rejoin-v1',cpu:{native:data.buffer,frame:this.frame},mmu:{arcade:'RAIDEN-FBNEO-JS'},video:{format:2},coreVersion:'raiden-fbneo-js-2',romCrcs:window.ARCADE_ROM_LAYOUT.map(function(r){return r.crc;})};};
 ArcadeGame.prototype.defrost=function(state){
  this.hasPaidStart=false;
  if(!state||state.arcadeFormat!==2||state.gameId!=='raiden'||state.coreVersion!=='raiden-fbneo-js-2'||!state.cpu||!(state.cpu.native instanceof ArrayBuffer)||state.cpu.native.byteLength!==this.coreStateLength)throw new Error('存档不适用于此版本雷电');
  var crcs=window.ARCADE_ROM_LAYOUT.map(function(r){return r.crc;});if(JSON.stringify(state.romCrcs)!==JSON.stringify(crcs))throw new Error('存档 ROM 版本不匹配');
  var m=this.core;this.keypad.currentDown=1023;this.clearAudio();var data=new Uint8Array(state.cpu.native.slice(0));window.RaidenCompanion.clearSavedPlayer2(data);m.HEAPU8.set(data,m._statebuffer());if(m._loadstate(state.cpu.native.byteLength)!==0)throw new Error('存档结构校验失败');this.frame=Number(state.cpu.frame)||0;this.deadline=0;this.companion.reset();this.present();
 };
 ArcadeGame.prototype.setCompanionMode=function(mode){return this.companion.setMode(mode);};ArcadeGame.prototype.getCompanionMode=function(){return this.companion.mode;};ArcadeGame.prototype.hasCompanion=function(){return this.companion.mode!=='off';};ArcadeGame.prototype.setCompanion=function(enabled){return this.companion.setMode(enabled?'random':'off')!=='off';};
 ArcadeGame.prototype.captureLeaderboardScore=function(){
  if(!this.loaded||!this.core)return;
  var m=this.core,r=m._ramview(0),h=m.HEAPU8;
  if((h[r+0x40a]|h[r+0x40b]<<8)!==0)return;
  var score=(h[r+0xba1]|h[r+0xba2]<<8)+(h[r+0xba3]|h[r+0xba4]<<8)*65536;
  if(score<=99999999&&score>(this.rankBestScore||0))this.rankBestScore=score;
 };
 ArcadeGame.prototype.getLeaderboardSnapshot=function(){
  if(!this.loaded||!this.core)return {scoreEligible:false,playing:false,score:null};
  var m=this.core,r=m._ramview(0),h=m.HEAPU8;
  function word(at){return h[r+at]|h[r+at+1]<<8;}
  // World ROM F29C7/F29D1: mode 40A==0 enables real scoring; the
  // 32-bit score is BA1/BA3 + player*26. F25EC renders this same value.
  var realGame=word(0x40a)===0,p1=word(0xb83)===1,phase=word(0x406),score=word(0xba1)+word(0xba3)*65536;
  var valid=score<=99999999;
  // Keep the last real peak even if game-over returns to the attract screen
  // between two 1Hz statistics samples. This value is never restored from a card.
  if(realGame&&valid&&score>(this.rankBestScore||0))this.rankBestScore=score;
  var peak=this.rankBestScore||0;
  return {scoreEligible:peak>0||realGame&&valid&&p1,playing:realGame&&valid&&p1&&h[r+0x11ba]!==0&&(phase===1||phase===2),score:realGame&&valid?Math.max(score,peak):peak>0?peak:null};
 };
 window.ARCADE_RANKING_PENDING=false;
 window.ArcadeGame=ArcadeGame;
})();
