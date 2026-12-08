(function(){
 'use strict';
 // Presentation identities are transient NPC labels, never leaderboard entries.
 var usedNames=Object.create(null),usedAvatars=Object.create(null),pool=[],pending=null,current=null,coinProfile=null,ownCoinProfile=null,serial=0,timer=0;
 var salt=Date.now().toString(36)+Math.random().toString(36).slice(2),banner=null;
 function hash(text){var h=2166136261;for(var i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
 function refresh(){
  if(pending)return pending;
  var ranks=window.arcadeNationalRanks;
  if(!ranks||typeof ranks.namesForCompanion!=='function')return Promise.resolve();
  pending=Promise.resolve().then(function(){return ranks.namesForCompanion();}).then(function(names){pool=names.filter(function(name){return typeof name==='string'&&!usedNames[name];});},function(){}).then(function(){pending=null;});
  return pending;
 }
 function choose(){
  var fixed=window.UcgCompanionGate?.nameFor(2);if(fixed){var seed=hash(fixed);return {name:fixed,source:"companion",pattern:(seed%6)+":"+((seed>>>3)&32767),seed:seed};}
  serial++;
  var available=pool.filter(function(name){return !usedNames[name]&&(!selfProfile||name!==selfProfile.name);}),name,source;
  if(available.length){name=available[Math.floor(Math.random()*available.length)];source='ranking';}
  else{name='游客';source='guest';}
  usedNames[name]=true;
  var seed=hash(salt+':'+name+':'+serial),pattern;
  do{pattern=(seed%6)+':'+((seed>>>3)&32767);if(usedAvatars[pattern])seed=(seed+7919)>>>0;else break;}while(true);
  usedAvatars[pattern]=true;
  return {name:name,source:source,pattern:pattern,seed:seed};
 }
 function pattern(profile,rect){
  var seed=profile.seed,palettes=[['#d9ecff','#3777b9'],['#ffe2d5','#c96648'],['#e4dfff','#7554ab'],['#daf0de','#438466'],['#fff0be','#af802c'],['#f8dfee','#af5489']],p=palettes[seed%6];
  rect(0,0,48,48,p[0]);var bits=(seed>>>3)&32767;
  for(var y=0;y<5;y++)for(var x=0;x<3;x++)if(bits&(1<<(y*3+x))){rect(9+x*6,9+y*6,6,6,p[1]);if(x<2)rect(9+(4-x)*6,9+y*6,6,6,p[1]);}
  rect(16,20,4,4,'#202331');rect(28,20,4,4,'#202331');
 }
 function avatar(profile){
  if(profile.source==="companion"){var photo=document.createElement("img");photo.src=window.UcgCompanionGate.avatarFor(2);photo.alt=profile.name;photo.width=photo.height=48;photo.style.cssText="width:100%;height:100%;object-fit:cover;border-radius:50%";return photo;}
  var ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 48 48');svg.setAttribute('aria-hidden','true');
  pattern(profile,function(x,y,w,h,fill){var r=document.createElementNS(ns,'rect');r.setAttribute('x',x);r.setAttribute('y',y);r.setAttribute('width',w);r.setAttribute('height',h);r.setAttribute('fill',fill);svg.appendChild(r);});return svg;
 }
 function paintAvatar(ctx,profile,x,y,size){
  if(profile.source==="companion")profile.image=window.UcgCompanionGate?.imageFor(2);
  ctx.save();ctx.beginPath();ctx.arc(x+size/2,y+size/2,size/2,0,Math.PI*2);ctx.clip();
  if(profile.image&&profile.image.complete)ctx.drawImage(profile.image,x,y,size,size);
  else{ctx.translate(x,y);ctx.scale(size/48,size/48);pattern(profile,function(a,b,w,h,color){ctx.fillStyle=color;ctx.fillRect(a,b,w,h);});}
  ctx.restore();ctx.save();ctx.beginPath();ctx.arc(x+size/2,y+size/2,size/2,0,Math.PI*2);ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=Math.max(.6,size*.045);ctx.stroke();ctx.restore();
 }
 var selfProfile={name:'',platformName:'',source:'local',seed:hash('1P:'+salt)},avatarSetting='raiden-own-avatar-v1';
 function cleanName(value){return Array.from(String(value||'').replace(/[\x00-\x1f\x7f]/g,'').trim()).slice(0,20).join('');}
 function updateOwnName(){selfProfile.name=window.UcgArcadePlayerIdentity?.getName()||'游客';if(ownCoinProfile)ownCoinProfile.name=selfProfile.name;if(selfProfile.name)usedNames[selfProfile.name]=true;repaint();}
  function reserveOwn(){usedAvatars[(selfProfile.seed%6)+':'+((selfProfile.seed>>>3)&32767)]=true;}
 reserveOwn();
 function repaint(){if(window.paintWholeConsole)window.paintWholeConsole(true);}
 function restoreOwn(value){
  if(!value||value.version!==1||!Number.isInteger(value.seed)||value.seed<0||value.seed>4294967295)return;
  selfProfile.seed=value.seed;reserveOwn();
  if(typeof value.photo==='string'&&value.photo.indexOf('data:image/png;base64,')===0&&value.photo.length<100000){var img=new Image();img.onload=function(){selfProfile.image=img;repaint();};img.src=value.photo;}
  repaint();
 }
 if(window.gbaSaveStore)window.gbaSaveStore.loadSetting(avatarSetting).then(function(value){if(value)restoreOwn(value);else return window.gbaSaveStore.saveSetting(avatarSetting,{version:1,seed:selfProfile.seed});}).catch(function(){});
 window.raidenPlayerIdentity={paintAvatar:paintAvatar,players:function(game){
  if(!game||!game.loaded||!game.core||!game.hasPaidStart||!game.getLeaderboardSnapshot().playing)return [];
  var m=game.core,r=m._ramview(0),ram=m.HEAPU8,players=[];
  if(ram[r+0xb83]||ram[r+0xb84])players.push({player:1,profile:ownCoinProfile||(ownCoinProfile=Object.assign({},selfProfile))});
  if(current&&(ram[r+0xba9]||ram[r+0xbaa]))players.push({player:2,profile:current});
  return players;
 }};
 var picker=null,stagedPhoto=null,stagedDefault=false;
 function avatarPicker(){
  if(picker)return picker;
  picker=document.createElement('div');picker.className='raiden-avatar-dialog';picker.hidden=true;
  picker.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="own-avatar-title"><h2 id="own-avatar-title">我的头像</h2><canvas width="96" height="96" role="img" aria-label="我的头像预览"></canvas><p class="avatar-picker-status">选择照片，显示在1UP旁</p><input type="file" accept="image/*" hidden><button type="button" data-avatar-pick>从相册选择</button><button type="button" data-avatar-default>使用默认头像</button><p class="avatar-picker-note">仅保存在本机，用于1P显示</p><div class="avatar-picker-actions"><button type="button" data-avatar-cancel>取消</button><button type="button" data-avatar-save>确定</button></div></section>';
  document.body.appendChild(picker);
  var preview=picker.querySelector('canvas'),context=preview.getContext('2d'),file=picker.querySelector('input[type="file"]'),status=picker.querySelector('.avatar-picker-status'),save=picker.querySelector('[data-avatar-save]');
  function close(){picker.hidden=true;file.value='';document.querySelector('[data-action="player-avatar"]').focus();}
  picker.querySelector('[data-avatar-cancel]').addEventListener('click',close);
  picker.addEventListener('click',function(event){if(event.target===picker)close();});
  picker.addEventListener('keydown',function(event){if(event.key==='Escape'){event.preventDefault();close();}});
  picker.querySelector('[data-avatar-pick]').addEventListener('click',function(){file.click();});
  picker.querySelector('[data-avatar-default]').addEventListener('click',function(){stagedPhoto=null;stagedDefault=true;context.clearRect(0,0,96,96);paintAvatar(context,{seed:selfProfile.seed},0,0,96);status.textContent='已选择默认头像';});
  file.addEventListener('change',function(){
   var chosen=file.files&&file.files[0];if(!chosen)return;
   if(chosen.size>12*1024*1024){status.textContent='请选择12MB以内的图片';return;}
   var url=URL.createObjectURL(chosen),img=new Image();
   img.onload=function(){
    URL.revokeObjectURL(url);if(picker.hidden)return;
    if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>24000000){status.textContent='图片尺寸过大，请先裁剪后再选择';return;}
    var side=Math.min(img.naturalWidth,img.naturalHeight);context.clearRect(0,0,96,96);context.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,96,96);
    // This is the visible preview canvas, not a hidden/offscreen render target.
    stagedPhoto=preview.toDataURL('image/png');stagedDefault=false;status.textContent='已居中裁剪，点确定保存';
   };
   img.onerror=function(){URL.revokeObjectURL(url);status.textContent='图片无法读取，请换一张重试';};img.src=url;
  });
  save.addEventListener('click',function(){
   if(!stagedPhoto&&!stagedDefault){close();return;}
   var value={version:1,seed:selfProfile.seed};if(stagedPhoto)value.photo=stagedPhoto;
   save.disabled=true;status.textContent='正在保存头像…';
   Promise.resolve().then(function(){return window.gbaSaveStore.saveSetting(avatarSetting,value);}).then(function(){
    if(!value.photo){selfProfile.image=null;repaint();}else restoreOwn(value);
    close();
   }).catch(function(){status.textContent='头像未能保存，请重试';}).then(function(){save.disabled=false;});
  });return picker;
 }
 document.addEventListener('click',function(event){
  if(!event.target.closest('[data-action="player-avatar"]'))return;
  var dialog=avatarPicker();stagedPhoto=null;stagedDefault=false;dialog.hidden=false;
  var canvas=dialog.querySelector('canvas'),context=canvas.getContext('2d');context.clearRect(0,0,96,96);paintAvatar(context,selfProfile,0,0,96);
  dialog.querySelector('.avatar-picker-status').textContent='选择照片，显示在1UP旁';dialog.querySelector('[data-avatar-pick]').focus();
 });
 function selectForJoin(){var fixed=window.UcgCompanionGate?.nameFor(2);if(fixed&&current?.name!==fixed){current=choose();coinProfile=current;}
  if(current)return;
  current=coinProfile||(coinProfile=choose());
 }
 function beginCredit(){
  ownCoinProfile=Object.assign({},selfProfile);
  coinProfile=current?choose():null;
  if(current)current=coinProfile;
  repaint();
 }
 window.addEventListener("raiden-credit-used",beginCredit);
 window.addEventListener("raiden-round-start",beginCredit);
 function ensureBanner(){
  if(banner)return banner;
  banner=document.createElement('div');banner.className='raiden-companion-banner';banner.hidden=true;banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');
  banner.innerHTML='<span class="companion-avatar"></span><span class="companion-banner-copy"><strong></strong><span class="companion-banner-state"></span></span>';
  document.body.appendChild(banner);return banner;
 }
 function hide(){clearTimeout(timer);if(banner)banner.hidden=true;}
 function show(phase){
  var game=window.__arcadeGame;
  if(!game||!game.hasPaidStart||!game.getLeaderboardSnapshot().playing){hide();return;}
  var el=ensureBanner();clearTimeout(timer);var picture=el.querySelector('.companion-avatar');while(picture.firstChild)picture.removeChild(picture.firstChild);picture.appendChild(avatar(current));
  el.querySelector('strong').textContent=current.name;
  el.querySelector('.companion-banner-state').textContent=phase==='connecting'?'玩家正在连接…':current.returning?'回来了，继续一起出击':'已加入 2P，一起出击';
  el.setAttribute('data-phase',phase);el.hidden=false;
  if(phase==='joined')timer=setTimeout(hide,3800);
 }
 window.addEventListener('raiden-companion-state',function(event){
  var phase=event.detail&&event.detail.phase;
  if(phase==='scheduled'){refresh();return;}
  if(phase==='connecting'){selectForJoin();if(window.__arcadeGame&&window.__arcadeGame.midJoinRestoring){hide();return;}show(phase);return;}
  if(phase==='joined'){selectForJoin();if(window.__arcadeGame&&window.__arcadeGame.midJoinRestoring){hide();return;}show(phase);return;}
    if(phase==='departed'){hide();if(coinProfile)coinProfile.returning=true;current=null;return;}
  if(phase==='reset'||phase==='disabled'){hide();current=null;}
 });
 window.UcgArcadePlayerIdentity?.subscribe(updateOwnName);
})();
