(function(){
  'use strict';
  var W=1200,MIN_ART_HEIGHT=420,MAX_ROWS=W-MIN_ART_HEIGHT,MAX_PAYLOAD=MAX_ROWS*W*3-12;
  var gameId='arcade-karatblz-v1';
  var legacyTitle='Karate Blazers - 街机';
  function hash(bytes){var n=2166136261;for(var i=0;i<bytes.length;i++){n^=bytes[i];n=Math.imul(n,16777619);}return n>>>0;}
  function encode(value){return JSON.stringify(value,function(k,v){if(v instanceof ArrayBuffer){var a=new Uint8Array(v),s='';for(var i=0;i<a.length;i++)s+=String.fromCharCode(a[i]);return {gbaBytes:btoa(s)};}if(typeof v==='number'&&!isFinite(v))return {gbaNumber:String(v)};return v;});}
  function decode(text){return JSON.parse(text,function(k,v){if(v&&v.gbaBytes){var s=atob(v.gbaBytes),a=new Uint8Array(s.length);for(var i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a.buffer;}return v&&v.gbaNumber?Number(v.gbaNumber):v;});}
  function serialize(slot){
    if(!slot)throw new Error('请先保存这个槽位');
    return encode({format:'UCG-ARCADE-1',game:legacyTitle,gameId:gameId,slot:slot});
  }
  function parseSlot(text){
    var value;
    try{value=decode(text);}catch(error){throw new Error('存档内容损坏');}
    if(!value||value.format!=='UCG-ARCADE-1')throw new Error('存档格式不受支持');
    if(value.gameId?value.gameId!==gameId:value.game!==legacyTitle&&value.game!==document.title){
      throw new Error('存档属于另一款游戏或版本');
    }
    var slot=value.slot,state=slot&&slot.state;
    if(!state||!state.cpu||!state.mmu||!state.video||typeof slot.savedAt!=='string'){
      throw new Error('存档内容不完整');
    }
    return slot;
  }
  function readFile(file,method){
    return new Promise(function(resolve,reject){
      var reader=new FileReader();
      reader.onload=function(){resolve(reader.result);};
      reader.onerror=function(){reject(new Error('文件读取失败'));};
      reader.onabort=function(){reject(new Error('文件读取已取消'));};
      reader[method](file);
    });
  }
  function download(url,name){
    var link=document.createElement('a');
    link.href=url;
    link.download=name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  function readPixels(width,height,pixels){
    if(width<W||width*height>4000000||height<1){
      throw new Error('卡片尺寸已变化，请让发送方以文件方式发送 PNG 原图');
    }
    var problem;
    for(var y=0;y<height;y++){
      for(var x=0;x<=width-W;x++){
        var pixel=(y*width+x)*4;
        if(pixels[pixel]!==0x55||pixels[pixel+1]!==0x43||pixels[pixel+2]!==0x47||pixels[pixel+4]!==0x31)continue;
        var header=new Uint8Array(12);
        for(var h=0;h<12;h++)header[h]=pixels[pixel+Math.floor(h/3)*4+h%3];
        var view=new DataView(header.buffer),length=view.getUint32(4);
        if(!length||length>MAX_PAYLOAD||length+12>(height-y)*W*3){
          problem='存档数据不完整，请重新传送 PNG 原文件';
          continue;
        }
        var bytes=new Uint8Array(length);
        for(var i=0;i<length;i++){
          var offset=i+12;
          var source=((y+Math.floor(offset/(W*3)))*width+x+Math.floor((offset%(W*3))/3))*4;
          bytes[i]=pixels[source+offset%3];
        }
        if(hash(bytes)!==view.getUint32(8)){
          problem='存档校验失败，图片可能被压缩或编辑';
          continue;
        }
        return parseSlot(new TextDecoder().decode(bytes));
      }
    }
    throw new Error(problem||'找不到存档数据，请选择 PNG 原文件，避免截图或聊天压缩图');
  }
  function drawCardOnVisibleCanvas(canvas,bytes,index,rows){
      var ctx=canvas.getContext('2d');
      function panel(x,y,w,h,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();ctx.fill();}
      var copies=1; // One complete data region; no duplicate payload on new cards.
      var dataY=W-rows*copies,unit=dataY/1100;
      ctx.fillStyle='#eeeeef';ctx.fillRect(0,0,W,W);
      ctx.save();ctx.scale(1,unit);
      ctx.textAlign='left';ctx.fillStyle='#28292c';ctx.font='bold 66px sans-serif';ctx.fillText('游戏历险记',60,130);
      panel(982,65,158,70,35,'#28292c');ctx.fillStyle='#fff';ctx.font='32px sans-serif';ctx.fillText('存档卡',1010,112);
      panel(60,195,1080,350,44,'#26282c');
      ctx.fillStyle='#fff';var title=document.title.replace(' - 纯 JS GBA','');var size=88;ctx.font='bold '+size+'px sans-serif';while(ctx.measureText(title).width>960&&size>30){size-=2;ctx.font='bold '+size+'px sans-serif';}ctx.fillText(title,120,370);
      ctx.fillStyle='#bfc0c3';ctx.font='36px sans-serif';ctx.fillText('街机 · 存档 '+(index+1)+' · '+new Date().toLocaleString('zh-CN'),120,468);
      var promoColors=['#b84331','#246b69','#345c9c','#765097','#994b70','#806026'];
      var promoKey='gba-card-color:'+document.title,promoColor;
      try{promoColor=localStorage.getItem(promoKey);}catch(error){}
      if(promoColors.indexOf(promoColor)<0){promoColor=promoColors[Math.floor(Math.random()*promoColors.length)];try{localStorage.setItem(promoKey,promoColor);}catch(error){}}
      panel(60,590,1080,340,44,promoColor);
      ctx.fillStyle='#fff';ctx.font='bold 48px sans-serif';ctx.fillText('想玩更多的经典游戏',120,690);
      ctx.font='29px sans-serif';ctx.fillText('街机，GBA，PSP，Switch，打开浏览器就能玩',120,758);
      ctx.font='bold 78px sans-serif';ctx.fillText('ucg999.com',120,875);
      ctx.fillStyle='#35383d';ctx.font='bold 34px sans-serif';ctx.fillText('跨设备分享 · 请用「文件」发送 PNG 原图',60,984);
      ctx.fillStyle='#55585d';ctx.font='27px sans-serif';ctx.fillText('接收后保存原文件，在同款游戏里点「存档 → 导入存档卡」',60,1029);
      ctx.fillText('请勿截图、裁剪或用聊天的「图片」方式发送，以免压缩。',60,1070);
      ctx.restore();
      var image=ctx.createImageData(W,rows),payload=new Uint8Array(bytes.length+12),view=new DataView(payload.buffer);
      view.setUint32(0,0x55434731);view.setUint32(4,bytes.length);view.setUint32(8,hash(bytes));payload.set(bytes,12);
      for(var i=0,j=0;i<image.data.length;i+=4){image.data[i]=payload[j++]||0;image.data[i+1]=payload[j++]||0;image.data[i+2]=payload[j++]||0;image.data[i+3]=255;}
      for(var copy=0;copy<copies;copy++)ctx.putImageData(image,0,dataY+copy*rows);
      return canvas.toDataURL('image/png');
  }
  var previewActive=false;
  function previewCard(bytes,index,rows){
    if(previewActive)return Promise.reject(new Error('请先关闭当前存档卡预览'));
    previewActive=true;
    return new Promise(function(resolve,reject){
      var previousFocus=document.activeElement,backdrop=document.createElement('div'),panel=document.createElement('section');
      backdrop.className='card-preview-backdrop';panel.className='card-preview-panel';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','存档卡预览');
      var title=document.createElement('h2');title.textContent='存档卡预览';
      var canvas=document.createElement('canvas');canvas.id='save-card-preview-canvas';canvas.width=W;canvas.height=W;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','可保存并跨设备导入的存档卡');
      var help=document.createElement('p');help.className='card-preview-help';help.textContent='跨设备分享请用「文件」发送 PNG 原图，勿截图、裁剪或压缩。';
      var status=document.createElement('p');status.className='card-preview-status';status.setAttribute('role','status');status.textContent='正在生成存档卡…';
      var actions=document.createElement('div');actions.className='card-preview-buttons';var save=document.createElement('button'),close=document.createElement('button');save.type=close.type='button';save.textContent='保存到相册';close.textContent='关闭';save.disabled=true;
      actions.appendChild(save);actions.appendChild(close);[title,canvas,help,status,actions].forEach(function(el){panel.appendChild(el);});backdrop.appendChild(panel);document.body.appendChild(backdrop);
      var done=false,busy=false;
      function finish(result,error){if(done)return;done=true;previewActive=false;backdrop.remove();setTimeout(function(){if(previousFocus&&previousFocus.isConnected)previousFocus.focus();},0);if(error)reject(error);else resolve(result);}
      close.addEventListener('click',function(){if(!busy)finish(false);});
      panel.addEventListener('keydown',function(event){if(event.key==='Escape'&&!busy){event.preventDefault();finish(false);}if(event.key==='Tab'){event.preventDefault();(document.activeElement===save?close:save.disabled?close:save).focus();}});
      save.addEventListener('click',function(){
        if(busy||done||save.disabled)return;busy=true;save.disabled=close.disabled=true;status.textContent='正在保存…';
        var dataUrl;try{dataUrl=canvas.toDataURL('image/png');}catch(error){busy=false;save.disabled=close.disabled=false;status.textContent='图片生成失败，请重试';return;}
        var mini=window.xhs&&window.xhs.miniTool;
        Promise.resolve().then(function(){
          if(!mini||typeof mini.saveImageToPhotosAlbum!=='function'){download(dataUrl,'arcade-karatblz-slot-'+(index+1)+'.png');return;}
          if(typeof mini.writeTempFile==='function')return mini.writeTempFile({data:dataUrl}).then(function(file){return mini.saveImageToPhotosAlbum({filePath:file.filePath});});
          return mini.saveImageToPhotosAlbum({filePath:dataUrl});
        }).then(function(){finish(true);},function(error){busy=false;save.disabled=close.disabled=false;status.textContent='保存未完成：'+(error.errMsg||error.message||'请重试');});
      });
      // Attach and lay out the actual preview before drawing. No hidden canvas.
      requestAnimationFrame(function(){requestAnimationFrame(function(){
        if(done)return;
        try{if(!canvas.isConnected||canvas.getBoundingClientRect().width<=0)throw new Error('存档卡预览未显示');drawCardOnVisibleCanvas(canvas,bytes,index,rows);status.textContent='请保存完整 PNG 原图';save.disabled=false;save.focus();}
        catch(error){finish(false,error);}
      });});
    });
  }
  window.gbaSaveCard={
    serialize:serialize, parseSlot:parseSlot,
    exportFile:function(slot,index){
      var bytes=new TextEncoder().encode(serialize(slot));
      var payload=new Uint8Array(bytes.length+12),view=new DataView(payload.buffer);
      view.setUint32(0,0x55434731);
      view.setUint32(4,bytes.length);
      view.setUint32(8,hash(bytes));
      payload.set(bytes,12);
      var url=URL.createObjectURL(new Blob([payload],{type:'application/octet-stream'}));
      try{download(url,'arcade-karatblz-slot-'+(index+1)+'.sav');}
      finally{setTimeout(function(){URL.revokeObjectURL(url);},30000);}
    },
    importFile:function(file){
      if(file.size<12||file.size>8*1024*1024)return Promise.reject(new Error('存档文件大小无效'));
      return readFile(file,'readAsArrayBuffer').then(function(buffer){
        var view=new DataView(buffer),bytes=new Uint8Array(buffer,12);
        if(view.getUint32(0)!==0x55434731||view.getUint32(4)!==bytes.length||view.getUint32(8)!==hash(bytes)){
          throw new Error('存档文件格式不符或已损坏');
        }
        return parseSlot(new TextDecoder().decode(bytes));
      });
    },
    exportCard:function(slot,index){
      if(!slot)return Promise.reject(new Error('请先保存这个槽位'));
      var bytes;try{bytes=new TextEncoder().encode(serialize(slot));}catch(error){return Promise.reject(error);}
      var rows=Math.ceil((bytes.length+12)/(W*3));
      if(rows>MAX_ROWS)return Promise.reject(new Error('存档过大，超过方形卡片容量'));
      return previewCard(bytes,index,rows);
    },
    importCard:function(file){
      if(file.size>12*1024*1024)return Promise.reject(new Error('图片文件过大，请选择原始存档卡'));
      return readFile(file,'readAsArrayBuffer').then(function(buffer){
        if(buffer.byteLength<33)throw new Error('图片文件不完整，请选择 PNG 原图');
        var header=new DataView(buffer);
        if(header.getUint32(0)!==0x89504e47||header.getUint32(4)!==0x0d0a1a0a||header.getUint32(8)!==13||header.getUint32(12)!==0x49484452)throw new Error('请选择 PNG 原文件，勿使用截图或压缩图');
        var width=header.getUint32(16),height=header.getUint32(20);
        if(width<W||!height||width*height>4000000)throw new Error('卡片尺寸已变化，请让发送方以文件方式发送 PNG 原图');
        if(!window.png||!window.png.PNG)throw new Error('PNG解析模块未加载，请重新进入游戏');
        var picture;
        try{var bufferType=new window.png.PNG({width:1,height:1}).data.constructor;picture=window.png.PNG.sync.read(bufferType.from(buffer),{checkCRC:true});}
        catch(error){throw new Error('PNG图片数据损坏，请重新发送原文件');}
        return readPixels(picture.width,picture.height,picture.data);
      });
    }
  };
})();
