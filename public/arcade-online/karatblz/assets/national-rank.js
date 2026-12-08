(function(){
 'use strict';
 var KEY='karatblz-national-stats-v1',CLOCK='karatblz_play_clock_v1',stats=null,durable=false;
 var lastTick=performance.now(),focused=true,lastPersist=0,nextSync=performance.now()+120000;
 var saving=Promise.resolve(),syncing=null,cache={},seq=0,note='',lastAttempt=-Infinity,wasPlaying=false;
 function bridge(){return window.arcadeCloudRankingBridge;}
 function sdk(){return window.xhs&&window.xhs.miniTool;}
 function safeMs(value){return Number.isFinite(value)&&value>=0&&value<=3600000000000;}
 function valid(row){var c=row&&row.content;return c&&c.version===1&&typeof c.device==='string'&&/^[a-z0-9_]{6,80}$/.test(c.device)&&safeMs(c.elapsedMs)&&Number.isInteger(c.best)&&c.best>=0&&c.best<=99999999;}
 function persist(){
  if(!stats)return Promise.resolve();
  var copy=Object.assign({},stats);
  saving=saving.catch(function(){}).then(function(){return window.gbaSaveStore.saveSetting(KEY,copy);}).then(function(){durable=true;},function(){durable=false;note='游玩统计暂未写入本机，请保留页面后重试';});
  return saving;
 }
 function foreground(){return !document.hidden&&focused&&!document.querySelector('.utility-menu:not([hidden]),.save-dialog-backdrop:not([hidden]),.cheats-dialog-backdrop:not([hidden]),.cloud-rank-overlay,.card-preview-backdrop,.karatblz-avatar-dialog:not([hidden]),.combo-position-toolbar:not([hidden]),#welcome-overlay');}
 function sample(){
  var now=performance.now(),delta=now-lastTick;lastTick=now;
  var game=window.__arcadeGame;if(!stats||!game||!game.loaded||document.hidden||!focused||typeof game.getLeaderboardSnapshot!=='function')return;
  var value=game.getLeaderboardSnapshot();
  var changed=value.scoreEligible&&value.score!==null&&value.score>stats.best;
  if(changed)stats.best=value.score;
  if(game.paused||!foreground()||!value.playing||value.score===null){
   if(changed)persist();
   if(wasPlaying&&!value.playing){wasPlaying=false;persist();autoSync();}
   return;
  }
  wasPlaying=true;
  // Use foreground wall time, independent of emulation speed and restored frame counters.
  if(delta>0&&delta<=2500)stats.elapsedMs+=delta;
  if(changed||now-lastPersist>=15000){lastPersist=now;persist();}
  if(now>=nextSync){nextSync=now+120000+Math.random()*30000;autoSync();}
 }
 function autoSync(){
  var game=window.__arcadeGame,value=game&&game.loaded&&typeof game.getLeaderboardSnapshot==='function'?game.getLeaderboardSnapshot():null;
  // Flush the native peak before leaving, without adding background time.
  if(stats&&value&&value.scoreEligible&&value.score!==null&&value.score>stats.best){stats.best=value.score;persist();}
  var m=sdk();if(!m||typeof m.submitScore!=='function'||!stats||stats.best<=0&&stats.elapsedMs<=0)return;
  sync().catch(function(error){note=(bridge().errorText(error)||'成绩尚未同步')+'；本地纪录已保留，可稍后重试';});
 }
 function aggregate(rows,device,ownMs){
  var devices=Object.create(null);
  rows.filter(valid).forEach(function(row){var c=row.content;devices[c.device]=Math.max(devices[c.device]||0,c.elapsedMs);});
  devices[device]=Math.max(devices[device]||0,ownMs);
  return Object.keys(devices).reduce(function(sum,id){return sum+devices[id];},0);
 }
 async function sync(){
  if(window.ARCADE_RANKING_PENDING)throw new Error("Karate Blazers计分尚在适配中，测试版暂不提交成绩");
  if(syncing)return syncing;
  if(performance.now()-lastAttempt<30000)return {throttled:true};
  lastAttempt=performance.now();
  syncing=(async function(){
   if(!stats)throw new Error(note||'正在读取本机统计，请稍候');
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
    total=aggregate(rows,stats.device,snapshot.elapsedMs);if(!safeMs(total))throw new Error('累计游玩时间异常，本次不提交时长');await persist();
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
   if(!failures.length)nameForPlayer().catch(function(){});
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
    cache[board]={at:Date.now(),list:pair[0].data,mine:pair[1]};if(board===1)window.dispatchEvent(new CustomEvent('karatblz-own-rank-name',{detail:{name:confirmedOwnName(cache[board])}}));return cache[board];
   }catch(error){if(Number(error.errCode)!==2002||attempt===3)throw error;await new Promise(function(resolve){setTimeout(resolve,500*Math.pow(2,attempt));});}
  }
 }
 function confirmedOwnName(data){
  var mine=data&&data.mine;if(!mine||mine.status!=='EXACT'||!Number.isInteger(mine.rank)||mine.rank<1||mine.rank>100||!Number.isFinite(mine.score))return null;
  if(data.list.filter(function(item){return item.score===mine.score;}).length!==1)return null;
  var row=data.list.filter(function(item){return item.rank===mine.rank&&item.score===mine.score;})[0];
  return row?uniqueNames([row])[0]||null:null;
 }
 var ownNamePending=null;
 async function nameForPlayer(){
  if(cache[1]&&Date.now()-cache[1].at<45000)return confirmedOwnName(cache[1]);
  if(ownNamePending)return ownNamePending;
  var m=sdk();if(!m||typeof m.getRankList!=='function'||typeof m.getMyRank!=='function')return null;
  ownNamePending=(async function(){try{m=await bridge().capability(['getRankList','getMyRank']);return confirmedOwnName(await request(m,1));}catch(error){if(Number(error.errCode)===1005)bridge().errorText(error);return null;}})();
  try{return await ownNamePending;}finally{ownNamePending=null;}
 }
 var companionNamesPending=null,companionNamesAt=-Infinity,companionNames=[];
 async function namesForCompanion(){
  if(cache[1]&&Date.now()-cache[1].at<45000)return uniqueNames(cache[1].list);
  if(companionNamesPending)return companionNamesPending;
  if(Date.now()-companionNamesAt<60000)return companionNames.slice();
  companionNamesAt=Date.now();
  companionNamesPending=(async function(){
   try{
    var m=await bridge().capability(['getRankList']);
    // Reuse the public name contract only; no extra profile collection/storage.
    var data=await m.getRankList({board:1,period:'all'});
    if(!data||!Array.isArray(data.data))throw new Error('榜单返回数据不完整');
    companionNames=uniqueNames(data.data);
   }catch(error){companionNames=[];if(Number(error.errCode)===1005)bridge().errorText(error);}
   return companionNames.slice();
  })();
  try{return await companionNamesPending;}finally{companionNamesPending=null;}
 }
 function uniqueNames(rows){var seen=Object.create(null),names=[];rows.slice(0,100).forEach(function(row){
  if(!row||typeof row.nickname!=='string')return;
  var name=Array.from(row.nickname.replace(/[\x00-\x1f\x7f]/g,'').trim()).slice(0,24).join('');
  if(name&&!seen[name]){seen[name]=true;names.push(name);}
 });return names;}
 function open(){
  if(document.querySelector('.cloud-rank-overlay'))return;
  sample();var b=bridge(),modal=b.overlay('全国总榜'),panel=modal.content.parentElement,heading=panel.querySelector('h2'),close=panel.querySelector('button'),selected=1;
  var local=(location.hostname==='127.0.0.1'||location.hostname==='localhost'||location.hostname==='[::1]')&&!sdk();
  var demo=local&&new URLSearchParams(location.search).get('rank-preview')==='1';
  modal.wrap.classList.add('karatblz-rank-overlay');modal.content.className='karatblz-rank-content';close.className='rank-close';close.textContent='×';close.setAttribute('aria-label','关闭排行榜');
  heading.textContent='';add(heading,'span','rank-kicker','ARCADE / ALL-TIME');heading.appendChild(document.createTextNode('Karate Blazers'));add(heading,'span','rank-title-sub','全国总榜');
  var context=add(modal.content,'div','rank-context');add(context,'span','','每一次出击，都值得被记住');add(context,'span',demo?'rank-preview-badge':'',demo?'样式预览':'历史总榜');
  var tabs=add(modal.content,'div','rank-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','榜单类型');
  var body=add(modal.content,'div','rank-scroll');body.setAttribute('role','tabpanel');body.id='karatblz-rank-results';
  var mine=add(modal.content,'div','rank-mine'),footer=add(modal.content,'div','rank-footer'),syncNote=add(footer,'p','rank-footnote'),refresh=add(footer,'button','rank-refresh');refresh.type='button';
  function add(parent,tag,cls,text){var node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;parent.appendChild(node);return node;}
  function monogram(parent,name){var icon=add(parent,'span','rank-monogram',Array.from(name||'游戏玩家')[0]);icon.setAttribute('aria-hidden','true');}
  function displayMine(value,board){
   mine.textContent='';monogram(mine,'我');var copy=add(mine,'div','rank-mine-copy');add(copy,'span','rank-mine-label','我的排名');
   var status=value&&value.status,rank=status==='EXACT'?'第 '+value.rank+' 名':status==='OVER_LIMIT'?'500+':status==='LOADING'?'加载中…':status==='UNAVAILABLE'?'暂未连接':status==='NO_SCORE'?'等待上榜':'尚未参与';
   add(copy,'strong','rank-mine-status',rank);add(mine,'div','rank-mine-value',status==='EXACT'?format(board,value.score):'—');
  }
  function sampleData(board){
   var names=['像素飞行员','街机老玩家','快乐闯关','一枚游戏币','晚风驾驶舱','再来一局','追光少年','周末不打烊'];
   var values=board===1?[268,235.8,198.6,165.2,142.8,118.4,96.5,88.1]:[42.5,36.25,28.75,25.5,19.8,17.25,13.5,10.75];
   return {list:names.map(function(name,index){return {rank:index+1,nickname:name,score:values[index]};}),mine:{status:'EXACT',rank:27,score:board===1?51.6:7.25}};
  }
  function message(title,detail,retry){body.textContent='';body.className='rank-scroll';var box=add(body,'div','rank-message');add(box,'span','rank-message-mark','↯');add(box,'h3','',title);add(box,'p','',detail);if(retry){var button=add(box,'button','rank-retry','重新加载');button.type='button';button.addEventListener('click',function(){cache={};load(selected);});}}
  function results(data,board){
   body.textContent='';body.className='rank-scroll rank-has-results';
   var rows=data.list.slice().sort(function(a,c){return a.rank-c.rank;});
   if(!rows.length){message('下一个纪录，由你创造',window.ARCADE_RANKING_PENDING?'本游戏计分接入中，暂不提交成绩。':'暂无上榜成绩，完成游戏后同步你的纪录。');displayMine(data.mine,board);return;}
   var podium=add(body,'div','rank-podium');podium.setAttribute('aria-label','前三名');
   [2,1,3].forEach(function(place){var row=rows.filter(function(r){return r.rank===place;})[0],card=add(podium,'div','rank-podium-card rank-place-'+place);if(place===1)add(card,'span','rank-crown','★');monogram(card,row&&row.nickname);add(card,'span','rank-podium-name',row?(row.nickname||'游戏玩家'):'虚位以待');var value=row?(board===1?Math.round(row.score*10000).toLocaleString('zh-CN'):row.score>=1?Math.round(row.score*10)/10+' 小时':Math.floor(row.score*60)+' 分钟'):'—';var score=add(card,'strong','rank-podium-value',value);if(row)score.title=format(board,row.score);add(card,'span','rank-podium-place',place===1?'CHAMPION':'NO. 0'+place);});
   var region=add(body,'div','rank-list-region'),caption=add(region,'div','rank-list-caption');add(caption,'span','','排名 / 玩家');add(caption,'span','',board===1?'最高分':'累计时长');var list=add(region,'ol','rank-list');list.setAttribute('aria-label',board===1?'分数排名':'时长排名');
   rows.filter(function(row){return row.rank>3;}).forEach(function(row){var line=add(list,'li','rank-player-row');add(line,'span','rank-number',String(row.rank).padStart(2,'0'));monogram(line,row.nickname);add(line,'span','rank-player-name',row.nickname||'游戏玩家');add(line,'strong','rank-player-value',format(board,row.score));});
   displayMine(data.mine,board);
  }
  function explain(){syncNote.textContent=demo?'示例数据仅展示样式，不代表真实玩家排名。':window.ARCADE_RANKING_PENDING?'本游戏计分接入中，暂不提交成绩。':note||'仅统计1P最高分和有效游玩时间。';}
  async function load(board){
   selected=board;var current=++seq;body.setAttribute('aria-busy','true');message('正在读取纪录','请稍候…',false);displayMine({status:'LOADING'},board);explain();
   Array.prototype.forEach.call(tabs.children,function(button){var active=Number(button.dataset.board)===board;button.setAttribute('aria-selected',String(active));button.setAttribute('aria-pressed',String(active));});
   try{
    var data;if(demo)data=sampleData(board);else{var m=await b.capability(['getRankList','getMyRank']);data=await request(m,board);}
    if(current!==seq||!modal.wrap.isConnected)return;results(data,board);explain();
   }catch(error){if(current!==seq||!modal.wrap.isConnected)return;message(local?'等待你的第一份纪录':'排行榜暂时无法连接',local?'小红书内开通排行榜后，这里将展示真实成绩。':b.errorText(error),!local);displayMine({status:'UNAVAILABLE'},board);if(local){var preview=add(body.querySelector('.rank-message'),'button','rank-retry','查看样式示例');preview.type='button';preview.addEventListener('click',function(){demo=true;context.lastChild.className='rank-preview-badge';context.lastChild.textContent='样式预览';refresh.disabled=true;refresh.textContent='示例预览';load(selected);});}}
   finally{if(current===seq)body.setAttribute('aria-busy','false');}
  }
  [['分数榜',1],['时长榜',2]].forEach(function(pair){var button=add(tabs,'button','',pair[0]);button.type='button';button.dataset.board=String(pair[1]);button.setAttribute('role','tab');button.setAttribute('aria-controls',body.id);button.addEventListener('click',function(){load(pair[1]);});});
  refresh.textContent=demo?'示例预览':window.ARCADE_RANKING_PENDING?'计分接入中':'同步成绩';refresh.disabled=demo||!!window.ARCADE_RANKING_PENDING;
  refresh.addEventListener('click',async function(){if(refresh.disabled)return;refresh.disabled=true;syncNote.textContent='正在同步…';try{await sync();await load(selected);}catch(error){syncNote.textContent=b.errorText(error);}finally{refresh.disabled=demo||!!window.ARCADE_RANKING_PENDING;}});
  modal.wrap.addEventListener('click',function(event){if(event.target===modal.wrap)close.click();});
  load(1);tabs.firstChild.focus();
 }
 async function init(){
  var existing=null;
  try{existing=await window.gbaSaveStore.loadSetting(KEY);}catch(error){note='本机统计读取失败，暂不覆盖原记录';return;}
  if(existing&&!(existing.version===1&&typeof existing.device==='string'&&/^[a-z0-9_]{6,80}$/.test(existing.device)&&safeMs(existing.elapsedMs)&&Number.isInteger(existing.best)&&existing.best>=0&&existing.best<=99999999)){note='本机统计格式不兼容，暂不覆盖原记录';return;}
  stats=existing||{version:1,device:bridge().token(),elapsedMs:0,best:0};
  await persist();lastTick=performance.now();
  setInterval(sample,1000);
 }
 window.addEventListener('blur',function(){sample();focused=false;persist();autoSync();});
 window.addEventListener('focus',function(){focused=true;lastTick=performance.now();});
 document.addEventListener('visibilitychange',function(){lastTick=performance.now();if(document.hidden){persist();autoSync();}});
 window.arcadeNationalRanks={nameForPlayer:nameForPlayer,namesForCompanion:namesForCompanion,open:open,sync:sync,sample:sample,local:function(){return stats?{elapsedMs:stats.elapsedMs,best:stats.best}:null;}};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
 if((location.hostname==='127.0.0.1'||location.hostname==='localhost')&&!sdk()&&new URLSearchParams(location.search).get('rank-preview')==='1')window.addEventListener('load',function(){setTimeout(open,0);});
})();
