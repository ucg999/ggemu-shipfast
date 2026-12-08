(function () {
  'use strict';
  var game = "md-story-of-thor-v1";
  var mini = window.xhs && window.xhs.miniTool;
  var browserPreview=typeof location!=='undefined'&&/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)&&!window.xhs;
  var ready = Promise.resolve(window.xhs && window.xhs.launchOptions);
  if (mini && typeof mini.getLaunchOptions === 'function') ready = ready.then(function (value) { return value || mini.getLaunchOptions(); });
  ready = ready.then(function (value) { return !!(mini && mini.setStorage && mini.getStorage && Math.floor(Number(value && value.miniToolEnv && value.miniToolEnv.buildVersion)/1000)>=9460); }).catch(function () { return false; });
  function pack(key, value) {
    if (value instanceof ArrayBuffer) {
      var bytes=new Uint8Array(value), text='';
      for(var i=0;i<bytes.length;i++) text+=String.fromCharCode(bytes[i]);
      return {__gbaBuffer:btoa(text)};
    }
    if(typeof value==='number' && !isFinite(value)) return {__gbaNumber:String(value)};
    return value;
  }
  function unpack(key,value) {
    if(value && value.__gbaBuffer){var text=atob(value.__gbaBuffer),bytes=new Uint8Array(text.length);for(var i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);return bytes.buffer;}
    if(value && value.__gbaNumber)return Number(value.__gbaNumber);
    return value;
  }
  function write(key,data,native){if(!native&&!browserPreview)return Promise.reject(new Error('客户端存储不可用，未保存'));return native?mini.setStorage({key:key,data:JSON.stringify(data)}).then(function(r){if(!r||r.errMsg!=='setStorage:ok')throw new Error('存储未确认成功');}):Promise.resolve().then(function(){localStorage.setItem(key,JSON.stringify(data));});}
  function read(key,native){if(!native&&!browserPreview)return Promise.reject(new Error("客户端存储不可用"));return (native?mini.getStorage({key:key}):Promise.resolve({data:localStorage.getItem(key)})).then(function(result){return result.data?JSON.parse(result.data):null;});}
  var saving = Promise.resolve();
  function remove(key,native){return native?mini.removeStorage({key:key}):Promise.resolve().then(function(){localStorage.removeItem(key);});}
  function clean(native){
    if(native && (typeof mini.getStorageInfo!=='function'||typeof mini.removeStorage!=='function'))return Promise.resolve();
    return Promise.all([0,1].map(function(slot){return read('gba:'+game+':'+slot+':manifest',native);})).then(function(metas){
      return (native?mini.getStorageInfo():Promise.resolve({keys:Object.keys(localStorage)})).then(function(info){
        var chain=Promise.resolve();
        (info.keys||[]).forEach(function(key){
          for(var slot=0;slot<2;slot++){
            var prefix='gba:'+game+':'+slot+':',meta=metas[slot];
            if(key.indexOf(prefix)!==0||key===prefix+'manifest')continue;
            if(meta&&(key.indexOf(prefix+meta.generation+':')===0 ||
              (meta.backup&&key.indexOf(prefix+meta.backup.generation+':')===0)))continue;
            chain=chain.then(function(){return remove(key,native);});
          }
        });return chain;
      });
    });
  }
  function readGeneration(prefix,meta,native){
    if(!meta)return Promise.resolve(null);
    if(typeof meta.generation!=='string'||!Number.isInteger(meta.count)||meta.count<1||meta.count>128){
      return Promise.reject(new Error('存档索引无效'));
    }
    var parts=[];
    for(var i=0;i<meta.count;i++)parts.push(read(prefix+':'+meta.generation+':'+i,native));
    return Promise.all(parts).then(function(values){
      if(values.some(function(value){return typeof value!=='string';}))throw new Error('存档不完整');
      return values.join('');
    });
  }
  async function readSlot(prefix,meta,native){
    var data=await readGeneration(prefix,meta,native);
    if(data===null)return null;
    var slot=JSON.parse(data,unpack);
    if(!slot||!slot.state||!(slot.state.memory instanceof ArrayBuffer)||slot.state.memory.byteLength<32){
      throw new Error('存档内容不完整');
    }
    return slot;
  }
  function readLegacyManifest(prefix){
    return Promise.resolve().then(function(){return read(prefix+':manifest',false);});
  }
  window.gbaSaveStore={
    loadSetting:function(key){
      return ready.then(async function(native){
        var value=await read(key,native);
        if(!native||value!==null)return value;
        var legacy=await read(key,false).catch(function(){return null;});
        if(legacy!==null)await write(key,legacy,true).catch(function(){});
        return legacy;
      });
    },
    saveSetting:function(key,value){
      return ready.then(function(native){return write(key,value,native);});
    },
    save:function(slot,value){
      if(slot!==0&&slot!==1)return Promise.reject(new Error('自动备份槽只读'));
      var task=saving.catch(function(){}).then(function(){
        return ready.then(async function(native){
          var prefix='gba:'+game+':'+slot;
          await clean(native);
          var previous=await read(prefix+':manifest',native);
          var backup=null;
          var indexBackup;
          // Keep the original browser generation readable after the app enables native storage.
          if(slot===0&&native&&!previous){
            var legacy;
            try{legacy=await readLegacyManifest(prefix);}catch(error){}
            if(legacy){
              backup=await readSlot(prefix,legacy,false);
              indexBackup={generation:legacy.generation,count:legacy.count,legacy:true};
            }
          }
          if(slot===0&&previous){
            for(var candidate of [previous,previous.backup]){
              if(!candidate)continue;
              try{
                backup=await readSlot(prefix,candidate,native&&!candidate.legacy);
                indexBackup={generation:candidate.generation,count:candidate.count};
                if(candidate.legacy)indexBackup.legacy=true;
                break;
              }catch(error){}
            }
            if(!indexBackup)throw new Error('旧存档无法确认，已取消覆盖');
          }
          var data=JSON.stringify(value,pack);
          var meta={generation:Date.now()+'-'+Math.random().toString(36).slice(2),count:Math.ceil(data.length/180000)};
          if(indexBackup)meta.backup=indexBackup;
          try{
            for(var i=0;i<meta.count;i++){
              await write(prefix+':'+meta.generation+':'+i,data.slice(i*180000,(i+1)*180000),native);
            }
            if(await readGeneration(prefix,meta,native)!==data)throw new Error('新存档回读校验失败');
            await write(prefix+':manifest',meta,native);
          }finally{await clean(native).catch(function(){});}
          return backup;
        });
      });
      saving=task;
      return task;
    },
    load:function(slot){
      return ready.then(async function(native){
        var prefix='gba:'+game+':'+(slot===2?0:slot);
        var meta=await read(prefix+':manifest',native);
        if(!meta&&native)return null;
        var selected=slot===2&&meta?meta.backup:meta;
        return readSlot(prefix,selected,native&&!(selected&&selected.legacy));
      });
    }
  };
})();
