(function(){
  'use strict';
  var KEY='sf2cemtbd-native-high-score-v1',record=null,loaded=false,readable=false,pending=[];
  var revision=0,durable=-1,writing=Promise.resolve(),timer=0,syncTimer=0,sending=null,lastAttempt=-Infinity,notice='';
  function valid(r){return r&&r.version===1&&Number.isInteger(r.character)&&r.character>=0&&r.character<12&&Number.isInteger(r.points)&&r.points>0&&r.points<=9999999;}
  function persist(){
    if(!record||!readable)return writing;
    var copy=Object.assign({},record),savedRevision=revision;
    writing=writing.catch(function(){}).then(function(){return window.gbaSaveStore.saveSetting(KEY,copy);}).then(function(){return window.gbaSaveStore.loadSetting(KEY);}).then(function(saved){
      if(!valid(saved)||saved.points!==copy.points||saved.character!==copy.character)throw new Error('最高得分回读校验失败');
      durable=Math.max(durable,savedRevision);notice='最高得分已保存在本机。';
    }).catch(function(){notice='最高得分暂未保存成功，请稍后重试；原挑战纪录不受影响。';});
    return writing;
  }
  function flush(){clearTimeout(timer);timer=0;return persist();}
  function remember(value){
    var next=value&&{version:1,character:value.character,points:value.points};
    if(!valid(next)||!readable||record&&next.points<=record.points)return;
    record=next;revision++;
    if(!timer)timer=setTimeout(function(){timer=0;persist();},5000);
    if(!syncTimer&&window.xhs&&window.xhs.miniTool)syncTimer=setTimeout(function(){syncTimer=0;sync().catch(function(e){notice=e.message||e.errMsg||'最高得分同步失败，本机纪录保留。';});},120000);
  }
  async function sync(){
    if(sending)return sending;
    if(performance.now()-lastAttempt<30000)return {throttled:true};
    sending=(async function(){
      if(!loaded||!readable)throw new Error(notice||'最高得分正在读取，请稍候。');
      await flush();
      if(!record)return {empty:true};
      if(durable<revision)throw new Error(notice||'最高得分尚未安全保存，本次不上榜。');
      var m=window.xhs&&window.xhs.miniTool;
      if(!m||typeof m.submitScore!=='function')throw new Error('本地已记录最高得分，全国榜需在已开通权限的小红书内使用。');
      var opt=window.xhs.launchOptions;if(!opt&&m.getLaunchOptions)opt=await m.getLaunchOptions();
      var build=opt&&opt.miniToolEnv&&opt.miniToolEnv.buildVersion;
      if(!build||Math.floor(Number(build)/1000)<9510)throw new Error('全国榜需要小红书9.51及以上版本。');
      lastAttempt=performance.now();
      // Native cap is 9,999,999. Store tens of points on board 2 to fit the
      // platform's +/-1,000,000 bound, and restore exact points for all UI.
      var points=record.points,result=await m.submitScore({board:2,score:points/10});
      if(!result||!Number.isFinite(result.score)||result.score<points/10||result.score>999999.9)throw new Error('最高得分提交结果尚未确认，稍后可重试。');
      notice='最高得分已同步。';return {points:Math.round(result.score*10)};
    })();
    try{return await sending;}catch(error){
      if(Number(error.errCode)===1005){var b=document.querySelector('[data-action="rank"]');if(b)b.hidden=true;}
      throw error;
    }finally{sending=null;}
  }
  window.addEventListener('sf2-native-score',function(event){if(!loaded)pending.push(event.detail);else remember(event.detail);});
  window.addEventListener('pagehide',flush);
  document.addEventListener('visibilitychange',function(){if(document.hidden)flush();});
  window.sf2HighScoreRank={sync:sync,local:function(){return record?Object.assign({},record):null;},notice:function(){return notice;},decode:function(value){return Math.round(value*10);},validScore:function(value){return Number.isFinite(value)&&value>0&&value<=999999.9&&Math.abs(value*10-Math.round(value*10))<0.00001;}};
  function init(){window.gbaSaveStore.loadSetting(KEY).then(function(saved){
    if(saved&&!valid(saved))throw new Error('最高得分记录异常，本次不覆盖原数据。');
    record=saved||null;loaded=true;readable=true;durable=saved?0:-1;pending.forEach(remember);pending=[];
  }).catch(function(){loaded=true;readable=false;pending=[];notice='最高得分读取失败，本次保留原数据；请重新进入后重试。';});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
