window.ARCADE_COMPANION={makeState:function(){return {humanSlot:1,players:[{enabled:false},{enabled:false}]}},getBot:function(){return null},tick:function(){},release:function(){},humanSlot:function(){return 1},physicalSlot:function(m,p){return p},setMode:function(){return 'off'},recoverAll:function(){return {reset:0}},setEnabled:function(){return false}};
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
    for(var slot=1;slot<=3;slot++)if(slot!==human){var at=45684+(slot-1)*384;work[at]=0;work[at+1]=0;work[at+2]=0;work[at+3]=0;}
  }
  function ArcadeGame() {
    var self=this;this.paused=true;this.speedMultiplier=1;this.loaded=false;this.humanSlot=1;this.timer=0;this.deadline=0;this.techniqueAt=-1;
    this.video={skipEvery:1,drawCallback:function(){}};this.LOG_ERROR=1;this.reportFPS=function(){};this.logger=function(){};
    this.mmu={cart:{code:'SF2CEMTBD-CPS1'}};
    var down=4095,coinHeld=false;this.challengeArmed=false;this.challengeRun=null;this.keypad={eatInput:true,pollGamepads:function(){}};
    this.updateHumanInput=function(){if(!machine)return;var b=machine.bus;[[4,0],[5,1],[6,3],[7,2],[0,4],[8,5],[10,6]].forEach(function(pair){b.setP1(pair[1],!(down&(1<<pair[0])))});[[1,0],[9,1],[11,2]].forEach(function(pair){var bit=1<<pair[1];if(!(down&(1<<pair[0])))b.in2&=~bit;else b.in2|=bit});b.setSystem(0,!!self.paidCoinActive);b.setSystem(4,!(down&8));};
    Object.defineProperty(this.keypad,'currentDown',{get:function(){return down;},set:function(value){if((down&8)&&!(value&8)&&!self.challengeRun)self.challengeArmed=true;down=window.raidenCoinInput(value&4095);self.updateHumanInput();}});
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
  ArcadeGame.prototype.setLogger=function(fn){this.logger=fn;};
  ArcadeGame.prototype.setCanvasDirect=function(canvas){this.canvas=canvas;this.context=null;};
  ArcadeGame.prototype.getFramePixels=function(){return screenImage?screenImage.data:new Uint8ClampedArray(384*256*4);};
  // This exact SF2CE ROM adds/displays four-byte BCD at player+0x29A
  // (native 0054C4..00556A); A5=FF8000, 1P=FF83BE, score=FF8658.
  ArcadeGame.prototype.getNativeScore=function(){
    if(!machine)return null;var value=0;
    for(var i=0;i<4;i++){var byte=machine.bus.read8(0xff8658+i),hi=byte>>4,lo=byte&15;if(hi>9||lo>9)return null;value=value*100+hi*10+lo;}
    return value<=9999999?value:null;
  };
  // SF2CE native RAM: 8008 phase, 864E/894E round wins, 864F character.
  // Read-only observer: no game RAM edits or score synthesis.
  ArcadeGame.prototype.trackChallenge=function(){
    if(!machine)return;var b=machine.bus,phase=b.read16(0xff8008),wins=b.read8(0xff864e),loss=b.read8(0xff894e),character=b.read8(0xff864f),stage=b.read16(0xff89be);
    if(phase===10&&this.challengeArmed&&!this.challengeRun&&b.read8(0xff83bf)===1&&character<12){
      var initialScore=this.getNativeScore();
      this.challengeRun={character:character,wins:0,frames:0,lastWins:wins,settled:false,
        observedRound:false,scoreEligible:initialScore===0&&this.speedMultiplier===1,scoreBest:0,scorePending:null,scoreStable:0};this.challengeArmed=false;
    }
    var r=this.challengeRun;if(!r)return;
    if(this.speedMultiplier!==1||(b.dips8[1]&7)!==0)r.scoreEligible=false;
    var nativeScore=this.getNativeScore();
    if(nativeScore!==null&&b.read8(0xff83bf)===1){
      r.scoreStable=nativeScore===r.scorePending?r.scoreStable+1:1;r.scorePending=nativeScore;
      // Wait for two completed frames, so a BCD carry interrupted at VBlank
      // cannot be mistaken for a new score. Do not read the demo/high-score table.
      if(r.scoreEligible&&r.scoreStable>=2&&nativeScore>r.scoreBest){r.scoreBest=nativeScore;
        window.dispatchEvent(new CustomEvent('sf2-native-score',{detail:{character:r.character,points:nativeScore}}));
      }
    }
    var life1=b.read16(0xff83e8),life2=b.read16(0xff86e8);
    if(stage<12&&phase===10&&life1>0&&life1<0x8000&&life2>0&&life2<0x8000){r.frames++;r.observedRound=true;}
    // A complete native 2P defeat, not one round or a transient HUD value.
    // Only the next native match introduction can re-arm this match latch.
    if(phase===8&&wins===0&&loss===0){r.settled=false;r.observedRound=false;}
    if(stage<12&&phase===12&&wins===2&&loss<2&&r.observedRound&&!r.settled){r.wins++;r.settled=true;
      window.dispatchEvent(new CustomEvent('sf2-challenge-win',{detail:{character:r.character,wins:r.wins,seconds:Math.ceil(r.frames/CPS_FPS)}}));
    }
    r.lastWins=wins;
    // Phase 0 and a cleared actor header also occur BETWEEN opponents (18 -> 0).
    // Keep the run across these native transitions and bonus stages.
    if(loss===2||r.wins>=12){this.challengeRun=null;this.challengeArmed=false;}
  };
  Object.defineProperty(ArcadeGame.prototype,'coinsReady',{get:function(){return !!machine&&this.loaded&&machine.bus.frame>=240;}});
  ArcadeGame.prototype.pulsePaidCoin=function(){
    var game=this;this.paidCoinActive=true;this.updateHumanInput();
    clearTimeout(this.paidCoinTimer);
    this.paidCoinTimer=setTimeout(function(){game.paidCoinActive=false;game.updateHumanInput();},120);
  };
  // Native credit byte FF82D9: three real coin edges increment 0..3;
  // native 1P start consumes it, while FF82F1 remains the cumulative counter.
  ArcadeGame.prototype.getJoinCredits=function(){if(!machine)return 0;var value=machine.bus.read8(0xff82d9);return (value>>>4)*10+(value&15);};
  ArcadeGame.prototype.setJoinCredits=function(count){if(!machine||!Number.isInteger(count)||count<0||count>99)throw new Error('余币数无效');machine.bus.write8(0xff82d9,((Math.floor(count/10)<<4)|(count%10)));};
  // Native challenge observer excludes demos and is reset on state restoration.
  ArcadeGame.prototype.getLeaderboardSnapshot=function(){
    var active=!!(machine&&this.challengeRun&&machine.bus.read8(0xff83bf)===1);
    return {playing:active,scoreEligible:false,score:this.getNativeScore()||0};
  };
  // Same verified native life/win/phase fields used by trackChallenge above.
  // The second fighter is an opponent, never a controlled companion.
  ArcadeGame.prototype.getCompanionVoiceScene=function(){
    if(!machine)return null;var b=machine.bus,life=function(at){var n=b.read16(at);return n<0x8000?Math.min(1024,n):0;};
    return {playing:this.getLeaderboardSnapshot().playing,paused:this.paused,sound:this.audio.masterEnable,frame:b.frame,stage:b.read16(0xff89be),
      players:[{slot:1,hp:life(0xff83e8)}],opponent:{hp:life(0xff86e8)},enemies:null,
      round:{phase:b.read16(0xff8008),wins:b.read8(0xff864e),losses:b.read8(0xff894e)}};
  };
  ArcadeGame.prototype.getCompanionPresentation=function(p){var s=window.ARCADE_COMPANION.getBot(machine,p);return !s||!s.enabled?'disabled':this.isPlayerActive(p)?'joined':s.joinAt>=0?'connecting':'scheduled';};
  ArcadeGame.prototype.isPlayerActive=function(){return false;};
  ArcadeGame.prototype.captureMatch=function(){var state=this.freeze();state.cpu.bus.work.bytes=machine.bus.work.slice().buffer;return state;};
  ArcadeGame.prototype.hasRom=function(){return this.loaded;};
  ArcadeGame.prototype.setRom=function(buffer){
    var bytes=new Uint8Array(buffer);
    pkg=window.ARCADE_ROM_LAYOUT.map(function(entry){var data=bytes.slice(entry.offset,entry.offset+entry.length),crc=crc32(data);if(data.length!==entry.length||crc!==entry.crc)throw new Error('游戏资源校验失败：'+entry.name);return {name:entry.name,data:data,crc:crc,calc:crc,usize:data.length,sourceZip:'sf2ce.zip'};});
    currentZipName='sf2ce.zip';spec=detect(currentZipName);if(!spec)throw new Error('未识别街霸2冠军版 改版 ROM');
    regions.main=buildMain(spec);regions.gfx=buildGfx(spec);var sound=buildSound(spec);regions.z80=sound.z80;regions.oki=sound.oki;
    // This exact modified ROM corrupts MOVE.W #$0400,$003E(A6) at $0487BE.
    // The surrounding routine matches the parent revision at -12 bytes.
    // Restore the verified instruction; do not skip unknown CPU instructions.
    var repairAt=0x487be, expected=[0x4e,0x7c,0x04,0x00,0x14,0x3e];
    for(var ri=0;ri<expected.length;ri++)if(regions.main[repairAt+ri]!==expected[ri])throw new Error('本游戏专项修复签名不匹配，请使用对应ROM');
    regions.main[repairAt]=0x3d;regions.main[repairAt+4]=0x00;

    buildRuntime();if(!machine)throw new Error('街机核心初始化失败');machine.profile=machine.bus.profile;machine.bus.profile.in2Addr=54;machine.bus.dips8[1]=(machine.bus.dips8[1]&248);this.loaded=true;
    window.__arcadeGame=this;window.__arcadeInfo=function(){return {runtimeVersion:'sf2cemtbd-preview-1.2',sourceRom:'sf2ce.zip',companionEnabled:!!(machine.companionState&&machine.companionState.enabled),spec:spec,frame:machine.bus.frame,pc:machine.cpu.PC,halted:machine.cpu.halted,reason:machine.cpu.reason,input:machine.bus.in1,system:machine.bus.system8,soundWrites:machine.bus.soundWrites};};return true;
  };
  ArcadeGame.prototype.pause=function(){this.cancelTechnique();this.paused=true;if(this.timer)clearTimeout(this.timer);this.timer=0;this.deadline=0;if(audioEngine)audioEngine.enabled=false;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);};
  ArcadeGame.prototype.recoverCompanions=function(){return window.ARCADE_COMPANION.recoverAll(machine);};
  ArcadeGame.prototype.setCompanion=function(enabled){return !!(window.ARCADE_COMPANION&&window.ARCADE_COMPANION.setEnabled(machine,enabled));};
  ArcadeGame.prototype.hasCompanion=function(){return !!(machine&&machine.companionState&&machine.companionState.enabled);};
  ArcadeGame.prototype.setCompanionMode=function(mode,player){return window.ARCADE_COMPANION?window.ARCADE_COMPANION.setMode(machine,mode,player):'off';};
  ArcadeGame.prototype.getCompanionMode=function(player){var s=window.ARCADE_COMPANION&&window.ARCADE_COMPANION.getBot(machine,player||2);return !s||!s.enabled?'off':(s.joinMode==='immediate'?'immediate':'random');};
  ArcadeGame.prototype.startTechnique=function(){return false;};
  ArcadeGame.prototype.cancelTechnique=function(){this.techniqueAt=-1;this.updateHumanInput();};
  ArcadeGame.prototype.advanceFrame=function(){
    if(!machine)return;this.updateHumanInput();runOneFrame();this.trackChallenge();if(machine.cpu.halted)throw new Error(machine.cpu.reason||'街机核心停止');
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
    var state={cpu:capture(machine,new Set(),''),mmu:{arcade:'SF2CEMTBD-CPS1'},video:{format:1},arcadeFormat:1,gameId:'sf2cemtbd'};
    // Optional top-level metadata is ignored by earlier player versions. Keep
    // the CPU component schema unchanged so their cards can still be loaded.
    state.humanSlot=this.getHumanSlot?this.getHumanSlot():1;
    
    state.playerSavePolicy='1p-rejoin-v1';return state;
  };
  ArcadeGame.prototype.defrost=function(state){
    if(!state||state.arcadeFormat!==1||state.gameId!=='sf2cemtbd'||!state.cpu||!state.mmu||state.mmu.arcade!=='SF2CEMTBD-CPS1')throw new Error('存档不适用于此街机游戏');
    if(state.companion&&state.companion.humanSlot!==undefined&&[1,2,3,4].indexOf(state.companion.humanSlot)<0)throw new Error('存档角色标识不正确');
    this.challengeRun=null;this.challengeArmed=false;this.cancelTechnique();var modes=[];for(var p=2;p<=3;p++)modes.push(this.getCompanionMode(p));
    var human=state.humanSlot||(state.companion&&state.companion.humanSlot)||1;
    if(!Number.isInteger(human)||human<1||human>3)throw new Error('存档角色标识不正确');
    var previous=machine;buildRuntime();try{
      var cpuState=Object.assign({},state.cpu);delete cpuState.companionState;
      restore(machine,cpuState,0);machine.bus.profile.in2Addr=54;machine.bus.dips8[1]=(machine.bus.dips8[1]&248);
      machine.companionState=window.ARCADE_COMPANION.makeState();machine.companionState.humanSlot=human;
      for(var p=2;p<=3;p++)this.setCompanionMode(modes[p-2],p);
    }catch(error){machine=previous;if(audioEngine)audioEngine.bind(previous.soundBus);throw error;}
    // Earlier local test saves predate the four-operator FM module. Retain
    // their game progress and reconstruct the sound voice from saved registers.
    if(machine.soundBus&&machine.soundBus.fm&&state.cpu.soundBus&&!state.cpu.soundBus.fm){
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
    if(machine.companionState){machine.companionState.policyVersion=3;machine.companionState.enabled=machine.companionState.players.some(function(s){return s.enabled;});}
    this.humanSlot=window.ARCADE_COMPANION.humanSlot(machine);this.keypad.currentDown=4095;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);renderCPS();this.video.drawCallback();if(audioEngine)audioEngine.bind(machine.soundBus);
  };
  window.ArcadeGame=ArcadeGame;
})();
