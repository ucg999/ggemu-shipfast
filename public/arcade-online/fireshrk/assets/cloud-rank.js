(function(){
  'use strict';
  var GAME='arcade-fireshrk-v1',COL='fireshrk_cloud_saves_v1',busy=false;
  var status,cloudBox,rankButton,permission={cloud:true,rank:true};
  function api(){return window.xhs&&window.xhs.miniTool;}
  async function capability(names){
    var m=api();
    if(!m||names.some(function(n){return typeof m[n]!=='function';}))throw new Error('请在已开通此能力的小红书小工具中使用，本地仅展示界面');
    var options=window.xhs.launchOptions;
    if(!options&&m.getLaunchOptions)options=await m.getLaunchOptions();
    var build=options&&options.miniToolEnv&&options.miniToolEnv.buildVersion;
    if(!build||Math.floor(Number(build)/1000)<9510)throw new Error('此功能需要小红书9.51及以上版本');
    return m;
  }
  function errorText(error){
    if(Number(error.errCode)===1006){permission.cloud=false;cloudBox.hidden=true;return '云存档尚未授权，本地存档不受影响';}
    if(Number(error.errCode)===1005){permission.rank=false;if(rankButton)rankButton.hidden=true;return '排行榜尚未授权，请在上传配置中开通用户头像昵称授权';}
    return error.message||error.errMsg||'请求失败，请稍后重试';
  }
  function text(node,value){node.textContent=value;}
  function button(label,fn,parent){var b=document.createElement('button');b.type='button';text(b,label);b.addEventListener('click',fn);parent.appendChild(b);return b;}
  function hash(str){var n=2166136261;for(var i=0;i<str.length;i++){n^=str.charCodeAt(i);n=Math.imul(n,16777619);}return (n>>>0).toString(16);}
  function token(){return Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,12);}
  async function queryAll(m,collection){
    var all=[],cursor,seen={};
    for(var page=0;page<100;page++){
      var args={collection:collection,limit:100};if(cursor)args.cursor=cursor;
      var res=await m.queryCloudStorage(args);
      if(!res||!Array.isArray(res.items))throw new Error('云端返回数据不完整，请重试');
      all=all.concat(res.items);
      if(!res.nextCursor)return all;
      if(seen[res.nextCursor])throw new Error('云端分页异常，请重新查询');
      seen[res.nextCursor]=true;cursor=res.nextCursor;
    }
    throw new Error('云端记录过多，请稍后重试');
  }
  function successful(result,count){
    if(!result||!Array.isArray(result.data)||result.data.length!==count)throw new Error('云端写入结果不完整，未确认上传成功，本地存档保留');
    result.data.forEach(function(item){if(item.status!=='SUCCESS'||!item.id)throw new Error(item.status==='UNKNOWN'?'云端写入结果不确定，请重新查询；本地与旧云档均保留':'云端写入失败，本地与旧云档均保留');});
    return result.data.map(function(item){return item.id;});
  }
  function validMeta(c){return c&&c.kind==='manifest'&&c.game===GAME&&c.version===1&&/^[a-z0-9_]+$/.test(c.generation)&&Array.isArray(c.ids)&&c.ids.length>0&&c.ids.length<=100&&c.ids.every(function(id){return /^[a-f0-9]{24}$/.test(id);})&&Number.isInteger(c.length)&&c.length>0&&c.length<=4800000&&typeof c.hash==='string'&&typeof c.createdAt==='string'&&isFinite(Date.parse(c.createdAt))&&(c.slot===0||c.slot===1);}
  async function readCloud(m,meta){
    if(!validMeta(meta))throw new Error('云存档索引损坏');
    var res=await m.queryCloudStorage({collection:'fireshrk_parts_'+meta.generation,ids:meta.ids});
    if(!res||!Array.isArray(res.items)||res.items.length!==meta.ids.length)throw new Error('云存档分段不完整，请使用另一份云档');
    var map={},chunks=[];
    res.items.forEach(function(row){if(map[row.id])throw new Error('云存档分段重复');map[row.id]=row.content;});
    meta.ids.forEach(function(id,i){var c=map[id];if(!c||c.game!==GAME||c.generation!==meta.generation||c.index!==i||typeof c.data!=='string'||c.data.length>48000)throw new Error('云存档分段校验失败');chunks.push(c.data);});
    var encoded=chunks.join('');
    if(encoded.length!==meta.length||hash(encoded)!==meta.hash)throw new Error('云存档校验失败，本地进度未改动');
    return window.gbaSaveCard.parseSlot(encoded);
  }
  async function upload(index){
    if(busy)return;busy=true;setBusy(true);
    try{
      var m=await capability(['addCloudStorage','queryCloudStorage']);
      var slot=await window.arcadeCloudSlots.get(index),encoded=window.gbaSaveCard.serialize(slot);
      if(encoded.length>4800000)throw new Error('存档超出本版云同步大小限制，请导出PNG存档卡');
      var generation=token(),items=[];
      for(var i=0;i<encoded.length;i+=48000)items.push({content:{game:GAME,generation:generation,index:items.length,data:encoded.slice(i,i+48000)}});
      // ASCII payload chunks stay below 64KiB including JSON metadata.
      text(status,'正在上传存档 '+(index+1)+'，请稍候…');
      items.forEach(function(item){if(new TextEncoder().encode(JSON.stringify(item.content)).length>65536)throw new Error('存档分段超出云端大小限制');});
      var partResult=await m.addCloudStorage({collection:'fireshrk_parts_'+generation,items:items}),ids;
      if(partResult&&Array.isArray(partResult.data)&&partResult.data.some(function(item){return item.status==='UNKNOWN';})){
        var reconciled=await queryAll(m,'fireshrk_parts_'+generation),byIndex={};
        reconciled.forEach(function(row){var c=row.content;if(c&&c.generation===generation&&Number.isInteger(c.index)&&!byIndex[c.index])byIndex[c.index]=row;});
        ids=items.map(function(item,index){var row=byIndex[index];if(!row||row.content.data!==item.content.data)throw new Error('云端写入未能确认，请稍后重试；旧云档不受影响');return row.id;});
      }else ids=successful(partResult,items.length);
      var meta={kind:'manifest',game:GAME,version:1,generation:generation,slot:index,createdAt:new Date().toISOString(),savedAt:slot.savedAt,ids:ids,length:encoded.length,hash:hash(encoded)};
      await readCloud(m,meta);
      var committed=await m.addCloudStorage({collection:COL,items:[{content:meta}]});
      if(committed&&Array.isArray(committed.data)&&committed.data[0]&&committed.data[0].status==='UNKNOWN'){
        var manifests=await queryAll(m,COL);
        if(!manifests.some(function(row){return validMeta(row.content)&&row.content.generation===generation&&row.content.hash===meta.hash;}))throw new Error('云端提交结果尚未确认，请查询云端恢复；本地与旧云档保留');
      }else successful(committed,1);
      text(status,'存档 '+(index+1)+' 已上传并校验；此前云档和本地存档均保留');
    }catch(error){text(status,errorText(error));}
    finally{busy=false;setBusy(false);}
  }
  function setBusy(value){Array.prototype.forEach.call(cloudBox.querySelectorAll('button'),function(b){b.disabled=value;});}
  function overlay(title){
    window.dispatchEvent(new Event('arcade-cloud-modal-open'));
    var previous=document.activeElement,wrap=document.createElement('div');wrap.className='cloud-rank-overlay';
    var panel=document.createElement('section');panel.className='cloud-rank-panel';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title);
    var h=document.createElement('h2');text(h,title);panel.appendChild(h);
    var content=document.createElement('div');panel.appendChild(content);
    function close(){wrap.remove();if(previous&&previous.focus)previous.focus();}
    button('关闭',close,panel);wrap.appendChild(panel);document.body.appendChild(wrap);
    wrap.addEventListener('keydown',function(e){if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){var b=Array.prototype.slice.call(panel.querySelectorAll('button:not(:disabled)')),first=b[0],last=b[b.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
    panel.querySelector('button').focus();return {wrap:wrap,content:content};
  }
  async function showCloud(){
    if(busy||document.querySelector('.cloud-rank-overlay'))return;
    var modal=overlay('云端存档'),content=modal.content;
    text(content,'正在查询…');
    try{
      var m=await capability(['queryCloudStorage']);
      var rows=(await queryAll(m,COL)).filter(function(row){return validMeta(row.content);}).sort(function(a,b){return Date.parse(b.content.createdAt)-Date.parse(a.content.createdAt);});
      content.textContent='';
      if(!rows.length){text(content,'尚无完整云存档，请先从本地槽位上传');return;}
      var note=document.createElement('p');text(note,'选择一份恢复到本地槽位，再点击读档。不会自动替换当前游戏。');content.appendChild(note);
      rows.slice(0,12).forEach(function(row){
        var meta=row.content,line=document.createElement('div');line.className='cloud-save-entry';
        var label=document.createElement('p');text(label,'存档 '+(meta.slot+1)+' · '+new Date(meta.createdAt).toLocaleString('zh-CN'));line.appendChild(label);
        [0,1].forEach(function(index){button('恢复到存档 '+(index+1),async function(){
          if(busy)return;busy=true;Array.prototype.forEach.call(content.querySelectorAll('button'),function(b){b.disabled=true;});
          try{var slot=await readCloud(m,meta);var installed=await window.arcadeCloudSlots.install(index,slot);if(installed){modal.wrap.remove();text(status,'云端进度已恢复到存档 '+(index+1)+'，点击读档继续');}}
          catch(error){text(status,errorText(error));var msg=document.createElement('p');text(msg,errorText(error));content.appendChild(msg);}
          finally{busy=false;Array.prototype.forEach.call(content.querySelectorAll('button'),function(b){b.disabled=false;});}
        },line);});content.appendChild(line);
      });
    }catch(error){text(content,errorText(error));}
  }
  function init(){
    rankButton=document.querySelector('[data-action="rank"]');if(rankButton)rankButton.addEventListener('click',function(){if(window.arcadeNationalRanks)window.arcadeNationalRanks.open();else{var missing=overlay('全国总榜');missing.content.textContent='排行榜模块未就绪，请重新进入游戏';}});
    if (!window.xhs?.miniTool) return;
    var dialog=document.querySelector('#save-dialog .save-dialog');cloudBox=document.createElement('section');cloudBox.className='cloud-save-section';
    var h=document.createElement('h3');text(h,'云存档');cloudBox.appendChild(h);
    var actions=document.createElement('div');actions.className='cloud-save-actions';cloudBox.appendChild(actions);
    button('上传存档 1',function(){upload(0);},actions);button('上传存档 2',function(){upload(1);},actions);button('云端恢复',showCloud,actions);
    status=document.createElement('p');status.setAttribute('role','status');status.className='cloud-small';text(status,'同账号跨设备恢复。先本地存档再上传；本地双槽和备份继续保留。');cloudBox.appendChild(status);
    dialog.insertBefore(cloudBox,document.getElementById('save-feedback'));
  }
  window.arcadeCloudRankingBridge={capability:capability,queryAll:queryAll,successful:successful,errorText:errorText,token:token,overlay:overlay};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
