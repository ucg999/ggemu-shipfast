(() => {
  'use strict';
  const format=value=>Number(value||0).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const dialog=document.getElementById('ranks'),status=document.getElementById('rank-status'),rows=document.getElementById('rank-rows'),podium=document.getElementById('rank-podium');
  let tab='win',serial=0,cached=null;
  async function show(selected, refresh=false) {
    if(refresh)await window.mahjongWaysSyncRanks?.();
    tab=selected;const request=++serial;
    dialog.querySelectorAll('[data-rank]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.rank===tab)));
    rows.replaceChildren();podium.replaceChildren();status.textContent='正在读取…';
    try {
      let data=cached;
      if(refresh||!data){const response=await fetch('/api/raiden?game=mahjongways&ranking=1'+(refresh?'&refresh=1':''),{cache:'no-store'});if(!response.ok)throw Error();data=await response.json();}
      if(request!==serial)return;cached=data;
      const entries=tab==='time'?data.times:tab==='win'?data.winners:data.losers;
      if(!Array.isArray(entries))throw Error();
      const value=entry=>tab==='time'?(Number(entry.value||0)/3600000).toFixed(2)+' 小时':(tab==='win'?'净赢 ':'净输 ')+format(entry.value)+' 游戏币';
      renderArcadePodium(podium,entries,value);
      entries.slice(3).forEach((entry,index)=>{const li=document.createElement('li');for(const text of [String(index+4),entry.name,value(entry)]){const span=document.createElement('span');span.textContent=text;li.append(span);}rows.append(li);});
      status.textContent=entries.length?'':'暂无成绩';
    } catch {if(request===serial)status.textContent='排行榜暂时无法读取，请稍后重试';}
  }
  document.getElementById('open-ranks').onclick=()=>{dialog.showModal();void show(tab);};
  document.getElementById('close-ranks').onclick=()=>dialog.close();
  document.getElementById('refresh-ranks').onclick=()=>void show(tab,true);
  dialog.querySelectorAll('[data-rank]').forEach(button=>button.onclick=()=>void show(button.dataset.rank,false));
})();
