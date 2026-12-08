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
    for(var slot=1;slot<=3;slot++)if(slot!==human){var at=43932+(slot-1)*288;var horse=(work[at+60]<<8)|work[at+61];
      if((horse===0xe1fc||horse===0xe2bc)&&((work[horse+60]<<8)|work[horse+61])===at){work[horse+12]=0;work[horse+60]=0;work[horse+61]=0;work[at+60]=0;work[at+61]=0;work[at+92]=0;}
      work[at]=0;work[at+1]=0;work[at+2]=0;work[at+3]=0;work[at+254]=0;work[at+255]=0;}
    if(work[0xa4a5]){work[0xa4a5]&=1<<(human-1);work[0xa4b2]=work[0xa4a5]?1:0;}
  }
  function ArcadeGame() {
    var self=this;this.paused=true;this.speedMultiplier=1;this.loaded=false;this.humanSlot=1;this.timer=0;this.deadline=0;
    this.video={skipEvery:1,drawCallback:function(){}};this.LOG_ERROR=1;this.reportFPS=function(){};this.logger=function(){};
    this.mmu={cart:{code:'KNIGHTS-CPS1'}};
    this.waitingCoins=0;this.startAfterCoin=-1;this.humanStartPending=false;
    var down=1023,coinHeld=false;this.keypad={eatInput:true,pollGamepads:function(){}};
    Object.defineProperty(this.keypad,'currentDown',{get:function(){return down;},set:function(value){
      var startPressed=(down&8)&&!(value&8);
      down=window.raidenCoinInput(value&1023);if(!machine)return;var api=window.ARCADE_COMPANION,slot=api.humanSlot(machine),pad=0;
      if(!(down&1))pad|=16;if(!(down&2))pad|=32;if(!(down&16))pad|=1;if(!(down&32))pad|=2;if(!(down&64))pad|=8;if(!(down&128))pad|=4;
      if(startPressed&&self.waitingCoins&&!self.paidCoinActive&&!self.humanStartPending&&!self.getLeaderboardSnapshot().playing){
        self.waitingCoins--;self.humanStartPending=true;self.startAfterCoin=machine.bus.frame+12;self.deliverNativeCoin();
      }
      api.applySlot(machine,slot,pad,!(down&8)&&self.startAfterCoin<0);
      var pressed=!!self.paidCoinActive;if(pressed&&!coinHeld&&!window.UcgCompanionGate)for(var p=2;p<=3;p++)api.queueCoin(machine,p);
      api.coinSlot(machine,slot,pressed);coinHeld=pressed;
    }});
    try {if(!audioEngine)audioEngine=new CPSAudioEngine();}catch(error){console.warn('设备未提供声音上下文',error);}
    var enabled=true;this.audio={baseVolume:.75};
    Object.defineProperties(this.audio,{
      context:{get:function(){return audioEngine&&audioEngine.ctx;}},
      jsAudio:{get:function(){return audioEngine&&audioEngine.gain;}},
      enabled:{get:function(){return !!audioEngine;}},
      masterEnable:{get:function(){return enabled;},set:function(v){enabled=!!v;if(audioEngine){audioEngine.gain.gain.value=enabled ? 0.75*(window.UcgAudioMix?.gameLevel??.35) : 0;audioEngine.enabled=enabled&&!self.paused;}}}
    });
  }
  ArcadeGame.prototype.setHumanCharacter=function(slot){if(this.loaded)throw new Error('请重新进入游戏后选人');if([1,2,3,4].indexOf(slot)<0)throw new Error('角色无效');this.humanSlot=slot;};
  ArcadeGame.prototype.getHumanSlot=function(){return machine?window.ARCADE_COMPANION.humanSlot(machine):this.humanSlot;};
  ArcadeGame.prototype.getCompanionSlot=function(player){return window.ARCADE_COMPANION.physicalSlot(machine,player);};
  ArcadeGame.prototype.pulsePaidCoin=function(){
    // This ROM clears the 1P credit bank in its native stage initializer.
    // Keep extra purchased credits outside that bank until a player uses one.
    this.waitingCoins++;
  };
  ArcadeGame.prototype.getMidJoinCredits=function(){return this.waitingCoins+this.getJoinCredits();};
  ArcadeGame.prototype.deliverNativeCoin=function(){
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
    var value=machine.bus.read8(16753744);
    return (value>>>4)*10+(value&15);
  };
  ArcadeGame.prototype.setJoinCredits=function(count){
    machine.bus.write8(16753744,((Math.floor(count/10)<<4)|(count%10)));
  };
  ArcadeGame.prototype.websitePlayers=function(){
    if(!machine||!this.getLeaderboardSnapshot().playing)return [];
    return window.ARCADE_COMPANION.websiteSlots(machine);
  };
  ArcadeGame.prototype.queueAiCompanionCoin=function(player){if(!machine||!this.loaded)return false;var api=window.ARCADE_COMPANION;if(api.queueCoin)return api.queueCoin(machine,player);this.pulsePaidCoin();return true;};
  // Move one already-paid outer credit into the selected native player port.
  ArcadeGame.prototype.getCompanionCreditMode=function(){return 'transfer';};
  ArcadeGame.prototype.reserveCompanionCredit=function(player){
    if(!this.loaded||!this.getLeaderboardSnapshot().playing||!window.ARCADE_COMPANION.queueCoin)return false;
    var waiting=this.waitingCoins>0,credits=this.getJoinCredits();if(!waiting&&credits<1)return false;
    this.setCompanionMode('immediate',player);
    if(waiting)this.waitingCoins--;else this.setJoinCredits(credits-1);
    try{if(window.ARCADE_COMPANION.queueCoin(machine,player))return true;}catch(error){if(waiting)this.waitingCoins++;else this.setJoinCredits(credits);throw error;}
    if(waiting)this.waitingCoins++;else this.setJoinCredits(credits);return false;
  };
  ArcadeGame.prototype.setLogger=function(fn){this.logger=fn;};
  ArcadeGame.prototype.setCanvasDirect=function(canvas){this.canvas=canvas;this.context=null;};
  ArcadeGame.prototype.getFramePixels=function(){return screenImage?screenImage.data:new Uint8ClampedArray(384*256*4);};
  ArcadeGame.prototype.getLeaderboardSnapshot=function(){
    if(!machine)return {playing:false,score:null};var b=machine.bus;var a=0xffab9c,scoreAt=a+0xf0,paid=b.read8(0xffa4ab)===1&&b.read8(0xffa4aa)===1;var score=0;
    for(var i=0;i<4;i++){var value=b.read8(scoreAt+i),hi=value>>>4,lo=value&15;if(hi>9||lo>9)return {playing:false,score:null};score=score*100+hi*10+lo;}
    return {scoreEligible:paid,playing:paid&&!!(b.read8(a)&3)&&b.read16(a+8)>0,score:score};
  };
  ArcadeGame.prototype.hasRom=function(){return this.loaded;};
  ArcadeGame.prototype.setRom=function(buffer){
    var bytes=new Uint8Array(buffer);
    pkg=window.ARCADE_ROM_LAYOUT.map(function(entry){var data=bytes.slice(entry.offset,entry.offset+entry.length),crc=crc32(data);if(data.length!==entry.length||crc!==entry.crc)throw new Error('游戏资源校验失败：'+entry.name);return {name:entry.name,data:data,crc:crc,calc:crc,usize:data.length,sourceZip:'knights.zip'};});
    currentZipName='knights.zip';spec=detect(currentZipName);if(!spec)throw new Error('未识别圆桌骑士 ROM');
    regions.main=buildMain(spec);regions.gfx=buildGfx(spec);var sound=buildSound(spec);regions.z80=sound.z80;regions.oki=sound.oki;
    buildRuntime();if(!machine)throw new Error('街机核心初始化失败');machine.companionState.humanSlot=this.humanSlot;this.loaded=true;
    window.__arcadeGame=this;window.__arcadeInfo=function(){return {runtimeVersion:'knights-arcade-minitool-1.0',sourceRom:'knights.zip',companionEnabled:!!(machine.companionState&&machine.companionState.enabled),spec:spec,frame:machine.bus.frame,pc:machine.cpu.PC,halted:machine.cpu.halted,reason:machine.cpu.reason,input:machine.bus.in1,system:machine.bus.system8,soundWrites:machine.bus.soundWrites};};return true;
  };
  ArcadeGame.prototype.pause=function(){this.cancelGuard();this.paused=true;if(this.timer)clearTimeout(this.timer);this.timer=0;this.deadline=0;if(audioEngine)audioEngine.enabled=false;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);};
  ArcadeGame.prototype.recoverCompanions=function(){return window.ARCADE_COMPANION.recoverAll(machine);};
  ArcadeGame.prototype.setCompanion=function(enabled){return !!(window.ARCADE_COMPANION&&window.ARCADE_COMPANION.setEnabled(machine,enabled));};
  ArcadeGame.prototype.hasCompanion=function(){return !!(machine&&machine.companionState&&machine.companionState.enabled);};
  ArcadeGame.prototype.setCompanionMode=function(mode,player){return window.ARCADE_COMPANION?window.ARCADE_COMPANION.setMode(machine,mode,player):'off';};
  ArcadeGame.prototype.getCompanionMode=function(player){var s=window.ARCADE_COMPANION&&window.ARCADE_COMPANION.getBot(machine,player||2);return !s||!s.enabled?'off':(s.joinMode==='immediate'?'immediate':'random');};
  ArcadeGame.prototype.cancelGuard=function(){this.guardHeld=false;this.guardAt=-1;this.guardUntil=-1;if(this.keypad)this.keypad.currentDown=this.keypad.currentDown;};
  ArcadeGame.prototype.setGuardHeld=function(on){if(!this.loaded||!machine)return;var f=machine.bus.frame;if(on){if(this.guardHeld)return;this.guardHeld=true;this.guardAt=f;this.guardUntil=-1;this.guardDirection=machine.bus.read8(0xffab9c+31)&32?-1:1;}else{this.guardHeld=false;this.guardUntil=Math.max(f,(this.guardAt||0)+10);}};
  ArcadeGame.prototype.advanceFrame=function(){
    if(!machine)return;
    if(this.startAfterCoin>=0){
      if(machine.bus.frame>=this.startAfterCoin)machine.bus.system8&=~16;
      if(machine.bus.frame>=this.startAfterCoin+8){machine.bus.system8|=16;this.startAfterCoin=-1;}
    }
    if(this.guardAt>=0&&(this.guardHeld||machine.bus.frame<this.guardUntil)){var phase=machine.bus.frame-this.guardAt,forward=this.guardDirection>0?1:2,back=this.guardDirection>0?2:1,pad=phase<2?forward:phase===2?0:phase===3?16:back|16;
      if(phase>=4&&machine.bus.read8(0xffab9c+3)===16&&!(this.keypad.currentDown&2))pad=back|32;
      window.ARCADE_COMPANION.applySlot(machine,1,pad,!(this.keypad.currentDown&8));
    }else if(this.guardAt>=0)this.cancelGuard();
    runOneFrame();if(this.humanStartPending&&this.getLeaderboardSnapshot().playing)this.humanStartPending=false;if(machine.cpu.halted)throw new Error(machine.cpu.reason||'街机核心停止');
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
    var state={cpu:capture(machine,new Set(),''),mmu:{arcade:'KNIGHTS-CPS1'},video:{format:1},arcadeFormat:1,gameId:'knights'};
    // Optional top-level metadata is ignored by earlier player versions. Keep
    // the CPU component schema unchanged so their cards can still be loaded.
    state.humanSlot=this.getHumanSlot?this.getHumanSlot():1;
    clearTeamBodies(new Uint8Array(state.cpu.bus.work.bytes),state.humanSlot);
    state.playerSavePolicy='1p-rejoin-v1';return state;
  };
  ArcadeGame.prototype.defrost=function(state,keepTeam){
    if(!state||state.arcadeFormat!==1||state.gameId!=='knights'||!state.cpu||!state.mmu||state.mmu.arcade!=='KNIGHTS-CPS1')throw new Error('存档不适用于此街机游戏');
    if(state.companion&&state.companion.humanSlot!==undefined&&[1,2,3,4].indexOf(state.companion.humanSlot)<0)throw new Error('存档角色标识不正确');
    var placeholder=state.companion&&(state.companion.policyVersion===1||(state.companion.players&&state.companion.players.length===3&&state.companion.players.every(function(s){return !s.enabled&&s.seed===undefined;})));
    var modes=[];for(var p=2;p<=3;p++)modes.push(this.getCompanionMode(p));
    var human=state.humanSlot||(state.companion&&state.companion.humanSlot)||1;
    if(!Number.isInteger(human)||human<1||human>3)throw new Error('存档角色标识不正确');
    var previous=machine;buildRuntime();try{
      var cpuState=Object.assign({},state.cpu);delete cpuState.companionState;
      restore(machine,cpuState,0);if(!keepTeam)clearTeamBodies(machine.bus.work,human);
      machine.companionState=window.ARCADE_COMPANION.makeState();machine.companionState.humanSlot=human;
      for(var p=2;p<=3;p++)this.setCompanionMode(modes[p-2],p);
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
    // Preserve old two-player DIP settings and game RAM; enable extra ports only in native four-player saves.
    if(placeholder)machine.companionState=window.ARCADE_COMPANION.makeState();
    if(machine.companionState){machine.companionState.policyVersion=2;machine.companionState.enabled=machine.companionState.players.some(function(s){return s.enabled;});}
    this.guardAt=-1;this.guardHeld=false;this.guardUntil=-1;this.humanSlot=window.ARCADE_COMPANION.humanSlot(machine);this.keypad.currentDown=1023;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);renderCPS();this.video.drawCallback();if(audioEngine)audioEngine.bind(machine.soundBus);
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
    if(machine.bus.read8(0xffa4c4)!==scene.stage-1 || this.websitePlayers().join(",")!=="1,2")
      throw new Error('关卡尚未准备好');
    this.setCompanionMode("random",2);
    for(var slot=1;slot<=3;slot++)window.ARCADE_COMPANION.coinSlot(machine,slot,false);
  };
  window.ArcadeGame=ArcadeGame;
})();
