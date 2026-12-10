(()=>{
  const dialog=document.getElementById('cashout-leaders');
  const status=dialog.querySelector('[role=status]'),list=dialog.querySelector('ol');
  let generation=0;
  document.getElementById('close-cashout-leaders').onclick=()=>dialog.close();
  document.getElementById('open-ranks').onclick=async()=>{
    const current=++generation;
    dialog.showModal();
    list.replaceChildren();
    status.textContent='读取中…';
    try{
      await window.mjelctWallet.syncRank();
      const response=await fetch('/api/mjelctrb-rankings',{cache:'no-store'});
      if(!response.ok)throw Error();
      const {rankings}=await response.json();
      if(current!==generation)return;
      for(const row of rankings){
        const item=document.createElement('li');
        item.textContent=row.name+' · '+row.value.toLocaleString('zh-CN')+' 币';
        list.append(item);
      }
      status.textContent=rankings.length?'':'暂无退币成绩';
    }catch{if(current===generation)status.textContent='排行榜暂时无法读取';}
  };
})();
