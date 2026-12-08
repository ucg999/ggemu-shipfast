(() => {
  'use strict';
  const format=value=>Math.floor(Number(value)||0).toLocaleString('zh-CN');
  const dialog=document.getElementById('ranks'),status=document.getElementById('rank-status'),rows=document.getElementById('rank-rows'),podium=document.getElementById('rank-podium');
  let tab='score',serial=0,cached=null;
  async function show(selected, refresh=true) {
    if(refresh)await window.chessc2SyncRanks?.();
    if(refresh)void window.chessc2SyncRanks?.();
    tab=selected;const request=++serial;
    dialog.querySelectorAll('[data-rank]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.rank===tab)));
    rows.replaceChildren();podium.replaceChildren();status.textContent='正在读取…';
    try {
      let data=cached;
      if(refresh||!data){const response=await fetch('/api/raiden?game=chessc2&ranking=1',{cache:'no-store'});if(!response.ok)throw Error();data=await response.json();}
      if(request!==serial)return;cached=data;
      const entries=tab==='score'?data.scores:data.times;
      if(!Array.isArray(entries))throw Error();
      const value=entry=>tab==='score'?format(entry.value)+' 游戏币':entry.value<60000?Math.floor(entry.value/1000)+' 秒':Math.floor(entry.value/60000)+' 分钟';
      renderArcadePodium(podium,entries,value);
      entries.slice(3).forEach((entry,index)=>{const li=document.createElement('li');for(const text of [String(index+4),entry.name,value(entry)]){const span=document.createElement('span');span.textContent=text;li.append(span);}rows.append(li);});
      status.textContent=entries.length?'':'暂无成绩';
    } catch {if(request===serial)status.textContent='排行榜暂时无法读取，请稍后重试';}
  }
  document.getElementById('open-ranks').onclick=()=>{dialog.showModal();void show(tab);};
  document.getElementById('close-ranks').onclick=()=>dialog.close();
  document.getElementById('refresh-ranks').onclick=()=>void show(tab);
  dialog.querySelectorAll('[data-rank]').forEach(button=>button.onclick=()=>void show(button.dataset.rank,false));
})();
