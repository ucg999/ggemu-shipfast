(function () {
  'use strict';
  var keyMap = {0:'p1:4',1:'p1:5',2:'sys:0',3:'sys:4',4:'p1:0',5:'p1:1',6:'p1:3',7:'p1:2'};
  var readonly = ['rom','okiRom','oprom','samples','profile','timing','spec'];
  function capture(value, seen, key) {
    if (readonly.indexOf(key)>=0 || typeof value==='function' || value===undefined) return undefined;
    if (!value || typeof value!=='object') return value;
    if (seen.has(value)) return undefined;
    seen.add(value);
    if (ArrayBuffer.isView(value)) return {view:value.constructor.name,bytes:value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength)};
    if (value instanceof ArrayBuffer) return {view:'ArrayBuffer',bytes:value.slice(0)};
    var out=Array.isArray(value)?[]:{};
    Object.keys(value).forEach(function(k){var v=capture(value[k],seen,k);if(v!==undefined)out[k]=v;});
    return out;
  }
  function restore(target, saved, depth) {
    if (!saved || typeof saved!=='object' || depth>15) throw new Error('存档结构不正确');
    if (saved.view) {
      if (!ArrayBuffer.isView(target) || target.constructor.name!==saved.view || !(saved.bytes instanceof ArrayBuffer) || target.byteLength!==saved.bytes.byteLength) throw new Error('存档数据长度不匹配');
      new Uint8Array(target.buffer,target.byteOffset,target.byteLength).set(new Uint8Array(saved.bytes));return;
    }
    Object.keys(saved).forEach(function(k){
      if(k==='__proto__'||k==='prototype'||k==='constructor'||readonly.indexOf(k)>=0)throw new Error('存档含不支持的字段');
      var value=saved[k];
      if(value && typeof value==='object') {
        if(!target[k] || typeof target[k]!=='object')throw new Error('存档组件不匹配：'+k);
        restore(target[k],value,depth+1);
      } else if(typeof value==='number'||typeof value==='boolean'||typeof value==='string'||value===null)target[k]=value;
      else throw new Error('存档字段不正确');
    });
  }
  // Per-game verified native player table; only inactive actor header is reset.
  // Preserve all 1P bytes, world state and each slot's credit/life bookkeeping.
  function clearTeamBodies(work,human){
    if(!(work instanceof Uint8Array)||work.length!==65536)return;
    if(work[0x8628]===0&&!(work[0x807f]&2))return;
    for(var slot=1;slot<=2;slot++)if(slot!==human){var at=34152+(slot-1)*192;work[at]=0;work[at+1]=0;work[at+2]=0;work[at+3]=0;}
    work[0x807f]&=1;
    // Native P2 controller initialization at ROM 15D4E/15FC6.
    work.fill(0,0x1244,0x1284);work[0x1244]=1;work[0x1247]=2;
  }
  function ArcadeGame() {
    var self=this;this.paused=true;this.speedMultiplier=1;this.loaded=false;this.timer=0;this.deadline=0;
    this.video={skipEvery:1,drawCallback:function(){}};this.LOG_ERROR=1;this.reportFPS=function(){};this.logger=function(){};
    this.mmu={cart:{code:'FFIGHT-CPS1'}};
    var down=1023;this.keypad={eatInput:true,pollGamepads:function(){}};
    Object.defineProperty(this.keypad,'currentDown',{get:function(){return down;},set:function(value){down=window.raidenCoinInput(value&1023);Object.keys(keyMap).forEach(function(k){setInputToken(keyMap[k],Number(k)===2?!!self.paidCoinActive:!(down&(1<<k)));});}});
    try {if(!audioEngine)audioEngine=new CPSAudioEngine();}catch(error){console.warn('设备未提供声音上下文',error);}
    var enabled=true;this.audio={baseVolume:.75};
    Object.defineProperties(this.audio,{
      context:{get:function(){return audioEngine&&audioEngine.ctx;}},
      jsAudio:{get:function(){return audioEngine&&audioEngine.gain;}},
      enabled:{get:function(){return !!audioEngine;}},
      masterEnable:{get:function(){return enabled;},set:function(v){enabled=!!v;if(audioEngine){audioEngine.gain.gain.value=enabled ? 0.75*(window.UcgAudioMix?.gameLevel??.35) : 0;audioEngine.enabled=enabled&&!self.paused;}}}
    });
  }
  ArcadeGame.prototype.pulsePaidCoin=function(){
    var game=this;
    this.paidCoinActive=true;
    this.keypad.currentDown=this.keypad.currentDown;
    clearTimeout(this.paidCoinTimer);
    this.paidCoinTimer=setTimeout(function(){
      game.paidCoinActive=false;
      game.keypad.currentDown=game.keypad.currentDown;
    },120);
  };
  ArcadeGame.prototype.getJoinCredits=function(){
    if(!machine)return 0;
    var value=machine.bus.read8(16744525);
    return (value>>>4)*10+(value&15);
  };
  ArcadeGame.prototype.setJoinCredits=function(count){
    machine.bus.write8(16744525,((Math.floor(count/10)<<4)|(count%10)));
  };
  ArcadeGame.prototype.websitePlayers=function(){
    if(!machine||!this.getLeaderboardSnapshot().playing)return [];
    return window.ARCADE_COMPANION.websiteSlots(machine);
  };
  ArcadeGame.prototype.queueAiCompanionCoin=function(player){if(!machine||!this.loaded)return false;var api=window.ARCADE_COMPANION;if(api.queueCoin)return api.queueCoin(machine,player);this.pulsePaidCoin();return true;};
  ArcadeGame.prototype.setLogger=function(fn){this.logger=fn;};
  ArcadeGame.prototype.setCanvasDirect=function(canvas){this.canvas=canvas;this.context=null;};
  ArcadeGame.prototype.getFramePixels=function(){return screenImage?screenImage.data:new Uint8ClampedArray(384*256*4);};
  ArcadeGame.prototype.getLeaderboardSnapshot=function(){
    if(!machine)return {playing:false,score:null};var b=machine.bus;var a=0xff8568,scoreAt=a+0x84,paid=b.read8(0xff8082)===1;var score=0;
    for(var i=0;i<4;i++){var value=b.read8(scoreAt+i),hi=value>>>4,lo=value&15;if(hi>9||lo>9)return {playing:false,score:null};score=score*100+hi*10+lo;}
    return {scoreEligible:paid,playing:paid&&b.read8(a)===1&&b.read16(a+24)>0,score:score};
  };
  ArcadeGame.prototype.hasRom=function(){return this.loaded;};
  ArcadeGame.prototype.setRom=function(buffer){
    var bytes=new Uint8Array(buffer);
    pkg=window.ARCADE_ROM_LAYOUT.map(function(entry){var data=bytes.slice(entry.offset,entry.offset+entry.length),crc=crc32(data);if(data.length!==entry.length||crc!==entry.crc)throw new Error('游戏资源校验失败：'+entry.name);return {name:entry.name,data:data,crc:crc,calc:crc,usize:data.length,sourceZip:'ffight.7z'};});
    currentZipName='ffight.zip';spec=detect(currentZipName);if(!spec)throw new Error('未识别快打旋风 ROM');
    regions.main=buildMain(spec);regions.gfx=buildGfx(spec);var sound=buildSound(spec);regions.z80=sound.z80;regions.oki=sound.oki;
    buildRuntime();if(!machine)throw new Error('街机核心初始化失败');this.loaded=true;
    window.__arcadeGame=this;window.__arcadeInfo=function(){return {runtimeVersion:'ffight-arcade-minitool-1.0',sourceRom:'ffight.7z',companionEnabled:!!(machine.companionState&&machine.companionState.enabled),spec:spec,frame:machine.bus.frame,pc:machine.cpu.PC,halted:machine.cpu.halted,reason:machine.cpu.reason,input:machine.bus.in1,system:machine.bus.system8,soundWrites:machine.bus.soundWrites};};return true;
  };
  ArcadeGame.prototype.pause=function(){this.paused=true;if(this.timer)clearTimeout(this.timer);this.timer=0;this.deadline=0;if(audioEngine)audioEngine.enabled=false;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);};
  ArcadeGame.prototype.setCompanion=function(enabled){return !!(window.ARCADE_COMPANION&&window.ARCADE_COMPANION.setEnabled(machine,enabled));};
  ArcadeGame.prototype.recoverCompanions=function(){return window.ARCADE_COMPANION.followLeader(machine);};
  ArcadeGame.prototype.hasCompanion=function(){return !!(machine&&machine.companionState&&machine.companionState.enabled);};
  ArcadeGame.prototype.setCompanionMode=function(mode){return window.ARCADE_COMPANION?window.ARCADE_COMPANION.setMode(machine,mode):'off';};
  ArcadeGame.prototype.getCompanionMode=function(){var s=machine&&machine.companionState;return !s||!s.enabled?'off':(s.joinMode==='immediate'?'immediate':'random');};
  ArcadeGame.prototype.advanceFrame=function(){
    if(!machine)return;runOneFrame();if(machine.cpu.halted)throw new Error(machine.cpu.reason||'街机核心停止');
    if(machine.bus.frame%(this.video.skipEvery||1)===0){renderCPS();this.video.drawCallback();}
  };
  ArcadeGame.prototype.runStable=function(){
    if(!this.paused||!this.loaded)return;this.paused=false;this.deadline=performance.now();if(audioEngine)audioEngine.enabled=this.audio.masterEnable;
    var self=this;
    function tick(){if(self.paused)return;try{for(var i=0;i<self.speedMultiplier;i++)self.advanceFrame();}catch(error){self.pause();self.logger(1,error.message);return;}self.deadline+=1000/CPS_FPS;var now=performance.now();if(now-self.deadline>60)self.deadline=now;self.timer=setTimeout(tick,Math.max(0,self.deadline-now));}
    tick();
  };
  ArcadeGame.prototype.freeze=function(){
    if(!machine)throw new Error('游戏尚未准备好');
    var state={cpu:capture(machine,new Set(),''),mmu:{arcade:'FFIGHT-CPS1'},video:{format:1},arcadeFormat:1,gameId:'ffight'};
    // Optional top-level metadata is ignored by earlier player versions. Keep
    // the CPU component schema unchanged so their cards can still be loaded.
    state.humanSlot=this.getHumanSlot?this.getHumanSlot():1;
    clearTeamBodies(new Uint8Array(state.cpu.bus.work.bytes),state.humanSlot);
    state.playerSavePolicy='1p-rejoin-v1';return state;
  };
  ArcadeGame.prototype.defrost=function(state,keepTeam){
    if(!state||state.arcadeFormat!==1||state.gameId!=='ffight'||!state.cpu||!state.mmu||state.mmu.arcade!=='FFIGHT-CPS1')throw new Error('存档不适用于此街机游戏');
    var modes=[];for(var p=2;p<=2;p++)modes.push(this.getCompanionMode(p));
    var human=state.humanSlot||(state.companion&&state.companion.humanSlot)||1;
    if(!Number.isInteger(human)||human<1||human>2)throw new Error('存档角色标识不正确');
    var previous=machine;buildRuntime();try{
      var cpuState=Object.assign({},state.cpu);delete cpuState.companionState;
      restore(machine,cpuState,0);if(!keepTeam)clearTeamBodies(machine.bus.work,human);
      machine.companionState=window.ARCADE_COMPANION.makeState();machine.companionState.humanSlot=human;
      for(var p=2;p<=2;p++)this.setCompanionMode(modes[p-2],p);
    }catch(error){machine=previous;if(audioEngine)audioEngine.bind(previous.soundBus);throw error;}
    // Earlier local test saves predate the four-operator FM module. Retain
    // their game progress and reconstruct the sound voice from saved registers.
    if(machine.soundBus&&state.cpu.soundBus&&!state.cpu.soundBus.fm){
      var sb=machine.soundBus;for(var r=0;r<256;r++)if(r!==8){sb.fm.addr=r;sb.fm.write(sb.ymRegs[r]);}
      for(var ch=0;ch<8;ch++){sb.fm.addr=8;sb.fm.write(ch|(sb.ymKey[ch]?0x78:0));}
    }
    if(machine.soundBus&&machine.soundBus.clearPcm){
      var soundBus=machine.soundBus;soundBus.clearPcm();
      // Old saves have no clock cursor: start at restored Z80 time, not zero.
      if(!Object.prototype.hasOwnProperty.call(state.cpu.soundBus,'pcmCycle')){soundBus.pcmCycle=machine.z80.cycles;soundBus.pcmFraction=0;}
      soundBus.pcmRate=audioEngine&&audioEngine.ctx?audioEngine.ctx.sampleRate:48000;
    }
    tileCache.clear();screenImage=null;screen32=null;screenPalette32=null;cpsPriorityMask=null;this.deadline=0;
    if(machine.companionState&&(!state.companion||state.companion.policyVersion!==2)){machine.companionState.joinRequested=false;machine.companionState.joinAt=-1;machine.companionState.joinDue=-1;}
    if(machine.companionState)machine.companionState.policyVersion=2;
    this.keypad.currentDown=1023;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);renderCPS();this.video.drawCallback();if(audioEngine)audioEngine.bind(machine.soundBus);
  };
  function decodeJoinScene(encoded) {
    var PNG=window.png.PNG;
    var Bytes=new PNG({width:1,height:1}).data.constructor;
    var pixels=PNG.sync.read(Bytes.from(encoded,'base64'),{checkCRC:true}).data;
    var length=pixels.readUInt32LE(0);
    if(!length||length>2000000||length+4>pixels.length) throw new Error('场景数据校验失败');
    return JSON.parse(pixels.slice(4,length+4).toString('utf8'),function(_,value){
      return value&&Array.isArray(value._ab)?Uint8Array.from(value._ab).buffer:value;
    });
  }
  ArcadeGame.prototype.restoreJoinScene=function(scene){
    this.defrost(decodeJoinScene(scene.png),true);
    if(machine.bus.read8(0xff80be)!==scene.stage-1 || this.websitePlayers().join(",")!=="1,2")
      throw new Error('关卡尚未准备好');
    this.setCompanionMode("random");
  };
  window.ArcadeGame=ArcadeGame;
})();
