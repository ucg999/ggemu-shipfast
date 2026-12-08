(function(){
 'use strict';
 var cached=null;
 window.decodeArcadePngRom=function(length){
  if(cached)return cached;
  cached=(async function(){
   var started=performance.now(),parts=window.ARCADE_PNG_PARTS;if(!parts||!parts.length)throw new Error('离线游戏数据未加载，请重新进入游戏');
   var total=0,i;for(i=0;i<parts.length;i++)total+=Math.floor(parts[i].length*3/4)-(parts[i].slice(-2)==='=='?2:parts[i].slice(-1)==='='?1:0);
   var bytes=new Uint8Array(total),at=0;
   for(i=0;i<parts.length;i++){
    var raw=atob(parts[i]);parts[i]=null;for(var j=0;j<raw.length;j++)bytes[at++]=raw.charCodeAt(j);
    if(i%4===3)await new Promise(function(resolve){setTimeout(resolve,0);});
   }
   window.ARCADE_PNG_PARTS=null;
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
