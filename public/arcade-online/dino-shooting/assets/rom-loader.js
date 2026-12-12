(function(){
 'use strict';
 var cached=null;
 window.decodeArcadePngRom=function(length){
  if(cached)return cached;
  cached=(async function(){
   var started=performance.now();var response=await fetch('./assets/rom.png');if(!response.ok)throw Error('游戏资源加载失败');var bytes=new Uint8Array(await response.arrayBuffer()),total=bytes.length,at=total;
   if(at!==total||bytes[0]!==137||bytes[1]!==80||bytes[2]!==78||bytes[3]!==71)throw new Error('游戏PNG数据损坏，请重新进入游戏');
   if(!window.png||!window.png.PNG)throw new Error('PNG解码模块未就绪，请重新进入游戏');
   await new Promise(function(resolve){setTimeout(resolve,0);});
   var bufferType=new window.png.PNG({width:1,height:1}).data.constructor;
   var picture=window.png.PNG.sync.read(bufferType.from(bytes),{checkCRC:true});
   bytes=null;
   if(picture.width*picture.height*3<length)throw new Error('游戏PNG像素数据不完整');
   var rgba=picture.data,rom=new Uint8Array(length);
   for(var p=0,k=0;k<length;p+=4){rom[k++]=rgba[p];if(k<length)rom[k++]=rgba[p+1];if(k<length)rom[k++]=rgba[p+2];}
   picture.data=null;
   window.arcadePngDecodeInfo={method:'pure-javascript-pngjs',pngBytes:total,romBytes:rom.length,decodeMs:Math.round(performance.now()-started),canvasDecode:false};
   return rom.buffer;
  })();
  return cached;
 };
})();
