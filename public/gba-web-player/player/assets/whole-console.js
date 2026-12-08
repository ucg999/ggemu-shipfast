(function(){
 'use strict';
 var shell=document.querySelector('.console-shell'),source=document.getElementById('screen');
 var canvas=document.createElement('canvas');canvas.id='main-canvas';canvas.className='whole-console-canvas';canvas.setAttribute('aria-hidden','true');shell.appendChild(canvas);
 var ctx=canvas.getContext('2d'),cache=null,dirty=true,queued=false,lastPaint=0,scale=1;
 var nativeFrame=null,scaledFrame=null,mapX=null,mapY=null;
 var tip=document.getElementById('loading-tip');
 var pictureFilter='original',gbMask=null,drawCrt=null,enhanceGameFrame=null;
 function round(r,rad){rad=Math.max(0,Math.min(rad,r.w/2,r.h/2));ctx.beginPath();ctx.moveTo(r.x+rad,r.y);ctx.arcTo(r.x+r.w,r.y,r.x+r.w,r.y+r.h,rad);ctx.arcTo(r.x+r.w,r.y+r.h,r.x,r.y+r.h,rad);ctx.arcTo(r.x,r.y+r.h,r.x,r.y,rad);ctx.arcTo(r.x,r.y,r.x+r.w,r.y,rad);ctx.closePath();}
 function solid(r,color,radius){ctx.fillStyle=color;round(r,radius||0);ctx.fill();}
 function rect(el){var r=el.getBoundingClientRect(),s=shell.getBoundingClientRect(),rot=document.body.classList.contains('manual-landscape');var z=rot?s.height/shell.clientWidth:s.width/shell.clientWidth;
  return rot?{x:(r.top-s.top)/z,y:(s.right-r.right)/z,w:r.height/z,h:r.width/z}:{x:(r.left-s.left)/z,y:(r.top-s.top)/z,w:r.width/z,h:r.height/z};}
 function visible(el){var s=getComputedStyle(el);return !el.hidden&&s.display!=='none'&&s.visibility!=='hidden'&&el.getBoundingClientRect().width>0;}
 function colors(text){return text.match(/rgba?\([^)]*\)|#[\da-f]{3,8}\b/gi)||[];}
 function box(el){var s=getComputedStyle(el);return {el:el,r:rect(el),bg:s.backgroundColor,image:s.backgroundImage,border:s.borderTopColor,bw:parseFloat(s.borderTopWidth)||0,radius:parseFloat(s.borderTopLeftRadius)||0,bottomRadius:parseFloat(s.borderBottomLeftRadius)||0,color:s.color,font:s.font,fontSize:parseFloat(s.fontSize)||13,shadow:s.getPropertyValue('--action-shadow-color')||'#638ca7'};}
 function rebuild(){
  var w=Math.max(1,shell.clientWidth),h=Math.max(1,shell.clientHeight);scale=Math.min(window.devicePixelRatio||1,1.5,Math.sqrt(950000/(w*h)));
  var cw=Math.round(w*scale),ch=Math.round(h*scale);if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
  var ss=getComputedStyle(shell),buttons=Array.prototype.slice.call(shell.querySelectorAll('.screen-bottom-band button,.controls button:not(.direction),.function-bar button')).filter(visible).map(box);
  cache={w:w,h:h,shellColors:colors(ss.backgroundImage),shellBg:ss.backgroundColor,frame:box(document.querySelector('.screen-frame')),brand:box(document.querySelector('.console-brand')),game:rect(source),bar:box(document.querySelector('.function-bar')),buttons:buttons,dpad:document.querySelector('.dpad'),dpadRect:rect(document.querySelector('.dpad'))};
  cache.fullscreen=document.body.classList.contains('gba-mobile-landscape');
  cache.minimal=cache.fullscreen&&shell.classList.contains('minimal-hud');
  cache.toggle=rect(shell.querySelector('.hud-toggle'));
  if(cache.fullscreen){
   var fit=Math.min(w/240,h/160);
   cache.game={x:(w-240*fit)/2,y:(h-160*fit)/2,w:240*fit,h:160*fit};
  }
  // Preserve paint order when a custom control overlaps the game image.
  var game=cache.game,foreground=[cache.bar.r,cache.brand.r,cache.dpadRect].concat(buttons.map(function(button){return button.r;}));
  cache.gameOverlapped=foreground.some(function(r){
   return r.x<game.x+game.w && r.x+r.w>game.x && r.y<game.y+game.h && r.y+r.h+5>game.y;
  });
  dirty=false;
 }
 function triangle(x,y,angle,size,color,outline){ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(size*.72,size*.55);ctx.lineTo(-size*.72,size*.55);ctx.closePath();if(outline){ctx.strokeStyle=color;ctx.lineWidth=.8;ctx.stroke();}else{ctx.fillStyle=color;ctx.fill();}ctx.restore();}
 function paintOutlineDpad(){
  var d=cache.dpad,c=rect(d.querySelector('i')),unit=Math.min(c.w,c.h),x=c.x,y=c.y;
  var points=[[x,y-unit],[x+unit,y-unit],[x+unit,y],[x+2*unit,y],[x+2*unit,y+unit],[x+unit,y+unit],[x+unit,y+2*unit],[x,y+2*unit],[x,y+unit],[x-unit,y+unit],[x-unit,y],[x,y]];
  ctx.save();ctx.strokeStyle='rgba(255,255,255,.65)';ctx.lineWidth=1.5;ctx.beginPath();
  ctx.moveTo((points[11][0]+points[0][0])/2,(points[11][1]+points[0][1])/2);
  for(var i=0;i<points.length;i++){var a=points[i],b=points[(i+1)%points.length];ctx.arcTo(a[0],a[1],b[0],b[1],5);}
  ctx.closePath();ctx.strokeStyle='rgba(24,27,34,.45)';ctx.lineWidth=3.5;ctx.stroke();ctx.strokeStyle='rgba(255,255,255,.7)';ctx.lineWidth=1.3;ctx.stroke();
  ['up','right','down','left'].forEach(function(name,index){
   var el=d.querySelector('.'+name),q=rect(el);
   if(el.classList.contains('pressed'))solid(q,'rgba(255,255,255,.22)',5);
   triangle(q.x+q.w/2,q.y+q.h/2,index*Math.PI/2,Math.min(q.w,q.h)*.15,'rgba(255,255,255,.7)',true);
  });
  ctx.strokeStyle='rgba(255,255,255,.55)';ctx.beginPath();ctx.arc(x+unit/2,y+unit/2,unit*.3,0,Math.PI*2);ctx.stroke();
  Array.prototype.forEach.call(d.querySelectorAll('.diagonal-mark'),function(mark){
   var q=rect(mark);ctx.beginPath();
   if(mark.classList.contains('diagonal-ul')||mark.classList.contains('diagonal-dr')){ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+q.w,q.y+q.h);}
   else{ctx.moveTo(q.x,q.y+q.h);ctx.lineTo(q.x+q.w,q.y);}
   ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=1.3;ctx.stroke();
  });
  ctx.restore();
 }
 function paintDpad(){var d=cache.dpad,r=cache.dpadRect,s=getComputedStyle(d),joystick=d.classList.contains('joystick-mode'),cx=r.x+r.w/2,cy=r.y+r.h/2;
  if(cache.fullscreen&&!joystick){paintOutlineDpad();return;}
  if(joystick){var ring=rect(d.querySelector('.joystick')),thumb=rect(d.querySelector('.joystick-thumb')),radius=ring.w/2,g=ctx.createRadialGradient(cx,cy,0,cx,cy,radius);g.addColorStop(0,'rgba(35,39,48,.34)');g.addColorStop(1,'rgba(35,39,48,.12)');solid(ring,g,radius);ctx.strokeStyle='rgba(25,29,37,.32)';ctx.lineWidth=1;ctx.stroke();for(var i=0;i<8;i++){var a=i*Math.PI/4;triangle(cx+Math.sin(a)*radius*.84,cy-Math.cos(a)*radius*.84,a,Math.max(2.5,radius*.06),'rgba(20,24,31,.46)',true);}
   var holeSize=ring.w*.40,hole={x:cx-holeSize/2,y:cy-holeSize/2,w:holeSize,h:holeSize};solid(hole,'#050506',holeSize/2);ctx.strokeStyle='rgba(0,0,0,.65)';ctx.lineWidth=2;ctx.stroke();
   var ts=getComputedStyle(d.querySelector('.joystick-thumb')),tx=thumb.x+thumb.w/2,ty=thumb.y+thumb.h/2,t=ctx.createRadialGradient(tx-thumb.w*.13,ty-thumb.h*.18,1,tx,ty,thumb.w/2);t.addColorStop(0,s.getPropertyValue('--direction-light').trim()||'#ff6868');t.addColorStop(.55,s.getPropertyValue('--direction-base').trim()||'#e31a24');t.addColorStop(1,s.getPropertyValue('--direction-edge').trim()||'#9a0d14');ctx.save();ctx.shadowColor='rgba(0,0,0,.4)';ctx.shadowBlur=5;ctx.shadowOffsetY=3;solid(thumb,t,thumb.w/2);ctx.restore();ctx.strokeStyle=ts.borderTopColor;ctx.lineWidth=1;round(thumb,thumb.w/2);ctx.stroke();
  }else{
   // The outer D-pad rectangle includes a 14px transparent hit margin.
   // Draw the original GBA key faces, not that larger touch rectangle.
   var up=rect(d.querySelector('.up')),down=rect(d.querySelector('.down')),left=rect(d.querySelector('.left')),right=rect(d.querySelector('.right')),center=rect(d.querySelector('i'));
   var unit=Math.min(up.w,up.h),base=getComputedStyle(d.querySelector('.up')).backgroundColor,corner=10*unit/46;
   solid({x:center.x,y:center.y-unit,w:center.w,h:center.h+unit*2},base,corner);
   solid({x:center.x-unit,y:center.y,w:center.w+unit*2,h:center.h},base,corner);
   var dirs=['up','right','down','left'];
   dirs.forEach(function(name,i){var el=d.querySelector('.'+name),q=rect(el);if(el.classList.contains('pressed'))solid(q,'#33343a',corner);triangle(q.x+q.w/2,q.y+q.h/2,i*Math.PI/2,Math.min(q.w,q.h)*.15,'#777b82',false);});
   var centerRadius=14*unit/46,centerFace={x:cx-centerRadius,y:cy-centerRadius,w:centerRadius*2,h:centerRadius*2};
   var centerStyle=getComputedStyle(d.querySelector('i'),'::after');solid(centerFace,centerStyle.backgroundColor||'#202025',centerRadius);
   ctx.strokeStyle='rgba(255,255,255,.09)';ctx.lineWidth=1;round(centerFace,centerRadius);ctx.stroke();
   Array.prototype.forEach.call(d.querySelectorAll('.diagonal-mark'),function(mark){var q=rect(mark),style=getComputedStyle(mark);ctx.beginPath();if(mark.classList.contains('diagonal-ul')||mark.classList.contains('diagonal-dr')){ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+q.w,q.y+q.h);}else{ctx.moveTo(q.x,q.y+q.h);ctx.lineTo(q.x+q.w,q.y);}ctx.strokeStyle=style.backgroundColor;ctx.lineWidth=2*unit/46;ctx.lineCap='round';ctx.stroke();ctx.lineCap='butt';});
  }
 }
 function paintButton(b){
  if(cache.fullscreen){
   var r=b.r,pressed=b.el.classList.contains('pressed')||b.el.classList.contains('hold-active');
   var roundKey=b.el.classList.contains('action'),radius=roundKey?r.w/2:b.radius;
   ctx.save();solid(r,pressed?'rgba(255,255,255,.26)':'rgba(20,24,30,.12)',radius);
   round(r,radius);ctx.strokeStyle=pressed?'rgba(255,255,255,.9)':'rgba(255,255,255,.48)';ctx.lineWidth=3;ctx.strokeStyle='rgba(24,27,34,.4)';ctx.stroke();ctx.lineWidth=1.2;ctx.strokeStyle='rgba(255,255,255,.65)';ctx.stroke();
   var label=b.el.querySelector('span')||b.el;
   ctx.font=getComputedStyle(label).font||b.font;ctx.fillStyle='rgba(255,255,255,.9)';
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(b.el.classList.contains('hold-active')?'🔒':label.textContent.trim(),r.x+r.w/2,r.y+r.h/2,r.w-6);
   ctx.restore();return;
  }
 var el=b.el,r=b.r,pressed=el.classList.contains('pressed')||el.classList.contains('active'),action=el.classList.contains('action'),radius=action?r.w/2:b.radius;
  ctx.save();if(action){ctx.shadowColor=b.shadow;ctx.shadowBlur=0;ctx.shadowOffsetY=pressed?1:5;}solid(r,b.bg,radius);ctx.restore();if(b.bw){round(r,radius);ctx.strokeStyle=b.border;ctx.lineWidth=b.bw;ctx.stroke();}
  if(action){var shine=ctx.createLinearGradient(r.x,r.y,r.x,r.y+r.h);shine.addColorStop(0,'rgba(255,255,255,.15)');shine.addColorStop(.4,'rgba(255,255,255,0)');shine.addColorStop(1,pressed?'rgba(0,0,0,.12)':'rgba(0,0,0,0)');solid(r,shine,radius);}
  var label=el.querySelector('span'),ls=getComputedStyle(label||el),text=(label||el).textContent.trim();ctx.fillStyle=ls.color;ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=ls.font||b.font;
  if(el.classList.contains('hold-active')){var size=Math.min(18,r.w*.28),x=r.x+r.w/2,y=r.y+r.h/2;ctx.lineWidth=2;ctx.strokeStyle=ls.color;ctx.beginPath();ctx.arc(x,y-size*.12,size*.28,Math.PI,0);ctx.stroke();solid({x:x-size*.4,y:y,w:size*.8,h:size*.55},ls.color,2);}else ctx.fillText(text,r.x+r.w/2,r.y+r.h/2,r.w-6);
 }
 function writeGamePixels(){
  if(!nativeFrame)return;
  var r=cache.game,x=Math.round(r.x*scale),y=Math.round(r.y*scale),w=Math.max(1,Math.round(r.w*scale)),h=Math.max(1,Math.round(r.h*scale));
  if(pictureFilter==='enhanced'){
   var enhanced=enhanceGameFrame(nativeFrame);
   if(enhanced){
    ctx.save();
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(enhanced,x/scale,y/scale,w/scale,h/scale);
    ctx.restore();
    return;
   }
   enhanceGameFrame=null;
   pictureFilter='original';
   window.dispatchEvent(new Event('gba-picture-filter-fallback'));
  }
  if(!scaledFrame||scaledFrame.width!==w||scaledFrame.height!==h){
   scaledFrame=ctx.createImageData(w,h);mapX=new Int32Array(w);mapY=new Int32Array(h);
   for(var px=0;px<w;px++)mapX[px]=Math.min(239,Math.floor((px+.5)*240/w));
   for(var py=0;py<h;py++)mapY[py]=Math.min(159,Math.floor((py+.5)*160/h))*240;
  }
  var src=new Uint32Array(nativeFrame.data.buffer,nativeFrame.data.byteOffset,240*160),dst=new Uint32Array(scaledFrame.data.buffer);
  for(var row=0;row<h;row++){var readRow=mapY[row],writeRow=row*w;for(var col=0;col<w;col++)dst[writeRow+col]=src[readRow+mapX[col]];}
  ctx.putImageData(scaledFrame,x,y);
  if(pictureFilter==='gb'&&gbMask&&gbMask.naturalWidth){
   ctx.drawImage(gbMask,x/scale,y/scale,w/scale,h/scale);
  }else if(pictureFilter==='crt'){
   if(!drawCrt)drawCrt=window.createGgemuCrt(ctx);
   drawCrt(x/scale,y/scale,w/scale,h/scale);
  }
 }
 window.setConsolePictureFilter=function(filter){
  if(filter==='enhanced'&&!enhanceGameFrame){
   try{enhanceGameFrame=window.createGbaPictureEnhancement();}catch(error){console.warn(error);}
   if(!enhanceGameFrame)filter='original';
  }
  pictureFilter=filter;
  if(filter==='gb'&&!gbMask){
   gbMask=new Image();
   gbMask.addEventListener('load',function(){if(pictureFilter==='gb')paint(true);},{once:true});
   gbMask.src='/gb-player/assets/gb-mask.png';
  }
  paint(true);
  return pictureFilter;
 };
 window.presentGamePixels=function(frame){
  nativeFrame=frame;
  if(!window.GBA_GAME||!window.GBA_GAME.lowLatency){paint(false);return;}
  if(document.hidden||window.consoleRomDecoding)return;
  if(dirty||!cache||cache.gameOverlapped||!tip.hidden){paint(true);return;}
  // Update only the game pixels on the existing visible canvas.
  try{writeGamePixels();window.wholeConsoleInfo.renderedAt=performance.now();}
  catch(error){handlePaintError(error);}
 };
 window.gameConsoleBacking={createImageData:function(w,h){return ctx.createImageData(w,h);},putImageData:function(frame){window.presentGamePixels(frame);},getImageData:function(){return nativeFrame||ctx.createImageData(240,160);}};
 function paint(force){if(document.hidden||window.consoleRomDecoding)return;var now=performance.now();if(!force&&now-lastPaint<31)return;lastPaint=now;try{if(dirty||!cache)rebuild();ctx.setTransform(scale,0,0,scale,0,0);var c=cache,colors=c.shellColors,g=ctx.createLinearGradient(0,0,c.w,c.h);g.addColorStop(0,colors[0]||c.shellBg||'#dddde0');g.addColorStop(1,colors[colors.length-1]||c.shellBg||'#b8b8bd');ctx.fillStyle=g;ctx.fillRect(0,0,c.w,c.h);if(!c.fullscreen){solid({x:c.frame.r.x,y:0,w:c.frame.r.w,h:Math.max(0,c.frame.r.y)+Math.min(26,c.frame.r.h/2)},c.frame.bg,0);solid(c.frame.r,c.frame.bg,c.frame.bottomRadius);}
  writeGamePixels();
  ctx.save();if(c.fullscreen&&c.dpad.classList.contains('joystick-mode'))ctx.globalAlpha=.38;paintDpad();ctx.restore();
  if(!c.fullscreen&&!c.minimal){solid(c.bar.r,c.bar.bg,c.bar.radius);if(c.bar.bw){ctx.strokeStyle=c.bar.border;ctx.lineWidth=c.bar.bw;ctx.stroke();}}c.buttons.forEach(paintButton);
  if(!c.fullscreen&&!c.minimal){ctx.fillStyle=c.brand.color;ctx.font=c.brand.font;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(c.brand.el.textContent,c.brand.r.x+c.brand.r.w/2,c.brand.r.y+c.brand.r.h/2,c.brand.r.w-12);}
  if(visible(tip)){var tr=rect(tip),st=getComputedStyle(tip);solid(tr,st.backgroundColor,0);ctx.font=st.font;ctx.fillStyle=st.color;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(tip.textContent.trim(),tr.x+tr.w/2,tr.y+tr.h/2,tr.w-20);}
  if(c.fullscreen){var toggle=c.toggle,tx=toggle.x+toggle.w/2,ty=toggle.y+toggle.h/2;
  ctx.save();solid(toggle,'rgba(25,28,35,.32)',toggle.w/2);
  round(toggle,toggle.w/2);ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=1;ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,.95)';ctx.lineWidth=1.5;ctx.lineCap='round';
  if(c.minimal){
   ctx.beginPath();ctx.moveTo(tx-4,ty);ctx.lineTo(tx+4,ty);ctx.moveTo(tx,ty-4);ctx.lineTo(tx,ty+4);ctx.stroke();
  }else{
   [-4,0,4].forEach(function(offset){ctx.beginPath();ctx.moveTo(tx-4,ty+offset);ctx.lineTo(tx+4,ty+offset);ctx.stroke();});
  }
  ctx.restore();}
  window.wholeConsoleInfo={width:canvas.width,height:canvas.height,gameRect:{x:c.game.x,y:c.game.y,width:c.game.w,height:c.game.h},landscapeFullscreen:c.fullscreen,minimalHud:c.minimal,renderedAt:now,source:'main-canvas',recordingMode:'visible-console-direct',pixelPath:'typed-array-to-visible-main',intermediateGameCanvas:false};
 }catch(error){handlePaintError(error);}}
 function handlePaintError(error){canvas.style.display='none';window.wholeConsoleError=error.message;}
 function invalidate(){dirty=true;if(!queued){queued=true;requestAnimationFrame(function(){queued=false;paint(true);});}}
 window.setConsoleRecordingBrand=function(active){document.querySelector('.console-brand').textContent=active?'ucg999在线直接玩怀旧游戏':'ucg999游戏历险记';dirty=true;paint(true);};
 window.paintWholeConsole=paint;window.addEventListener('resize',invalidate);document.addEventListener('visibilitychange',invalidate);
 new MutationObserver(function(records){if(records.some(function(r){return r.target!==canvas;}))invalidate();}).observe(shell,{subtree:true,attributes:true,childList:true,characterData:true});
 ['pointerdown','pointerup','pointercancel','keydown','keyup'].forEach(function(type){window.addEventListener(type,invalidate,true);});
 if(typeof ResizeObserver==='function')new ResizeObserver(invalidate).observe(shell);invalidate();
})();
