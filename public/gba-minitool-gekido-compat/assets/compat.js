(function () {
  'use strict';

  // The single-threaded core has no native state API. Capture its mutable state
  // while retaining the live graph, function tables and immutable firmware.
  function snapshot(core) {
    var nodes = [], buffers = [], objects = new Map(), seenBuffers = new Map();
    function visit(object, path) {
      if (objects.has(object)) return objects.get(object);
      var id = nodes.length;
      objects.set(object, id);
      var values = Object.create(null);
      nodes.push({path:path,values:values});
      Object.keys(object).forEach(function (key) {
        if (/^(ROM(?:16|32)?|BIOS(?:16|32)?|coreExposed|__proto__|constructor|prototype)$/.test(key)) return;
        var value = object[key];
        if (ArrayBuffer.isView(value)) {
          if (!seenBuffers.has(value.buffer)) {
            seenBuffers.set(value.buffer, buffers.length);
            buffers.push(value.buffer.slice(0));
          }
          values[key] = ['buffer',seenBuffers.get(value.buffer),value.constructor.name,value.byteOffset,value.length];
        } else if (value && typeof value === 'object') {
          values[key] = ['ref',visit(value,path.concat(key))];
        } else if (value === null || ['number','boolean','string'].indexOf(typeof value) >= 0) {
          values[key] = ['value',value];
        }
      });
      return id;
    }
    visit(core,[]);
    return {cpu:'iodine-gekido-v1',mmu:true,video:true,nodes:nodes,buffers:buffers};
  }

  function restore(core,state) {
    if(!state||state.cpu!=='iodine-gekido-v1'||!Array.isArray(state.nodes)||!Array.isArray(state.buffers)||state.nodes.length>300||state.buffers.length>200) {
      throw new Error('存档与兼容核心不匹配');
    }
    var types={Uint8Array:Uint8Array,Uint16Array:Uint16Array,Uint32Array:Uint32Array,Int8Array:Int8Array,Int16Array:Int16Array,Int32Array:Int32Array,Uint8ClampedArray:Uint8ClampedArray,Float32Array:Float32Array,Float64Array:Float64Array};
    var objects=state.nodes.map(function(node){
      return node.path.reduce(function(object,key){
        if(!object||!Object.prototype.hasOwnProperty.call(object,key)||/^(?:__proto__|constructor|prototype|coreExposed)$/.test(key))throw new Error('存档结构不兼容');
        return object[key];
      },core);
    });
    if(objects[0]!==core)throw new Error('存档缺少核心状态');
    var buffers=state.buffers.map(function(buffer){
      if(!(buffer instanceof ArrayBuffer)||buffer.byteLength>1048576)throw new Error('存档内存区无效');
      return buffer.slice(0);
    });
    var writes=[];
    state.nodes.forEach(function(node,index){
      var object=objects[index];
      if(!object||typeof object!=='object')throw new Error('存档对象无效');
      Object.keys(node.values).forEach(function(key){
        if(!Object.prototype.hasOwnProperty.call(object,key)||/^(?:__proto__|constructor|prototype|coreExposed|ROM(?:16|32)?|BIOS(?:16|32)?)$/.test(key)||typeof object[key]==='function')throw new Error('存档字段无效');
        var entry=node.values[key],value;
        if(entry[0]==='ref'&&objects[entry[1]])value=objects[entry[1]];
        else if(entry[0]==='buffer'&&Object.prototype.hasOwnProperty.call(types,entry[2])&&buffers[entry[1]])value=new types[entry[2]](buffers[entry[1]],entry[3],entry[4]);
        else if(entry[0]==='value'&&(entry[1]===null||['number','boolean','string'].indexOf(typeof entry[1])>=0))value=entry[1];
        else throw new Error('存档数据无效');
        writes.push([object,key,value]);
      });
    });
    writes.forEach(function(write){write[0][write[1]]=write[2];});
  }

  function GameBoyAdvance() {
    var player=this;
    var core=null, timer=0, frame, bios;
    var batteryKey='gekido-advance-iodine-v1:battery';
    var lastBattery=null;
    function loadBattery(){
      try{
        var raw=localStorage.getItem(batteryKey);
        if(!raw)return;
        var save=JSON.parse(raw);
        if([1,2,3].indexOf(save.type)<0||typeof save.data!=='string'||save.data.length>180000)return;
        var bytes=Uint8Array.from(atob(save.data),function(value){return value.charCodeAt(0);});
        if([512,8192,32768,65536,131072].indexOf(bytes.length)<0)return;
        core.saves.importSave(bytes,save.type);
        lastBattery=raw;
      }catch(error){}
    }
    function storeBattery(){
      if(!core)return;
      var type=core.saves.exportSaveType();
      var bytes=core.saves.exportSave();
      if(!type||!bytes||!bytes.length)return;
      try{
        var text='';
        for(var i=0;i<bytes.length;i++)text+=String.fromCharCode(bytes[i]);
        var raw=JSON.stringify({type:type,data:btoa(text)});
        if(raw!==lastBattery){
          localStorage.setItem(batteryKey,raw);
          lastBattery=raw;
        }
      }catch(error){}
    }
    var AudioContextClass=window.AudioContext||window.webkitAudioContext;
    var context=null, processor=null, speaker=null, connected=false;
    try { if(AudioContextClass)context=new AudioContextClass(); } catch(error){}
    var rate=context?context.sampleRate:44100;
    var factor=Math.max(1,Math.round(16777216/rate));
    var left=new Float32Array(8192),right=new Float32Array(8192),head=0,tail=0;
    if(context&&context.createScriptProcessor){
      try{
        processor=context.createScriptProcessor(1024,0,2);
        speaker=context.createGain();
        processor.connect(speaker);
      }catch(error){
        processor=null;
        speaker=null;
      }
    }
    if(processor){
      processor.onaudioprocess=function(event){
        var a=event.outputBuffer.getChannelData(0),b=event.outputBuffer.getChannelData(1);
        for(var i=0;i<a.length;i++){
          a[i]=head===tail?0:left[tail];
          b[i]=head===tail?0:right[tail];
          if(head!==tail)tail=(tail+1)&8191;
        }
      };
    }
    this.audio={context:context,jsAudio:speaker,enabled:!!speaker,masterEnable:true};
    this.keypad={pollGamepads:function(){}};
    Object.defineProperty(this.keypad,'currentDown',{
      get:function(){return core?core.joypad.keyInput:0x3ff;},
      set:function(value){if(core){core.joypad.keyInput=value&0x3ff;core.joypad.checkForMatch();}}
    });
    this.video={drawCallback:function(){},skipEvery:0};
    this.mmu={
      loadU16:function(address){return core.memory.memoryRead16(address)&0xffff;},
      store8:function(address,value){core.memory.memoryWrite8(address,value);},
      store16:function(address,value){core.memory.memoryWrite16(address,value);},
      store32:function(address,value){core.memory.memoryWrite32(address,value);}
    };
    this.speedMultiplier=1;
    this.LOG_ERROR=1;
    this.paused=true;
    this.setLogger=function(logger){this.logger=logger;};
    this.setBios=function(bytes){bios=new Uint8Array(bytes);};
    this.setCanvasDirect=function(canvas){
      this.context=canvas.getContext('2d');
      frame=this.context.createImageData(240,160);
    };
    var drawCount=0;
    this.setRom=function(rom){
      core=new GameBoyAdvanceIO(true,{
        outputAudio:function(l,r){
          if(!speaker||!player.audio.masterEnable||player.speedMultiplier!==1)return;
          var next=(head+1)&8191;
          if(next===tail)tail=(tail+1)&8191;
          left[head]=l*(2/1023/factor)-1;
          right[head]=r*(2/1023/factor)-1;
          head=next;
        },
        graphicsHandle:{copyBuffer:function(rgb){
          if(player.video.skipEvery&&++drawCount%player.video.skipEvery===0)return;
          for(var i=0,j=0;i<frame.data.length;i+=4){
            frame.data[i]=rgb[j++];frame.data[i+1]=rgb[j++];frame.data[i+2]=rgb[j++];frame.data[i+3]=255;
          }
          player.context.putImageData(frame,0,0);
          player.video.drawCallback();
        }},
        offthreadGfxEnabled:function(){return false;}
      },bios,new Uint8Array(rom));
      if(!core.initialize())return false;
      core.sound.initializeOutput(factor);
      loadBattery();
      return true;
    };
    this.freeze=function(){return snapshot(core);};
    this.defrost=function(state){restore(core,state);core.sound.initializeOutput(factor);head=tail=0;};
    this.advanceFrame=function(){core.enter(280896);};
    this.pause=function(){
      this.paused=true;
      window.clearTimeout(timer);
      storeBattery();
      if(connected){try{speaker.disconnect(context.destination);}catch(error){}connected=false;}
      head=tail=0;
    };
    this.runStable=function(){
      if(!this.paused)return;
      this.paused=false;
      if(speaker&&!connected){speaker.connect(context.destination);connected=true;}
      var frameMs=1000/59.7275,deadline=performance.now(),sample=deadline,frames=0,batteryAt=deadline;
      function run(){
        if(player.paused)return;
        try{
          for(var i=0;i<player.speedMultiplier;i++)player.advanceFrame();
          var now=performance.now();
          if(now-batteryAt>=5000){storeBattery();batteryAt=now;}
          if(++frames===60){
            if(player.reportFPS)player.reportFPS(60000/Math.max(1,now-sample));
            frames=0;sample=now;
          }
          deadline=Math.max(deadline+frameMs,now-frameMs*2);
          timer=window.setTimeout(run,Math.max(0,deadline-now));
        }catch(error){player.pause();if(player.logger)player.logger(player.LOG_ERROR,error);}
      }
      timer=window.setTimeout(run,0);
    };
  }

  window.GameBoyAdvance=GameBoyAdvance;
})();
