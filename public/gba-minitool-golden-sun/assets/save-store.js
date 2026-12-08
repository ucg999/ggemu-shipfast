(function () {
  'use strict';
  var game = '黄金太阳：开启的封印 - 纯 JS GBA';
  var mini = window.xhs && window.xhs.miniTool;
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
  function write(key,data,native){return native?mini.setStorage({key:key,data:JSON.stringify(data)}):Promise.resolve().then(function(){localStorage.setItem(key,JSON.stringify(data));});}
  function read(key,native){return (native?mini.getStorage({key:key}):Promise.resolve({data:localStorage.getItem(key)})).then(function(result){return result.data?JSON.parse(result.data):null;});}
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
            if(meta&&key.indexOf(prefix+meta.generation+':')===0)continue;
            chain=chain.then(function(){return remove(key,native);});
          }
        });return chain;
      });
    });
  }
  window.gbaSaveStore={
    save:function(slot,value){var task=saving.catch(function(){}).then(function(){return ready.then(function(native){return clean(native).then(function(){
      var data=JSON.stringify(value,pack), generation=Date.now()+'-'+Math.random().toString(36).slice(2),prefix='gba:'+game+':'+slot,parts=[];
      for(var offset=0;offset<data.length;offset+=180000)parts.push(data.slice(offset,offset+180000));
      var chain=Promise.resolve();
      parts.forEach(function(part,index){chain=chain.then(function(){return write(prefix+':'+generation+':'+index,part,native);});});
      return chain.then(function(){return write(prefix+':manifest',{generation:generation,count:parts.length},native);}).then(function(){return clean(native).catch(function(){});},function(error){return clean(native).catch(function(){}).then(function(){throw error;});});
    });});});saving=task;return task;},
    load:function(slot){return ready.then(function(native){var prefix='gba:'+game+':'+slot;return read(prefix+':manifest',native).then(function(meta){if(!meta)return null;var parts=[];for(var i=0;i<meta.count;i++)parts.push(read(prefix+':'+meta.generation+':'+i,native));return Promise.all(parts).then(function(values){if(values.some(function(v){return typeof v!=='string';}))throw new Error('存档不完整');return JSON.parse(values.join(''),unpack);});});});}
  };
})();
