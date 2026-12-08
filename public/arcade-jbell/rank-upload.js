(() => {
  'use strict';
  const key='jbell-member-ranks-v1',status=document.getElementById('rank-sync-status');
  let records={},last=performance.now(),sending=null,lastWon=0,ownerSeen=null;
  try{records=JSON.parse(localStorage.getItem(key)||'{}');}catch{}
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(records));}catch{status.textContent='本机记录保存失败，请保持页面打开并同步';}};
  function tick(){
    const now=performance.now(),delta=Math.min(1500,Math.max(0,now-last));last=now;
    const state=window.jbellWallet?.rankState(),game=window.__arcadeGame;
    if(!state?.memberId){lastWon=state?.score||0;ownerSeen=null;return;}
    if(ownerSeen!==state.memberId){lastWon=state.score||0;ownerSeen=state.memberId;}
    const row=records[state.memberId]||(records[state.memberId]={device:crypto.randomUUID(),elapsedMs:0,score:0,sentMs:0,sentScore:0});
    const oldScore=row.score,oldMs=row.elapsedMs;
    if(state.active&&window.jbellNative.read()?.bet>0&&!document.hidden&&!game.paused&&!document.querySelector('dialog[open]')&&now-game.lastInput<120000){
      row.elapsedMs=Math.min(3_600_000_000,row.elapsedMs+Math.floor(delta));
    }
    const won=Math.max(0,Math.floor(state.score||0));row.score=Math.min(2_000_000_000,row.score+Math.max(0,won-lastWon));lastWon=won;
    if(oldScore!==row.score||oldMs!==row.elapsedMs)save();
  }
  async function sync(){
    tick();if(sending)return sending;
    const owner=window.jbellWallet?.rankState()?.memberId,row=records[owner];
    if(!owner){status.textContent='登录会员后记录全国榜成绩';return;}
    if(!row||row.elapsedMs===row.sentMs&&row.score===row.sentScore){status.textContent='';return;}
    const payload={action:'rank',expectedMember:owner,device:row.device,elapsedMs:row.elapsedMs,score:row.score};
    sending=(async()=>{
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
      try{
        const response=await fetch('/api/raiden?game=jbell',{method:'POST',credentials:'same-origin',keepalive:true,signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        if(!response.ok)throw Error(response.status===401||response.status===409?'请登录本局原会员账号后同步':'成绩暂未同步，稍后会重试');
        row.sentMs=payload.elapsedMs;row.sentScore=payload.score;save();status.textContent='成绩已同步';
      }catch(error){status.textContent=error.name==='AbortError'?'同步超时，稍后会重试':error.message;}
      finally{clearTimeout(timeout);sending=null;}
    })();return sending;
  }
  window.jbellSyncRanks=sync;
  setInterval(tick,1000);setInterval(sync,3600000);
  window.addEventListener('pagehide',()=>void sync());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void sync();else last=performance.now();});
})();
