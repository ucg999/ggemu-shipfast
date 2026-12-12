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
    this.mmu={cart:{code:'DINO-CPS1'}};
    var down=1023,coinHeld=false;this.keypad={eatInput:true,pollGamepads:function(){}};
    this.updateHumanInput=function(){
      if(!machine)return;var api=window.ARCADE_COMPANION,slot=api.humanSlot(machine),pad=0;
      if(!(down&1))pad|=16;if(!(down&2))pad|=32;if(!(down&16))pad|=1;if(!(down&32))pad|=2;if(!(down&64))pad|=8;if(!(down&128))pad|=4;
      if(self.techniqueAt>=0){var phase=machine.bus.frame-self.techniqueAt,skill=0;
        if(phase<0||phase>=12)self.techniqueAt=-1;
        else{if(phase>=2&&phase<4)skill=4;else if(phase>=5&&phase<7)skill=8;else if(phase>=7&&phase<10)skill=24;pad=skill;}
      }
      api.applySlot(machine,slot,pad,!(down&8));
      var pressed=!!self.paidCoinActive;if(pressed&&!coinHeld&&!window.UcgCompanionGate)for(var p=2;p<=3;p++)api.queueCoin(machine,p);
      api.coinSlot(machine,slot,pressed);coinHeld=pressed;
    };
    Object.defineProperty(this.keypad,'currentDown',{get:function(){return down;},set:function(value){down=window.raidenCoinInput(value&1023);self.updateHumanInput();}});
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
    var value=machine.bus.read8(16745597);
    return (value>>>4)*10+(value&15);
  };
  ArcadeGame.prototype.setJoinCredits=function(count){
    machine.bus.write8(16745597,((Math.floor(count/10)<<4)|(count%10)));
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
    try{if(window.ARCADE_COMPANION.queueCoin(machine,player)){this.companionCreditEscrow??={};this.companionCreditEscrow[player]={frame:machine.bus.frame};return true;}}catch(error){if(waiting)this.waitingCoins++;else this.setJoinCredits(credits);throw error;}
    if(waiting)this.waitingCoins++;else this.setJoinCredits(credits);return false;
  };
  // Verified native friendly-hit routine: PC1078C, A2 attacker/A3 victim.
  // The exact ROM instruction is guarded; this records a hit, never writes damage.
  ArcadeGame.prototype.setCompanionHitObservation=function(enabled){
    var game=this,old=this.companionHitHook;
    if(old&&(!enabled||old.bus!==machine?.bus)){if(old.bus.write16===old.wrapper)old.bus.write16=old.original;this.companionHitHook=null;}
    if(!enabled||!machine||this.companionHitHook)return;
    if(machine.bus.read16(0x10788)!==0x536b||machine.bus.read16(0x1078a)!==0x006c)return;
    var m=machine,bus=m.bus,original=bus.write16,hook={bus:bus,original:original};this.companionHits=[];
    hook.wrapper=function(address,value){
      if(m.cpu.PC===0x1078c){
        var source=m.cpu.A[2]&0xffffff,victim=m.cpu.A[3]&0xffffff;
        var from=(source-0xffb274)/0x180+1,to=(victim-0xffb274)/0x180+1;
        if(Number.isInteger(from)&&Number.isInteger(to)&&from>=1&&from<=3&&to>=1&&to<=3&&from!==to&&(from===1||to===1)&&(address&0xffffff)===victim+0x6c){
          var list=game.companionHits;list.push({from:from,to:to,frame:bus.frame,stage:bus.read8(0xff84d9),at:performance.now()});if(list.length>8)list.shift();
        }
      }
      return original.call(this,address,value);
    };bus.write16=hook.wrapper;this.companionHitHook=hook;
  };
  ArcadeGame.prototype.drainCompanionHits=function(){var events=this.companionHits||[];this.companionHits=[];return events;};
  ArcadeGame.prototype.confirmCompanionCredit=function(player){if(this.companionCreditEscrow)delete this.companionCreditEscrow[player];};
  ArcadeGame.prototype.checkCompanionCredit=function(player){
    var entry=this.companionCreditEscrow?.[player];if(!entry||!machine)return null;
    var b=machine.bus,s=window.ARCADE_COMPANION.getBot(machine,player),at=0xffb274+(player-1)*0x180,bank=0xff847d+(player-1)*16,credit=b.read8(bank),now=b.frame;
    if(b.read8(at)!==0||s.coinUntil>=now)return 'pending';
    var cancel=!this.getLeaderboardSnapshot().playing,ignored=now-entry.frame>=180&&s.mode==='waiting-credit'&&!s.reservedCoins&&credit===0;
    if(!cancel&&!ignored)return 'pending';
    if(s.reservedCoins>0){s.reservedCoins--;s.coinQueued=s.reservedCoins>0;if(!s.coinQueued)s.coinDue=-1;}else if(credit>0){var remaining=(credit>>>4)*10+(credit&15)-1;b.write8(bank,(Math.floor(remaining/10)<<4)|(remaining%10));}else if(!ignored)return 'pending';
    this.setJoinCredits(Math.min(99,this.getJoinCredits()+1));delete this.companionCreditEscrow[player];return 'refunded';
  };
  ArcadeGame.prototype.setLogger=function(fn){this.logger=fn;};
  ArcadeGame.prototype.setCanvasDirect=function(canvas){this.canvas=canvas;this.context=null;};
  ArcadeGame.prototype.getFramePixels=function(){return screenImage?screenImage.data:new Uint8ClampedArray(384*256*4);};
  // Original Dino HUD reads packed BCD score at player+0x100 (ROM 006B98/010104).
  ArcadeGame.prototype.getLeaderboardSnapshot=function(){
    if(!machine)return {playing:false,score:null};
    var b=machine.bus,a=0xffb274,score=0;
    for(var i=0;i<4;i++){var v=b.read8(a+0x100+i),hi=v>>>4,lo=v&15;if(hi>9||lo>9)return {playing:false,score:null};score=score*100+hi*10+lo;}
    return {scoreEligible:b.read8(0xff84cc)===1,playing:b.read8(0xff84cc)===1&&b.read8(a)>0&&b.read8(a)<4&&b.read8(a+4)===2&&b.read16(a+0x6c)>0,score:score};
  };
  ArcadeGame.prototype.hasRom=function(){return this.loaded;};
  // Read-only, low-frequency observations for the optional voice companion.
  ArcadeGame.prototype.getCompanionVoiceScene=function(){
    if(!machine||!this.loaded)return null;
    var b=machine.bus,players=[];
    for(var slot=1;slot<=3;slot++){
      var at=0xffb274+(slot-1)*0x180,hp=b.read16(at+0x6c),flag=b.read8(at);
      players.push({slot:slot,hp:hp,x:b.read16(at+8),y:b.read16(at+16),usingSpecial:b.read8(at+0xc8)===17||b.read16(at+6)===14,alive:flag>0&&flag<4&&b.read8(at+4)===2&&hp>0&&hp<1024});
    }
    var enemies=0;
    for(var at=0xffc8f4;at<0xffddf4;at+=224){var hp=b.read16(at+0x6c),flag=b.read8(at);if(flag>0&&flag<4&&b.read8(at+4)===2&&hp>0&&hp<1024&&Math.abs(b.read16(at+8)-players[0].x)<180)enemies++;}
    return {frame:b.frame,stage:b.read8(0xff84d9),playing:b.read8(0xff84cc)===1&&players[0].alive,paused:this.paused,sound:this.audio.masterEnable,players:players,enemies:enemies,supportLevel:machine.companionState?.players[0]?.supportLevel||0};
  };
  ArcadeGame.prototype.applyCompanionLearning=function(level,player){
    if(!machine?.companionState)return;
    level=Math.max(0,Math.min(3,Math.floor(Number(level)||0)));
    machine.companionState.players.forEach(function(bot,index){if(!player||player===index+2)bot.supportLevel=level;});
  };
  ArcadeGame.prototype.setRom=function(buffer){
    var bytes=new Uint8Array(buffer);
    pkg=window.ARCADE_ROM_LAYOUT.map(function(entry){var data=bytes.slice(entry.offset,entry.offset+entry.length),crc=crc32(data);if(data.length!==entry.length||crc!==entry.crc)throw new Error('游戏资源校验失败：'+entry.name);return {name:entry.name,data:data,crc:crc,calc:crc,usize:data.length,sourceZip:'dino.zip'};});
    currentZipName='dino.zip';spec=detect(currentZipName);if(!spec)throw new Error('未识别恐龙快打 ROM');
    regions.main=buildMain(spec);regions.gfx=buildGfx(spec);var sound=buildSound(spec);regions.z80=sound.z80;regions.oki=sound.oki;
    // This specific user-supplied Burst ROM has six mistyped NOPs in its infinite-ammo edits.
    // Validate every surrounding instruction before changing runtime ROM; never relax CPU alignment.
    var repairs=[{at:0x25212,branch:0x20},{at:0x252fe,branch:0x1a},{at:0x2556a,branch:0x20},{at:0x256d0,branch:0x20},{at:0x257de,branch:0x1a},{at:0x25902,branch:0x06}];
    repairs.forEach(function(r){var expected=[0x06,0x2e,0x00,0x20,0x00,0xa6,0x4a,0x71,0x4e,0x71,0x60,0x00,0x00,r.branch];for(var i=0;i<expected.length;i++)if(regions.main[r.at-6+i]!==expected[i])throw new Error('改版武器补丁签名不匹配，已停止启动');});
    repairs.forEach(function(r){regions.main[r.at]=0x4e;});
    window.dinoBurstWeaponRepair={id:'burst-ammo-nop-v1',addresses:repairs.map(function(r){return r.at;}),changedBytes:repairs.length};
    buildRuntime();if(!machine)throw new Error('街机核心初始化失败');machine.companionState.humanSlot=this.humanSlot;this.loaded=true;
    window.__arcadeGame=this;window.__arcadeInfo=function(){return {runtimeVersion:'dino-arcade-minitool-1.0',sourceRom:'dino.zip',companionEnabled:!!(machine.companionState&&machine.companionState.enabled),spec:spec,frame:machine.bus.frame,pc:machine.cpu.PC,halted:machine.cpu.halted,reason:machine.cpu.reason,input:machine.bus.in1,system:machine.bus.system8,soundWrites:machine.bus.soundWrites};};return true;
  };
  ArcadeGame.prototype.pause=function(){this.cancelTechnique();this.paused=true;if(this.timer)clearTimeout(this.timer);this.timer=0;this.deadline=0;if(audioEngine)audioEngine.enabled=false;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);};
  ArcadeGame.prototype.recoverCompanions=function(){return window.ARCADE_COMPANION.recoverAll(machine);};
  ArcadeGame.prototype.setCompanion=function(enabled){return !!(window.ARCADE_COMPANION&&window.ARCADE_COMPANION.setEnabled(machine,enabled));};
  ArcadeGame.prototype.hasCompanion=function(){return !!(machine&&machine.companionState&&machine.companionState.enabled);};
  ArcadeGame.prototype.setCompanionMode=function(mode,player){return window.ARCADE_COMPANION?window.ARCADE_COMPANION.setMode(machine,mode,player):'off';};
  ArcadeGame.prototype.getCompanionMode=function(player){var s=window.ARCADE_COMPANION&&window.ARCADE_COMPANION.getBot(machine,player||2);return !s||!s.enabled?'off':(s.joinMode==='immediate'?'immediate':'random');};
  ArcadeGame.prototype.getAiCompanionStatus=function(player){var s=window.ARCADE_COMPANION?.getBot(machine,player);return s?{enabled:s.enabled,mode:s.mode,reservedCoins:s.reservedCoins,credit:machine.bus.read8(0xff847d+(player-1)*16),frame:machine.bus.frame,joinDue:s.joinDue,joinAt:s.joinAt,coinDue:s.coinDue,coinUntil:s.coinUntil}:null;};
  ArcadeGame.prototype.startTechnique=function(){if(!machine||!this.loaded)return false;var at=0xffb274;if(machine.bus.read8(at+4)!==2||machine.bus.read16(at+0xc)>0)return false;if(this.techniqueAt>=0)return false;this.techniqueAt=machine.bus.frame;return true;};
  ArcadeGame.prototype.cancelTechnique=function(){this.techniqueAt=-1;this.updateHumanInput();};
  ArcadeGame.prototype.advanceFrame=function(){
    if(!machine)return;this.updateHumanInput();runOneFrame();if(machine.cpu.halted)throw new Error(machine.cpu.reason||'街机核心停止');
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
    var state={cpu:capture(machine,new Set(),''),mmu:{arcade:'DINO-CPS1'},video:{format:1},arcadeFormat:1,gameId:'dino-shooting'};
    // Optional top-level metadata is ignored by earlier player versions. Keep
    // the CPU component schema unchanged so their cards can still be loaded.
    state.humanSlot=this.getHumanSlot?this.getHumanSlot():1;
    clearTeamBodies(new Uint8Array(state.cpu.bus.work.bytes),state.humanSlot);
    state.playerSavePolicy='1p-rejoin-v1';return state;
  };
  ArcadeGame.prototype.defrost=function(state,keepTeam){
    if(!state||state.arcadeFormat!==1||state.gameId!=='dino-shooting'||!state.cpu||!state.mmu||state.mmu.arcade!=='DINO-CPS1')throw new Error('存档不适用于此街机游戏');
    if(state.companion&&state.companion.humanSlot!==undefined&&[1,2,3,4].indexOf(state.companion.humanSlot)<0)throw new Error('存档角色标识不正确');
    this.cancelTechnique();var modes=[];for(var p=2;p<=3;p++)modes.push(this.getCompanionMode(p));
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
    this.humanSlot=window.ARCADE_COMPANION.humanSlot(machine);this.keypad.currentDown=1023;if(window.ARCADE_COMPANION)window.ARCADE_COMPANION.release(machine);renderCPS();this.video.drawCallback();if(audioEngine)audioEngine.bind(machine.soundBus);
  };
  var decodeDinoScene=function(value){var T=new window.png.PNG({width:1,height:1}).data.constructor,p=window.png.PNG.sync.read(T.from(value,'base64'),{checkCRC:true}),len=p.data.readUInt32LE(0);if(!len||len>2000000||len+4>p.data.length)throw new Error('场景数据校验失败');return JSON.parse(p.data.slice(4,len+4).toString('utf8'),function(k,v){if(v&&typeof v._b64==='string'){var raw=atob(v._b64),b=new Uint8Array(raw.length);for(var i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);return b.buffer;}return v;});};
  ArcadeGame.prototype.captureJoinBackup=function(){
    var state=this.freeze();
    state.cpu.bus.work.bytes=machine.bus.work.slice().buffer;
    return state;
  };
  ArcadeGame.prototype.restoreJoinBackup=function(state){this.defrost(state,true);};
  ArcadeGame.prototype.restoreJoinScene=function(scene){
    this.defrost(decodeDinoScene(scene.png),true);
    if(machine.bus.read8(0xff84d9)!==scene.stage-1 || this.websitePlayers().join(',')!=='1,2')
      throw new Error('关卡或队友尚未准备好');
    this.setCompanionMode('random',2);
  };
  window.ArcadeGame=ArcadeGame;
})();
