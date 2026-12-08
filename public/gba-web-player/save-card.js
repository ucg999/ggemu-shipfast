(function(){
  'use strict';
  var W=1200,Y=520;
  var game = window.GBA_CARTRIDGES.active;
  var minitoolTitles = {
    'pokemon-dark-phantom-5.0ex-plus-bw': '口袋妖怪 漆黑的魅影5.0EX+ 无尽混沌 - 纯 JS GBA'
  };
  function hash(bytes){var n=2166136261;for(var i=0;i<bytes.length;i++){n^=bytes[i];n=Math.imul(n,16777619);}return n>>>0;}
  function encode(value){return JSON.stringify(value,function(k,v){if(v instanceof ArrayBuffer){var a=new Uint8Array(v),s='';for(var i=0;i<a.length;i++)s+=String.fromCharCode(a[i]);return {gbaBytes:btoa(s)};}if(typeof v==='number'&&!isFinite(v))return {gbaNumber:String(v)};return v;});}
  function decode(text){return JSON.parse(text,function(k,v){if(v&&v.gbaBytes){var s=atob(v.gbaBytes),a=new Uint8Array(s.length);for(var i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a.buffer;}return v&&v.gbaNumber?Number(v.gbaNumber):v;});}
  window.gbaSaveCard={
    exportCard:function(slot,index){
      if(!slot)return Promise.reject(new Error('请先保存这个槽位'));
      var bytes=new TextEncoder().encode(encode({format:'UCG-GBA-1',game:document.title,slot:slot}));
      var rows=Math.ceil((bytes.length+12)/(W*3));
      if(rows>620)return Promise.reject(new Error('存档过大，超过方形卡片容量'));
      var canvas=document.createElement('canvas');canvas.width=W;canvas.height=W;
      var ctx=canvas.getContext('2d');
      function panel(x,y,w,h,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();ctx.fill();}
      var dataY=Math.max(Y,W-rows),unit=dataY/1100;
      ctx.fillStyle='#eeeeef';ctx.fillRect(0,0,W,W);
      ctx.save();ctx.scale(1,unit);
      ctx.textAlign='left';ctx.fillStyle='#28292c';ctx.font='bold 66px sans-serif';ctx.fillText('游戏历险记',60,130);
      panel(982,65,158,70,35,'#28292c');ctx.fillStyle='#fff';ctx.font='32px sans-serif';ctx.fillText('存档卡',1010,112);
      panel(60,195,1080,350,44,'#26282c');
      ctx.fillStyle='#fff';var title=document.title.replace(' - 纯 JS GBA','');var size=88;ctx.font='bold '+size+'px sans-serif';while(ctx.measureText(title).width>960&&size>30){size-=2;ctx.font='bold '+size+'px sans-serif';}ctx.fillText(title,120,370);
      ctx.fillStyle='#bfc0c3';ctx.font='36px sans-serif';ctx.fillText('GBA · 存档 '+(index+1)+' · '+new Date().toLocaleString('zh-CN'),120,468);
      var promoColors=['#b84331','#246b69','#345c9c','#765097','#994b70','#806026'];
      var promoKey='gba-card-color:'+document.title,promoColor;
      try{promoColor=localStorage.getItem(promoKey);}catch(error){}
      if(promoColors.indexOf(promoColor)<0){promoColor=promoColors[Math.floor(Math.random()*promoColors.length)];try{localStorage.setItem(promoKey,promoColor);}catch(error){}}
      panel(60,590,1080,340,44,promoColor);
      ctx.fillStyle='#fff';ctx.font='bold 48px sans-serif';ctx.fillText('想玩更多的经典游戏',120,690);
      ctx.font='29px sans-serif';ctx.fillText('街机，GBA，PSP，Switch，打开浏览器就能玩',120,758);
      ctx.font='bold 78px sans-serif';ctx.fillText('ucg999.com',120,875);
      ctx.fillStyle='#92918b';ctx.font='27px sans-serif';ctx.fillText('↓ 存档数据藏在下方像素里：请保存原图，勿裁剪、编辑或压缩',60,1045);
      ctx.restore();
      var image=ctx.createImageData(W,rows),payload=new Uint8Array(bytes.length+12),view=new DataView(payload.buffer);
      view.setUint32(0,0x55434731);view.setUint32(4,bytes.length);view.setUint32(8,hash(bytes));payload.set(bytes,12);
      for(var i=0,j=0;i<image.data.length;i+=4){image.data[i]=payload[j++]||0;image.data[i+1]=payload[j++]||0;image.data[i+2]=payload[j++]||0;image.data[i+3]=255;}
      ctx.putImageData(image,0,dataY);
      window.gbaDownload(canvas.toDataURL('image/png'),window.GBA_CARTRIDGES.active.name+'-存档'+(index+1)+'.png');return Promise.resolve();
    },
    importCard:function(file){return new Promise(function(resolve,reject){
      var reader=new FileReader();reader.onerror=function(){reject(new Error('图片读取失败'));};reader.onload=function(){var image=new Image();image.onerror=function(){reject(new Error('图片无法识别'));};image.onload=function(){try{
        if(image.width!==W||image.height<=Y)throw new Error('不是有效存档卡，请选择PNG原图');
        var canvas=document.createElement('canvas');canvas.width=W;canvas.height=image.height-Y;var ctx=canvas.getContext('2d');ctx.drawImage(image,0,-Y);var pixels=ctx.getImageData(0,0,W,canvas.height).data,raw=new Uint8Array(W*canvas.height*3);
        for(var i=0,j=0;i<pixels.length;i+=4){raw[j++]=pixels[i];raw[j++]=pixels[i+1];raw[j++]=pixels[i+2];}
        var offset=0;while(offset+12<raw.length && new DataView(raw.buffer).getUint32(offset)!==0x55434731)offset+=W*3;raw=raw.slice(offset);var view=new DataView(raw.buffer),length=view.getUint32(4);if(view.getUint32(0)!==0x55434731||length>raw.length-12)throw new Error('数据区已损坏，请使用原图');
        var bytes=raw.slice(12,length+12);if(hash(bytes)!==view.getUint32(8))throw new Error('存档校验失败，图片可能被压缩');
        var value = decode(new TextDecoder().decode(bytes));
        var sameGame = value.gameId
          ? value.gameId === game.id
          : typeof value.game === 'string' && (value.game === document.title || value.game === minitoolTitles[game.id]);
        if (value.format !== 'UCG-GBA-1' || !sameGame) throw new Error('这张卡属于另一款游戏或版本');
        var slot = value.slot;
        if (!slot || typeof slot.savedAt !== 'string' || !slot.state || !slot.state.cpu || !slot.state.mmu || !slot.state.video) {
          throw new Error('存档内容缺失');
        }
        resolve(slot);
      }catch(error){reject(error);}};image.src=reader.result;};reader.readAsDataURL(file);
    });}
  };
})();
