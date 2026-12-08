(function(){
 'use strict';
 var KEY='captcomm-national-stats-v1',CLOCK='captcomm_play_clock_v1',stats=null,durable=false;
 var lastTick=performance.now(),focused=true,lastPersist=0,nextSync=performance.now()+120000;
 var saving=Promise.resolve(),syncing=null,cache={},seq=0,note='',lastAttempt=-Infinity;
 function bridge(){return window.arcadeCloudRankingBridge;}
 function sdk(){return window.xhs&&window.xhs.miniTool;}
 function safeMs(value){return Number.isFinite(value)&&value>=0&&value<=3600000000000;}
 function valid(row){var c=row&&row.content;return c&&c.version===1&&typeof c.device==='string'&&/^[a-z0-9_]{6,80}$/.test(c.device)&&safeMs(c.elapsedMs)&&Number.isInteger(c.best)&&c.best>=0&&c.best<=99999999;}
 function persist(){
  if(!stats)return Promise.resolve();
  var copy=Object.assign({},stats);
  saving=saving.catch(function(){}).then(function(){return window.gbaSaveStore.saveSetting(KEY,copy);}).then(function(){durable=true;},function(){note='游玩统计暂未写入本机，请保留页面后重试';});
  return saving;
 }
 function foreground(){return !document.hidden&&focused&&!document.querySelector('.utility-menu:not([hidden]),.save-dialog-backdrop:not([hidden]),.cheats-dialog-backdrop:not([hidden]),.cloud-rank-overlay,.card-preview-backdrop,#welcome-overlay');}
 function sample(){
  var now=performance.now(),delta=now-lastTick;lastTick=now;
  var game=window.__arcadeGame;if(!stats||!game||!game.loaded||document.hidden||!focused||typeof game.getLeaderboardSnapshot!=='function')return;
  var value=game.getLeaderboardSnapshot();
  var changed=value.scoreEligible&&value.score!==null&&value.score>stats.best;
  if(changed)stats.best=value.score;
  if(game.paused||!foreground()||!value.playing||value.score===null){if(changed)persist();return;}
  // Use foreground wall time, independent of emulation speed and restored frame counters.
  if(delta>0&&delta<=2500)stats.elapsedMs+=delta;
  if(now-lastPersist>=15000){lastPersist=now;persist();}
  if(now>=nextSync){nextSync=now+120000+Math.random()*30000;sync().catch(function(){});}
 }
 function aggregate(rows,device,ownMs){
  var devices=Object.create(null);
  rows.filter(valid).forEach(function(row){var c=row.content;devices[c.device]=Math.max(devices[c.device]||0,c.elapsedMs);});
  devices[device]=Math.max(devices[device]||0,ownMs);
  return Object.keys(devices).reduce(function(sum,id){return sum+devices[id];},0);
 }
 async function sync(){
  if(syncing)return syncing;
  if(performance.now()-lastAttempt<30000)return {throttled:true};
  lastAttempt=performance.now();
  syncing=(async function(){
   if(!stats)throw new Error('正在读取本机统计，请稍候');
   var b=bridge(),m=await b.capability(['submitScore','getRankList','getMyRank']);
   await persist();
   var total=null,cloudError=null;
   try{
    await b.capability(['queryCloudStorage','addCloudStorage','updateCloudStorage']);
    if(!durable)throw new Error('本机统计未持久化，暂不上传游玩时间');
    var rows=await b.queryAll(m,CLOCK),own=rows.filter(function(row){return valid(row)&&row.content.device===stats.device;}).sort(function(a,c){return c.content.elapsedMs-a.content.elapsedMs;})[0];
    if(own)stats.elapsedMs=Math.max(stats.elapsedMs,own.content.elapsedMs);
    rows.filter(valid).forEach(function(row){stats.best=Math.max(stats.best,row.content.best);});
    var snapshot={version:1,device:stats.device,elapsedMs:Math.floor(stats.elapsedMs),best:stats.best};
    if(!own||own.content.elapsedMs<snapshot.elapsedMs||own.content.best<snapshot.best){
     var result=own?await m.updateCloudStorage({collection:CLOCK,items:[{id:own.id,content:snapshot}]}):await m.addCloudStorage({collection:CLOCK,items:[{content:snapshot}]});
     if(result&&Array.isArray(result.data)&&result.data[0]&&result.data[0].status==='UNKNOWN'){
      var reconciled=await b.queryAll(m,CLOCK);
      if(!reconciled.some(function(row){return valid(row)&&row.content.device===stats.device&&row.content.elapsedMs>=snapshot.elapsedMs&&row.content.best>=snapshot.best;}))throw new Error('游玩时间云同步尚未确认，稍后会重试');
      rows=reconciled;
     }else b.successful(result,1);
    }
    total=aggregate(rows,stats.device,snapshot.elapsedMs);await persist();
   }catch(error){cloudError=error;if(Number(error.errCode)===1006)b.errorText(error);}
   var failures=[];
   if(stats.best>0){
    try{await m.submitScore({board:1,score:stats.best/10000});}
    catch(error){failures.push(error);}
   }
   if(total!==null&&total>0){
    try{await m.submitScore({board:2,score:total/3600000});}
    catch(error){failures.push(error);}
   }
   cache={};
   if(failures.length){if(Number(failures[0].errCode)===1005)b.errorText(failures[0]);throw failures[0];}
   note=cloudError?'分数已同步；游玩时间暂存本机，云同步成功后上榜':'已同步1P最高分与累计有效游玩时间';
   if(cloudError&&stats.best===0)note='游玩时间暂存本机，云同步成功后上榜';
   return {timeSynced:total!==null,totalMs:total};
  })();
  try{return await syncing;}finally{syncing=null;}
 }
 function format(board,value){
  if(!Number.isFinite(value))return '—';
  if(board===1)return Math.round(value*10000).toLocaleString('zh-CN')+' 分';
  var minutes=Math.floor(Math.max(0,value)*60+0.000001);
  return Math.floor(minutes/60)+'小时'+minutes%60+'分钟';
 }
 async function request(m,board){
  if(cache[board]&&Date.now()-cache[board].at<45000)return cache[board];
  for(var attempt=0;attempt<4;attempt++){
   try{
    var pair=await Promise.all([m.getRankList({board:board,period:'all'}),m.getMyRank({board:board,period:'all'})]);
    if(!pair[0]||!Array.isArray(pair[0].data)||!pair[1]||['EXACT','OVER_LIMIT','NO_SCORE','NOT_PARTICIPATING'].indexOf(pair[1].status)<0)throw new Error('榜单返回数据不完整');
    cache[board]={at:Date.now(),list:pair[0].data,mine:pair[1]};return cache[board];
   }catch(error){if(Number(error.errCode)!==2002||attempt===3)throw error;await new Promise(function(resolve){setTimeout(resolve,500*Math.pow(2,attempt));});}
  }
 }
 function open(){
  if(document.querySelector('.cloud-rank-overlay'))return;
  sample();var b=bridge(),modal=b.overlay('全国总榜'),tabs=document.createElement('div'),body=document.createElement('div'),syncNote=document.createElement('p'),selected=1;
  tabs.className='rank-tabs';modal.content.appendChild(tabs);modal.content.appendChild(body);syncNote.className='cloud-small';modal.content.appendChild(syncNote);
  async function load(board){
   selected=board;var current=++seq;body.textContent='正在加载…';
   Array.prototype.forEach.call(tabs.children,function(button){button.setAttribute('aria-pressed',String(Number(button.dataset.board)===board));});
   try{
    var m=await b.capability(['getRankList','getMyRank']),data=await request(m,board);
    if(current!==seq||!modal.wrap.isConnected)return;
    body.textContent='';var mine=document.createElement('p'),v=data.mine;
    mine.textContent=v.status==='EXACT'?'我的排名：'+v.rank+' · '+format(board,v.score):v.status==='OVER_LIMIT'?'我的排名：500+':v.status==='NO_SCORE'?'暂无上榜成绩':'尚未参与';body.appendChild(mine);
    if(!data.list.length){var empty=document.createElement('p');empty.textContent='暂无上榜成绩';body.appendChild(empty);}
    data.list.forEach(function(row){var line=document.createElement('p');line.className='rank-entry';line.textContent=row.rank+'  '+(row.nickname||'游戏玩家')+'  '+format(board,row.score);body.appendChild(line);});
    syncNote.textContent=note||'分数仅统计1P最高分；时长统计前台实际游玩，暂停、菜单和后台不计时。';
   }catch(error){if(current===seq)body.textContent=b.errorText(error);}
  }
  [['分数总榜',1],['游戏时间总榜',2]].forEach(function(pair){var button=document.createElement('button');button.type='button';button.textContent=pair[0];button.dataset.board=String(pair[1]);button.addEventListener('click',function(){load(pair[1]);});tabs.appendChild(button);});
  var refresh=document.createElement('button');refresh.type='button';refresh.textContent='同步我的成绩';
  refresh.addEventListener('click',async function(){if(refresh.disabled)return;refresh.disabled=true;syncNote.textContent='正在同步…';try{await sync();syncNote.textContent=note;await load(selected);}catch(error){syncNote.textContent=b.errorText(error);}finally{refresh.disabled=false;}});modal.content.appendChild(refresh);
  load(1);
 }
 async function init(){
  var existing=null;
  try{existing=await window.gbaSaveStore.loadSetting(KEY);}catch(error){note='本机统计读取失败，暂不覆盖原记录';return;}
  if(existing&&!(existing.version===1&&typeof existing.device==='string'&&/^[a-z0-9_]{6,80}$/.test(existing.device)&&safeMs(existing.elapsedMs)&&Number.isInteger(existing.best)&&existing.best>=0&&existing.best<=99999999)){note='本机统计格式不兼容，暂不覆盖原记录';return;}
  stats=existing||{version:1,device:bridge().token(),elapsedMs:0,best:0};
  await persist();lastTick=performance.now();
  setInterval(sample,1000);
 }
 window.addEventListener('blur',function(){sample();focused=false;persist();});
 window.addEventListener('focus',function(){focused=true;lastTick=performance.now();});
 document.addEventListener('visibilitychange',function(){lastTick=performance.now();if(document.hidden)persist();});
 window.arcadeNationalRanks={open:open,sync:sync,sample:sample,local:function(){return stats?{elapsedMs:stats.elapsedMs,best:stats.best}:null;}};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
