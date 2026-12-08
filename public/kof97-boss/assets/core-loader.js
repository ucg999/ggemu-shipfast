(function(){
 'use strict';
 const base=new URL('.',document.currentScript.src).href,version='d3053ead0b22';let nativeScript,legacyScript;
 function script(file){return new Promise((resolve,reject)=>{const element=document.createElement('script');element.src=new URL(file,base).href;element.onload=resolve;element.onerror=()=>reject(Error('游戏核心读取失败'));document.head.appendChild(element);});}
 const factory=async function(options={}){
  if(window.WebAssembly){try{
   if(!nativeScript)nativeScript=script('kof97-native.js?v='+version);
   const compiled=window.ArcadeCoreCache?await ArcadeCoreCache.compile(new URL('kof97-native.bin?v='+version,base).href,'d3053ead0b222dafabe65fd332927995c3e2c01af0dd4ee9f4412298011ab80a',{cacheBytes:true}).catch(()=>null):null;
   await nativeScript;const settings={...options,locateFile:file=>new URL(file.endsWith('.wasm')?'kof97-native.wasm?v='+version:file,base).href};
   if(compiled)settings.instantiateWasm=(imports,receive)=>{const instance=new WebAssembly.Instance(compiled,imports);receive(instance,compiled);return instance.exports;};
   const core=await createKof97NativeCore(settings);core.kof97Backend='wasm';return core;
  }catch(error){console.warn('Native game core unavailable; using compatible core',error);}}
  if(!legacyScript)legacyScript=script('kof97-core.js?v=cut16');await legacyScript;
  const legacy=window.createKof97Core;if(legacy===factory)throw Error('兼容核心初始化失败');const core=await legacy(options);core.kof97Backend='legacy';return core;
 };
 window.createKof97Core=factory;
})();
