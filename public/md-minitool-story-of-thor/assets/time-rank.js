(function () {
  'use strict';
  var KEY='thor-rank-records-v2',COL='thor_rank_time_v2';
  // Some mobile WebViews report hasFocus()=false while the game is visible.
  // Use actual foreground/focus events rather than that unreliable initial value.
  var stats=null,durable=false,focused=true,lastTick=performance.now();
  var lastPersist=0,nextSync=performance.now()+120000,lastAttempt=-Infinity,lastActive=false;
  var board=1,previousNative=null,tainted=false;var boardNames={1:'游戏时间榜',2:'最高击杀榜',3:'宝石收集榜'};var saving=Promise.resolve(),syncing=null,cache=null,sequence=0,note='';
  function bridge(){return window.arcadeCloudRankingBridge;}
  function valid(value){return value&&value.version===2&&typeof value.device==='string'&&/^[a-z0-9_]{6,80}$/.test(value.device)&&Number.isFinite(value.elapsedMs)&&value.elapsedMs>=0&&value.elapsedMs<=3600000000000&&Number.isInteger(value.kills)&&value.kills>=0&&value.kills<=65535&&Number.isInteger(value.gems)&&value.gems>=0&&value.gems<=60;}
  function active(){
    return !tainted&&!document.hidden&&focused&&window.GENESIS_GAME_BOOTED&&!window.GENESIS_GAME_PAUSED&&!window.MD_EDITING&&!document.querySelector('.save-dialog-backdrop:not([hidden]),.cloud-rank-overlay,.card-preview-backdrop,.welcome-screen,.combo-position-toolbar:not([hidden])');
  }
  function persist(){
    if(!stats)return Promise.resolve();
    var copy=Object.assign({},stats);
    saving=saving.catch(function(){}).then(function(){return window.gbaSaveStore.saveSetting(KEY,copy);}).then(function(){durable=true;},function(){durable=false;note='时长暂未保存到本机，稍后重试；游戏存档不受影响';});
    return saving;
  }
  function sample(){
    var now=performance.now(),delta=now-lastTick;lastTick=now;
    var native=window.MD_NATIVE_STATS.read();var playing=Boolean(stats&&active()&&native&&native.active),wasActive=lastActive;lastActive=playing;var nativeAdvanced=!!(native&&previousNative&&native.ticks>previousNative.ticks);previousNative=native;if(playing&&nativeAdvanced){stats.kills=Math.max(stats.kills,native.kills);stats.gems=Math.max(stats.gems,native.gems);}
    if(!playing||!wasActive||!nativeAdvanced)return;
    // Count foreground wall time, not emulated frames: speed-up and loading saves add no time.
    if(delta>0&&delta<=2500)stats.elapsedMs+=delta;
    if(now-lastPersist>=15000){lastPersist=now;persist();}
    if(now>=nextSync){nextSync=now+120000+Math.random()*30000;sync().catch(function(){});}
  }
  function totalTime(rows,own){
    var devices=Object.create(null);
    rows.forEach(function(row){var c=row.content;if(valid(c))devices[c.device]=Math.max(devices[c.device]||0,c.elapsedMs);});
    devices[own.device]=Math.max(devices[own.device]||0,own.elapsedMs);
    return Object.keys(devices).reduce(function(sum,id){return sum+devices[id];},0);
  }
  async function sync(){
    if(syncing)return syncing;
    if(performance.now()-lastAttempt<30000)return {throttled:true};
    lastAttempt=performance.now();
    syncing=(async function(){
      if(!stats)throw new Error('正在读取本机游玩时长，请稍候');
      var b=bridge(),m=await b.capability(['submitScore','getRankList','getMyRank']);
      await persist();
      if(!durable)throw new Error('时长未保存到本机，本次暂不上榜');
      var total=Math.floor(stats.elapsedMs),cloudMerged=false;
      try{
        await b.capability(['queryCloudStorage','addCloudStorage','updateCloudStorage']);
        var rows=await b.queryAll(m,COL);
        var own=rows.filter(function(row){return valid(row.content)&&row.content.device===stats.device;}).sort(function(a,c){return c.content.elapsedMs-a.content.elapsedMs;})[0];
        if(own)stats.elapsedMs=Math.max(stats.elapsedMs,own.content.elapsedMs);
        var snapshot=Object.assign({},stats,{elapsedMs:Math.floor(stats.elapsedMs)});
        if(!own||own.content.elapsedMs<snapshot.elapsedMs){
          var result=own?await m.updateCloudStorage({collection:COL,items:[{id:own.id,content:snapshot}]}):await m.addCloudStorage({collection:COL,items:[{content:snapshot}]});
          if(result&&Array.isArray(result.data)&&result.data[0]&&result.data[0].status==='UNKNOWN'){
            rows=await b.queryAll(m,COL);
            if(!rows.some(function(row){return valid(row.content)&&row.content.device===snapshot.device&&row.content.elapsedMs>=snapshot.elapsedMs;}))throw new Error('时长同步尚未确认，本机记录保留，稍后重试');
          }else b.successful(result,1);
        }
        total=totalTime(rows,snapshot);cloudMerged=true;
      }catch(error){
        // Cloud saves and ranking are separate capabilities. A cloud permission
        // failure must not block submission of actual, durably saved local time.
        if(Number(error.errCode)===1006)b.errorText(error);
        total=Math.floor(stats.elapsedMs);
      }
      await persist();
      // A dedicated single board: accumulated real play time in hours, never game points.
      if(total>0)await m.submitScore({board:1,score:total/3600000});if(stats.kills>0)await m.submitScore({board:2,score:stats.kills});if(stats.gems>0)await m.submitScore({board:3,score:stats.gems});
      cache=null;note=total<=0?'尚未累计到有效游戏时间，进入游戏后再同步。':'已同步时间、最高击杀和宝石纪录；零值不提交。';
      return {timeSynced:total>0,totalMs:total,cloudMerged:cloudMerged};
    })();
    try{return await syncing;}finally{syncing=null;}
  }
  function format(hours){if(board===2)return Math.floor(hours)+' 击杀';if(board===3)return Math.floor(hours)+' / 60';
    if(!Number.isFinite(hours))return '—';
    var seconds=Math.floor(Math.max(0,hours)*3600+0.00001);
    return Math.floor(seconds/3600)+'小时'+Math.floor(seconds/60)%60+'分钟'+seconds%60+'秒';
  }
  async function request(m){var requestedBoard=board;
    if(cache&&cache.board===requestedBoard&&Date.now()-cache.at<45000)return cache;
    for(var attempt=0;attempt<4;attempt++){
      try{
        var pair=await Promise.all([m.getRankList({board:requestedBoard,period:'all'}),m.getMyRank({board:1,period:'all'})]);
        if(!pair[0]||!Array.isArray(pair[0].data)||!pair[1]||['EXACT','OVER_LIMIT','NO_SCORE','NOT_PARTICIPATING'].indexOf(pair[1].status)<0)throw new Error('排行榜数据不完整，请稍后重试');
        cache={board:requestedBoard,at:Date.now(),list:pair[0].data,mine:pair[1]};return cache;
      }catch(error){if(Number(error.errCode)!==2002||attempt===3)throw error;await new Promise(function(resolve){setTimeout(resolve,500*Math.pow(2,attempt));});}
    }
  }
  function open(){
    if(document.querySelector('.cloud-rank-overlay'))return;
    sample();var b=bridge(),modal=b.overlay('全国排行榜'),panel=modal.content.parentElement,heading=panel.querySelector('h2'),close=panel.querySelector('button');
    var local=(location.hostname==='127.0.0.1'||location.hostname==='localhost'||location.hostname==='[::1]')&&!(window.xhs&&window.xhs.miniTool);
    var demo=false;
    modal.wrap.classList.add('gba-time-rank-overlay');modal.content.className='gba-time-rank-content';close.className='rank-close';close.textContent='×';close.setAttribute('aria-label','关闭排行榜');
    function add(parent,tag,cls,text){var node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;parent.appendChild(node);return node;}
    function nameOf(value){return typeof value==='string'&&value.trim()?Array.from(value.trim()).slice(0,24).join(''):'游戏玩家';}
    function monogram(parent,name){var icon=add(parent,'span','rank-monogram',Array.from(nameOf(name))[0]);icon.setAttribute('aria-hidden','true');}
    heading.textContent='';add(heading,'span','rank-kicker','MD / ALL-TIME');heading.appendChild(document.createTextNode('光之继承者'));add(heading,'span','rank-title-sub','全国总榜');
    var context=add(modal.content,'div','rank-context');add(context,'span','','MD · 每段冒险都值得记录');add(context,'span',demo?'rank-preview-badge':'',demo?'样式预览':'历史总榜');
    var tabs=add(modal.content,'div','rank-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','榜单类型');
    var body=add(modal.content,'div','rank-scroll');body.setAttribute('role','tabpanel');body.id='thor-time-rank-results';
    var mine=add(modal.content,'div','rank-mine'),footer=add(modal.content,'div','rank-footer'),help=add(footer,'p','rank-footnote'),refresh=add(footer,'button','rank-refresh');refresh.type='button';
    function displayMine(value){
      mine.textContent='';monogram(mine,'我');var copy=add(mine,'div','rank-mine-copy');add(copy,'span','rank-mine-label','我的排名');
      var state=value&&value.status,label=state==='EXACT'?'第 '+value.rank+' 名':state==='OVER_LIMIT'?'500+':state==='LOADING'?'加载中…':state==='UNAVAILABLE'?'暂未连接':state==='NO_SCORE'?'等待上榜':'尚未参与';
      add(copy,'strong','rank-mine-status',label);add(mine,'div','rank-mine-value',state==='EXACT'?format(value.score):'—');
    }
    function sampleData(){
      var names=['海拉鲁旅人','缩小帽冒险家','快乐闯关','森林里的风','再来一局','像素收藏家','追光少年','周末不打烊'];
      var hours=[42.5,36.25,28.75,25.5,19.8,17.25,13.5,10.75];
      return {list:names.map(function(name,index){return {rank:index+1,nickname:name,score:hours[index]};}),mine:{status:'EXACT',rank:27,score:7.25}};
    }
    function message(title,detail,retry){
      body.textContent='';body.className='rank-scroll';var box=add(body,'div','rank-message');add(box,'span','rank-message-mark','↯');add(box,'h3','',title);add(box,'p','',detail);
      if(retry){var button=add(box,'button','rank-retry','重新加载');button.type='button';button.addEventListener('click',function(){cache=null;load();});}
    }
    function results(data){
      body.textContent='';body.className='rank-scroll rank-has-results';
      var rows=data.list.filter(function(row){return row&&Number.isInteger(row.rank)&&row.rank>=1&&Number.isFinite(row.score)&&row.score>=0;}).slice().sort(function(a,c){return a.rank-c.rank;});
      if(!rows.length){message('下一段冒险，从你开始','暂无上榜记录，实际游玩后同步你的累计时间。',false);displayMine(data.mine);return;}
      var podium=add(body,'div','rank-podium');podium.setAttribute('aria-label','前三名');
      [2,1,3].forEach(function(place){
        var row=rows.filter(function(r){return r.rank===place;})[0],card=add(podium,'div','rank-podium-card rank-place-'+place);
        if(place===1)add(card,'span','rank-crown','★');monogram(card,row&&row.nickname);add(card,'span','rank-podium-name',row?nameOf(row.nickname):'虚位以待');
        var value=row?format(row.score):'—';
        var time=add(card,'strong','rank-podium-value',value);if(row)time.title=format(row.score);add(card,'span','rank-podium-place',place===1?'CHAMPION':'NO. 0'+place);
      });
      var region=add(body,'div','rank-list-region'),caption=add(region,'div','rank-list-caption');add(caption,'span','','排名 / 玩家');add(caption,'span','',board===1?'累计时长':board===2?'最高击杀':'宝石数量');
      var list=add(region,'ol','rank-list');list.setAttribute('aria-label','游戏时间排名');
      rows.filter(function(row){return row.rank>3;}).forEach(function(row){var line=add(list,'li','rank-player-row');add(line,'span','rank-number',String(row.rank).padStart(2,'0'));monogram(line,row.nickname);add(line,'span','rank-player-name',nameOf(row.nickname));add(line,'strong','rank-player-value',format(row.score));});
      displayMine(data.mine);
    }
    function explain(){help.textContent=demo?'示例数据仅展示样式，不代表真实玩家排名。':note||(tainted?'当前进度用过金手指，暂停记录竞技成绩。':'时间只计前台正常游戏；击杀与宝石取最高值。');}
    async function load(){
      var seq=++sequence;body.setAttribute('aria-busy','true');message('正在读取冒险纪录','请稍候…',false);displayMine({status:'LOADING'});explain();
      try{
        var data;if(demo)data=sampleData();else{var m=await b.capability(['getRankList','getMyRank']);data=await request(m);}
        if(seq!==sequence||!modal.wrap.isConnected)return;
        results(data);explain();
      }catch(error){
        if(seq!==sequence||!modal.wrap.isConnected)return;
        message(local?'等待你的第一份纪录':'排行榜暂时无法连接',local?'本地仅预览界面。在小红书内开通排行榜后，这里会展示对应的真实榜单。':b.errorText(error),!local);displayMine({status:'UNAVAILABLE'});
        
      }finally{if(seq===sequence)body.setAttribute('aria-busy','false');}
    }
    var tab;[1,2,3].forEach(function(id){var btab=add(tabs,'button','',boardNames[id]);btab.type='button';btab.setAttribute('role','tab');btab.setAttribute('aria-selected',String(board===id));btab.setAttribute('aria-pressed',String(board===id));btab.addEventListener('click',function(){board=id;Array.prototype.forEach.call(tabs.children,function(n,i){n.setAttribute('aria-selected',String(i+1===id));n.setAttribute('aria-pressed',String(i+1===id));});load();});if(board===id)tab=btab;});
    refresh.textContent='同步我的纪录';refresh.disabled=demo;
    refresh.addEventListener('click',async function(){if(refresh.disabled)return;refresh.disabled=true;help.textContent='正在同步…';try{var result=await sync();if(result.throttled)note='同步过于频繁，请稍后重试';await load();}catch(error){help.textContent=b.errorText(error);}finally{refresh.disabled=demo;}});
    modal.wrap.addEventListener('click',function(event){if(event.target===modal.wrap)close.click();});
    load();tab.focus();
  }
  async function init(){
    var saved;
    try{saved=await window.gbaSaveStore.loadSetting(KEY);}catch(error){note='旧时长读取失败，暂不覆盖原记录';return;}
    if(saved&&!valid(saved)){note='旧时长格式异常，暂不覆盖原记录';return;}
    stats=saved||{version:2,device:bridge().token(),elapsedMs:0,kills:0,gems:0};
    await persist();lastTick=performance.now();setInterval(sample,1000);
  }
  window.addEventListener('blur',function(){sample();focused=false;persist();});
  window.addEventListener('focus',function(){focused=true;lastTick=performance.now();});
  document.addEventListener('pointerdown',function(){if(!document.hidden&&!focused){focused=true;lastActive=false;lastTick=performance.now();}},true);
  window.addEventListener('pagehide',function(){sample();persist();});
  document.addEventListener('visibilitychange',function(){lastTick=performance.now();if(document.hidden)persist();});
  window.MD_RANK_TRACKER={markCheated:function(){sample();tainted=true;},onLoad:function(value){tainted=!!value||!!(window.MD_CHEAT_BACKEND&&window.MD_CHEAT_BACKEND.isActive());previousNative=null;lastActive=false;lastTick=performance.now();},isTainted:function(){return tainted;}};window.gbaTimeRanks={open:open,sync:sync,sample:sample,local:function(){return stats?Object.assign({},stats):null;}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  if((location.hostname==='127.0.0.1'||location.hostname==='localhost')&&!(window.xhs&&window.xhs.miniTool)&&new URLSearchParams(location.search).get('rank-preview')==='1')window.addEventListener('load',function(){setTimeout(open,0);});
})();
