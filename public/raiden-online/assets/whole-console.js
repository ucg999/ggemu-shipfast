(function(){
 'use strict';
 var shell=document.querySelector('.console-shell'),source=document.getElementById('screen');
 var canvas=document.createElement('canvas');canvas.id='main-canvas';canvas.className='whole-console-canvas';canvas.setAttribute('aria-hidden','true');shell.appendChild(canvas);
 var ctx=canvas.getContext('2d'),cache=null,dirty=true,queued=false,lastPaint=0,scale=1;
 var nativeFrame=null,scaledFrame=null,mapX=null,mapY=null;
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
  cache={w:w,h:h,shellColors:colors(ss.backgroundImage),shellBg:ss.backgroundColor,frame:box(document.querySelector('.screen-frame')),brand:box(document.querySelector('.console-brand')),game:rect(source),bar:box(document.querySelector('.function-bar')),buttons:buttons,dpad:document.querySelector('.dpad'),dpadRect:rect(document.querySelector('.dpad'))};dirty=false;
 }
 function triangle(x,y,angle,size,color,outline){ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(size*.72,size*.55);ctx.lineTo(-size*.72,size*.55);ctx.closePath();if(outline){ctx.strokeStyle=color;ctx.lineWidth=.8;ctx.stroke();}else{ctx.fillStyle=color;ctx.fill();}ctx.restore();}
 function paintDpad(){var d=cache.dpad,r=cache.dpadRect,s=getComputedStyle(d),joystick=d.classList.contains('joystick-mode'),cx=r.x+r.w/2,cy=r.y+r.h/2;
  if(joystick){var ring=rect(d.querySelector('.joystick')),thumb=rect(d.querySelector('.joystick-thumb')),radius=ring.w/2,g=ctx.createRadialGradient(cx,cy,0,cx,cy,radius);g.addColorStop(0,'rgba(35,39,48,.34)');g.addColorStop(1,'rgba(35,39,48,.12)');solid(ring,g,radius);ctx.strokeStyle='rgba(25,29,37,.32)';ctx.lineWidth=1;ctx.stroke();for(var i=0;i<8;i++){var a=i*Math.PI/4;triangle(cx+Math.sin(a)*radius*.84,cy-Math.cos(a)*radius*.84,a,Math.max(2.5,radius*.06),'rgba(20,24,31,.46)',true);}
   var holeSize=ring.w*.40,hole={x:cx-holeSize/2,y:cy-holeSize/2,w:holeSize,h:holeSize};solid(hole,'#050506',holeSize/2);ctx.strokeStyle='rgba(0,0,0,.65)';ctx.lineWidth=2;ctx.stroke();
   var ts=getComputedStyle(d.querySelector('.joystick-thumb')),tx=thumb.x+thumb.w/2,ty=thumb.y+thumb.h/2,t=ctx.createRadialGradient(tx-thumb.w*.13,ty-thumb.h*.18,1,tx,ty,thumb.w/2);t.addColorStop(0,s.getPropertyValue('--direction-light').trim()||'#ff6868');t.addColorStop(.55,s.getPropertyValue('--direction-base').trim()||'#e31a24');t.addColorStop(1,s.getPropertyValue('--direction-edge').trim()||'#9a0d14');ctx.save();ctx.shadowColor='rgba(0,0,0,.4)';ctx.shadowBlur=5;ctx.shadowOffsetY=3;solid(thumb,t,thumb.w/2);ctx.restore();ctx.strokeStyle=ts.borderTopColor;ctx.lineWidth=1;round(thumb,thumb.w/2);ctx.stroke();
  }else{var unit=r.w/3,base=s.getPropertyValue('--direction-base').trim()||'#17171a';solid({x:r.x+unit,y:r.y,w:unit,h:r.h},base,5);solid({x:r.x,y:r.y+unit,w:r.w,h:unit},base,5);var dirs=['up','right','down','left'];dirs.forEach(function(name,i){var el=d.querySelector('.'+name),q=rect(el);if(el.classList.contains('pressed'))solid(q,'#33343a',5);triangle(q.x+q.w/2,q.y+q.h/2,i*Math.PI/2,Math.min(q.w,q.h)*.15,'#777b82',false);});ctx.strokeStyle='rgba(255,255,255,.1)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,unit*.32,0,Math.PI*2);ctx.stroke();for(var n=0;n<4;n++){var an=Math.PI/4+n*Math.PI/2;ctx.beginPath();ctx.moveTo(cx+Math.cos(an)*unit*1.06,cy+Math.sin(an)*unit*1.06);ctx.lineTo(cx+Math.cos(an)*unit*1.25,cy+Math.sin(an)*unit*1.25);ctx.strokeStyle='rgba(40,40,45,.5)';ctx.stroke();}}
 }
 function paintButton(b){var el=b.el,r=b.r,pressed=el.classList.contains('pressed')||el.classList.contains('active'),action=el.classList.contains('action'),radius=action?r.w/2:b.radius;
  ctx.save();if(action){ctx.shadowColor=b.shadow;ctx.shadowBlur=0;ctx.shadowOffsetY=pressed?1:5;}solid(r,b.bg,radius);ctx.restore();if(b.bw){round(r,radius);ctx.strokeStyle=b.border;ctx.lineWidth=b.bw;ctx.stroke();}
  if(action){var shine=ctx.createLinearGradient(r.x,r.y,r.x,r.y+r.h);shine.addColorStop(0,'rgba(255,255,255,.15)');shine.addColorStop(.4,'rgba(255,255,255,0)');shine.addColorStop(1,pressed?'rgba(0,0,0,.12)':'rgba(0,0,0,0)');solid(r,shine,radius);}
  var label=el.querySelector('span'),ls=getComputedStyle(label||el),text=(label||el).textContent.trim();ctx.fillStyle=ls.color;ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=ls.font||b.font;
  if(el.classList.contains('hold-active')){var size=Math.min(18,r.w*.28),x=r.x+r.w/2,y=r.y+r.h/2;ctx.lineWidth=2;ctx.strokeStyle=ls.color;ctx.beginPath();ctx.arc(x,y-size*.12,size*.28,Math.PI,0);ctx.stroke();solid({x:x-size*.4,y:y,w:size*.8,h:size*.55},ls.color,2);}else ctx.fillText(text,r.x+r.w/2,r.y+r.h/2,r.w-6);
 }
 function writeGamePixels(){
  if(!nativeFrame)return;
  var r=cache.game,x=Math.round(r.x*scale),y=Math.round(r.y*scale),w=Math.max(1,Math.round(r.w*scale)),h=Math.max(1,Math.round(r.h*scale));
  if(!scaledFrame||scaledFrame.width!==w||scaledFrame.height!==h){
   scaledFrame=ctx.createImageData(w,h);mapX=new Int32Array(w);mapY=new Int32Array(h);
   for(var px=0;px<w;px++)mapX[px]=Math.min(223,Math.floor((px+.5)*224/w));
   for(var py=0;py<h;py++)mapY[py]=Math.min(255,Math.floor((py+.5)*256/h));
  }
  var src=new Uint32Array(nativeFrame.data.buffer,nativeFrame.data.byteOffset,224*256),dst=new Uint32Array(scaledFrame.data.buffer);
  for(var row=0;row<h;row++){var readRow=mapY[row],writeRow=row*w;for(var col=0;col<w;col++)dst[writeRow+col]=src[mapX[col]*256+(255-readRow)];}
  ctx.putImageData(scaledFrame,x,y);
 }
 var hudAvatars=[],hudNames={};
 function paintPlayerAvatars(){
  hudAvatars=[];var identity=window.raidenPlayerIdentity;if(!identity)return;
  var players=identity.players(window.__arcadeGame),r=cache.game,sx=r.w/224,sy=r.h/256;
  players.forEach(function(entry){
   // Empty space beside 1UP / 2UP, clear of the score digits below them.
   var x=r.x+(entry.player===1?9:151)*sx,y=r.y,size=12*Math.min(sx,sy);
   identity.paintAvatar(ctx,entry.profile,x,y,size);
   var nx=x,ny=cache.frame.r.y+12,nw=Math.max(20,(entry.player===1?r.x+r.w*.49:r.x+r.w-5)-nx),name=entry.profile.name||'',label=name?entry.player+'P · '+name:'';
   ctx.save();ctx.font='500 12px Arial,"Microsoft YaHei",sans-serif';
   var key=label+':'+nw,remember=hudNames[entry.player];
   if(!remember||remember.key!==key){var letters=Array.from(label),shown=label;while(letters.length&&ctx.measureText(shown).width>nw){letters.pop();shown=letters.join('')+'…';}remember=hudNames[entry.player]={key:key,text:shown};}
   ctx.fillStyle='#f1dfb8';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(remember.text,nx,ny);ctx.restore();
   hudAvatars.push({player:entry.player,x:x,y:y,size:size,name:name,label:remember.text,nameRect:{x:nx,y:ny-7,w:nw,h:14}});
  });
 }
 window.presentArcadePixels=function(frame){nativeFrame=frame;paint(false);};
 function paint(force){if(document.hidden)return;var now=performance.now();if(!force&&now-lastPaint<31)return;lastPaint=now;try{if(dirty||!cache)rebuild();ctx.setTransform(scale,0,0,scale,0,0);var c=cache,colors=c.shellColors,g=ctx.createLinearGradient(0,0,c.w,c.h);g.addColorStop(0,colors[0]||c.shellBg||'#dddde0');g.addColorStop(1,colors[colors.length-1]||c.shellBg||'#b8b8bd');ctx.fillStyle=g;ctx.fillRect(0,0,c.w,c.h);var wide=document.body.classList.contains('raiden-wide'),edge=wide?Math.max(0,c.frame.r.x-18):0,right=wide?Math.min(c.w,c.frame.r.x+c.frame.r.w+18):c.w,bottom=Math.max(0,c.frame.r.y+c.frame.r.h);solid({x:edge,y:0,w:right-edge,h:bottom},c.frame.bg,c.frame.bottomRadius);solid({x:edge,y:0,w:right-edge,h:Math.min(26,bottom)},c.frame.bg,0);solid(c.frame.r,c.frame.bg,c.frame.bottomRadius);
  writeGamePixels();
  paintPlayerAvatars();
  paintDpad();if(window.consoleRecordingUI){solid(c.bar.r,c.bar.bg,c.bar.radius);if(c.bar.bw){ctx.strokeStyle=c.bar.border;ctx.lineWidth=c.bar.bw;ctx.stroke();}}c.buttons.forEach(function(b){if(window.consoleRecordingUI||!b.el.closest(".function-bar,.ai-left-actions"))paintButton(b);});
  ctx.fillStyle=c.brand.color;ctx.font=c.brand.font;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(c.brand.el.textContent,c.brand.r.x+c.brand.r.w/2,c.brand.r.y+c.brand.r.h/2,c.brand.r.w-12);
  var tip=document.getElementById('loading-tip');if(visible(tip)){var tr=rect(tip),st=getComputedStyle(tip);solid(tr,st.backgroundColor,0);ctx.font=st.font;ctx.fillStyle=st.color;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(tip.textContent.trim(),tr.x+tr.w/2,tr.y+tr.h/2,tr.w-20);}
  window.wholeConsoleInfo={width:canvas.width,height:canvas.height,renderedAt:now,source:'main-canvas',recordingMode:'visible-console-direct',pixelPath:'typed-array-to-visible-main',intermediateGameCanvas:false,playerAvatars:hudAvatars};
 }catch(error){canvas.style.display='none';window.wholeConsoleError=error.message;}}
 function invalidate(){dirty=true;if(!queued){queued=true;requestAnimationFrame(function(){queued=false;paint(true);});}}
 window.setConsoleRecordingBrand=function(active){window.consoleRecordingUI=!!active;document.documentElement.classList.toggle("console-recording-ui",!!active);document.querySelector('.console-brand').textContent=active?'ucg999在线直接玩怀旧游戏':'ucg999游戏历险记';dirty=true;paint(true);};
 window.paintWholeConsole=paint;window.addEventListener('resize',invalidate);document.addEventListener('visibilitychange',invalidate);
 new MutationObserver(function(records){if(records.some(function(r){return r.target!==canvas;}))invalidate();}).observe(shell,{subtree:true,attributes:true,childList:true,characterData:true});
 ['pointerdown','pointerup','pointercancel','keydown','keyup'].forEach(function(type){window.addEventListener(type,invalidate,true);});
 if(typeof ResizeObserver==='function')new ResizeObserver(invalidate).observe(shell);invalidate();
})();
