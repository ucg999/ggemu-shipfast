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
    for(var slot=1;slot<=4;slot++)if(slot!==human){var at=43412+(slot-1)*256;work[at]=0;work[at+1]=0;work[at+2]=0;work[at+3]=0;work[at+234]=0;work[at+235]=0;
      var mask=~(1<<(slot-1));[0xa8b7,0xf82e,0xed64].forEach(function(a){work[a]&=mask;});
      var character=work[at+160];if(character<4&&character!==work[43412+(human-1)*256+160]){work[0xed5c+character]=0;work[0xed60+character]=0;}
    }
  }
  function ArcadeGame() {
    var self=this;this.paused=true;this.speedMultiplier=1;this.loaded=false;this.humanSlot=1;this.timer=0;this.deadline=0;
    this.video={skipEvery:1,drawCallback:function(){}};this.LOG_ERROR=1;this.reportFPS=function(){};this.logger=function(){};
    this.mmu={cart:{code:'CAPTCOMM-CPS1'}};
    this.waitingCoins=0;this.startAfterCoin=-1;
    var down=1023,coinHeld=false;this.keypad={eatInput:true,pollGamepads:function(){}};
    Object.defineProperty(this.keypad,'currentDown',{get:function(){return down;},set:function(value){
      var startPressed=(down&8)&&!(value&8);
      if(startPressed&&machine&&!self.getLeaderboardSnapshot().playing&&performance.now()>=(self.characterStartUntil||0)&&self.requestCharacterSelection){self.requestCharacterSelection();value=1023;startPressed=false;}
      down=window.raidenCoinInput(value&1023);if(!machine)return;var api=window.ARCADE_COMPANION,slot=api.humanSlot(machine),pad=0;
      if(!(down&1))pad|=16;if(!(down&2))pad|=32;if(!(down&16))pad|=1;if(!(down&32))pad|=2;if(!(down&64))pad|=8;if(!(down&128))pad|=4;
      if(startPressed&&self.waitingCoins&&!self.paidCoinActive&&!self.getLeaderboardSnapshot().playing){
        self.waitingCoins--;
        self.startAfterCoin=machine.bus.frame+12;
        self.deliverNativeCoin();
      }
      api.applySlot(machine,slot,pad,!(down&8)&&self.startAfterCoin<0);
      var pressed=!!self.paidCoinActive;if(pressed&&!coinHeld&&!window.UcgCompanionGate)for(var p=2;p<=4;p++)api.queueCoin(machine,p);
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
  ArcadeGame.prototype.setHumanCharacter=function(slot){if([1,2,3,4].indexOf(slot)<0)throw new Error('角色无效');if(this.loaded&&this.getLeaderboardSnapshot().playing)throw new Error('本局进行中，不能更换角色');if(machine&&this.loaded){window.ARCADE_COMPANION.release(machine);window.ARCADE_COMPANION.applySlot(machine,this.getHumanSlot(),0,false);machine.companionState.humanSlot=slot;}this.humanSlot=slot;this.keypad.currentDown=1023;};
  ArcadeGame.prototype.getHumanSlot=function(){return machine?window.ARCADE_COMPANION.humanSlot(machine):this.humanSlot;};
  ArcadeGame.prototype.getCompanionSlot=function(player){return window.ARCADE_COMPANION.physicalSlot(machine,player);};
  ArcadeGame.prototype.pulsePaidCoin=function(){
    if(this.getLeaderboardSnapshot().playing){this.deliverNativeCoin();return;}
    this.waitingCoins++;
    var status=document.getElementById("status");
    if(status){status.textContent="已投币，请选择开始或中途加入";status.style.display="block";}
  };
  ArcadeGame.prototype.getMidJoinCredits=function(){return this.waitingCoins+this.getJoinCredits();};
  ArcadeGame.prototype.finishMidJoin=function(nativeCredits){
    this.setJoinCredits(nativeCredits>0?nativeCredits-1:0);
    if(!nativeCredits)this.waitingCoins--;
  };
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
    var value=machine.bus.read8(16754768);
    return (value>>>4)*10+(value&15);
  };
  ArcadeGame.prototype.setJoinCredits=function(count){
    machine.bus.write8(16754768,((Math.floor(count/10)<<4)|(count%10)));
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
    if(!machine)return {playing:false,score:null};var b=machine.bus;var human=this.getHumanSlot(),a=0xffa994+(human-1)*256,scoreAt=a+0xe0,paid=b.read8(0xffa8ba)===1;var score=0;
    for(var i=0;i<4;i++){var value=b.read8(scoreAt+i),hi=value>>>4,lo=value&15;if(hi>9||lo>9)return {playing:false,score:null};score=score*100+hi*10+lo;}
    return {scoreEligible:paid,playing:paid&&b.read8(a)>0&&b.read8(a)<3&&b.read16(a+60)>0,score:score};
  };
  ArcadeGame.prototype.hasRom=function(){return this.loaded;};
  ArcadeGame.prototype.setRom=function(buffer){
    var bytes=new Uint8Array(buffer);
    pkg=window.ARCADE_ROM_LAYOUT.map(function(entry){var data=bytes.slice(entry.offset,entry.offset+entry.length),crc=crc32(data);if(data.length!==entry.length||crc!==entry.crc)throw new Error('游戏资源校验失败：'+entry.name);return {name:entry.name,data:data,crc:crc,calc:crc,usize:data.length,sourceZip:'captcomm.zip'};});
    currentZipName='captcomm.zip';spec=detect(currentZipName);if(!spec)throw new Error('未识别名将 ROM');
    regions.main=buildMain(spec);regions.gfx=buildGfx(spec);var sound=buildSound(spec);regions.z80=sound.z80;regions.oki=sound.oki;
    buildRuntime();if(!machine)throw new Error('街机核心初始化失败');machine.companionState.humanSlot=this.humanSlot;this.loaded=true;
    window.__arcadeGame=this;window.__arcadeInfo=function(){return {runtimeVersion:'captcomm-arcade-minitool-1.0',sourceRom:'captcomm.zip',companionEnabled:!!(machine.companionState&&machine.companionState.enabled),spec:spec,frame:machine.bus.frame,pc:machine.cpu.PC,halted:machine.cpu.halted,reason:machine.cpu.reason,input:machine.bus.in1,system:machine.bus.system8,soundWrites:machine.bus.soundWrites};};return true;
  };
  ArcadeGame.prototype.pause=function(){this.paused=true;if(this.timer)clearTimeout(this.timer);this.timer=0;this.deadline=0;if(audioEngine)audioEngine.enabled=false;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);};
  ArcadeGame.prototype.recoverCompanions=function(){return window.ARCADE_COMPANION.recoverAll(machine);};
  ArcadeGame.prototype.setCompanion=function(enabled){return !!(window.ARCADE_COMPANION&&window.ARCADE_COMPANION.setEnabled(machine,enabled));};
  ArcadeGame.prototype.hasCompanion=function(){return !!(machine&&machine.companionState&&machine.companionState.enabled);};
  ArcadeGame.prototype.setCompanionMode=function(mode,player){return window.ARCADE_COMPANION?window.ARCADE_COMPANION.setMode(machine,mode,player):'off';};
  ArcadeGame.prototype.getCompanionMode=function(player){var s=window.ARCADE_COMPANION&&window.ARCADE_COMPANION.getBot(machine,player||2);return !s||!s.enabled?'off':(s.joinMode==='immediate'?'immediate':'random');};
  ArcadeGame.prototype.advanceFrame=function(){
    if(!machine)return;
    if(this.startAfterCoin>=0){
      var bit=this.getHumanSlot()===1?16:32;
      if(this.getHumanSlot()<=2){
        if(machine.bus.frame>=this.startAfterCoin)machine.bus.system8&=~bit;
        if(machine.bus.frame>=this.startAfterCoin+8)machine.bus.system8|=bit;
      }else{
        var port=this.getHumanSlot()===3?"in2":"in3";
        if(machine.bus.frame>=this.startAfterCoin)machine.bus[port]&=~128;
        if(machine.bus.frame>=this.startAfterCoin+8)machine.bus[port]|=128;
      }
      if(machine.bus.frame>=this.startAfterCoin+8)this.startAfterCoin=-1;
    }
    runOneFrame();if(machine.cpu.halted)throw new Error(machine.cpu.reason||'街机核心停止');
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
    var state={cpu:capture(machine,new Set(),''),mmu:{arcade:'CAPTCOMM-CPS1'},video:{format:1},arcadeFormat:1,gameId:'captcomm'};
    // Optional top-level metadata is ignored by earlier player versions. Keep
    // the CPU component schema unchanged so their cards can still be loaded.
    state.humanSlot=this.getHumanSlot?this.getHumanSlot():1;
    clearTeamBodies(new Uint8Array(state.cpu.bus.work.bytes),state.humanSlot);
    state.playerSavePolicy='1p-rejoin-v1';return state;
  };
  ArcadeGame.prototype.defrost=function(state,keepTeam){
    if(!state||state.arcadeFormat!==1||state.gameId!=='captcomm'||!state.cpu||!state.mmu||state.mmu.arcade!=='CAPTCOMM-CPS1')throw new Error('存档不适用于此街机游戏');
    if(state.companion&&state.companion.humanSlot!==undefined&&[1,2,3,4].indexOf(state.companion.humanSlot)<0)throw new Error('存档角色标识不正确');
    var modes=[];for(var p=2;p<=4;p++)modes.push(this.getCompanionMode(p));
    var human=state.humanSlot||(state.companion&&state.companion.humanSlot)||1;
    if(!Number.isInteger(human)||human<1||human>4)throw new Error('存档角色标识不正确');
    var previous=machine;buildRuntime();try{
      var cpuState=Object.assign({},state.cpu);delete cpuState.companionState;
      restore(machine,cpuState,0);if(!keepTeam)clearTeamBodies(machine.bus.work,human);
      machine.companionState=window.ARCADE_COMPANION.makeState();machine.companionState.humanSlot=human;
      for(var p=2;p<=4;p++)this.setCompanionMode(modes[p-2],p);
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
    if(machine.companionState){machine.companionState.policyVersion=3;machine.companionState.enabled=machine.companionState.players.some(function(s){return s.enabled;});}
    this.humanSlot=window.ARCADE_COMPANION.humanSlot(machine);this.keypad.currentDown=1023;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);renderCPS();this.video.drawCallback();if(audioEngine)audioEngine.bind(machine.soundBus);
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
  ArcadeGame.prototype.captureJoinBackup=function(){
    var state=this.freeze();
    state.cpu.bus.work.bytes=machine.bus.work.slice().buffer;
    return state;
  };
  ArcadeGame.prototype.restoreJoinBackup=function(state){this.defrost(state,true);};
  ArcadeGame.prototype.restoreJoinScene=function(scene){
    this.defrost(decodeJoinScene(scene.png),true);
    for(var player=1;player<=4;player++)window.ARCADE_COMPANION.coinSlot(machine,player,false);
    if(machine.bus.read8(0xffa8ce)!==scene.stage-1 || this.websitePlayers().join(',')!=='1,2')
      throw new Error('关卡或队友尚未准备好');
    this.setCompanionMode('random',2);
  };
  window.ArcadeGame=ArcadeGame;
})();
