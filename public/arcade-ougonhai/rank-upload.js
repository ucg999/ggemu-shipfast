(() => {
  'use strict';
  const key='ougonhai-member-ranks-v1',status=document.getElementById('rank-sync-status');
  let records={},last=performance.now(),sending=null;
  try{records=JSON.parse(localStorage.getItem(key)||'{}');}catch{}
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(records));}catch{status.textContent='本机记录保存失败，请保持页面打开并同步';}};
  function tick(){
    const now=performance.now(),delta=Math.min(1500,Math.max(0,now-last));last=now;
    const state=window.ougonWallet?.rankState(),game=window.__arcadeGame;
    if(!state?.memberId)return;
    const row=records[state.memberId]||(records[state.memberId]={device:crypto.randomUUID(),elapsedMs:0,score:0,sentMs:0,sentScore:0});
    const oldScore=row.score,oldMs=row.elapsedMs;
    if(state.active&&!document.hidden&&!game.paused&&!document.querySelector('dialog[open]')&&now-game.lastInput<120000){
      row.elapsedMs=Math.min(3_600_000_000,row.elapsedMs+Math.floor(delta));
    }
    row.score=0; // Wins use the native-frame cumulative uploader; this record only tracks time.
    if(oldScore!==row.score||oldMs!==row.elapsedMs)save();
  }
  async function sync(){
    void window.ougonWins?.sync();tick();if(sending)return sending;
    const owner=window.ougonWallet?.rankState()?.memberId,row=records[owner];
    if(!owner){status.textContent='登录会员后记录全国榜成绩';return;}
    if(!row||row.elapsedMs===row.sentMs&&row.score===row.sentScore){status.textContent='';return;}
    const payload={action:'rank',expectedMember:owner,device:row.device,elapsedMs:row.elapsedMs,score:0};
    sending=(async()=>{
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
      try{
        const response=await fetch('/api/raiden?game=ougonhaib1',{method:'POST',credentials:'same-origin',keepalive:true,signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        if(!response.ok)throw Error(response.status===401||response.status===409?'请登录本局原会员账号后同步':'成绩暂未同步，稍后会重试');
        row.sentMs=payload.elapsedMs;row.sentScore=payload.score;save();status.textContent='成绩已同步';
      }catch(error){status.textContent=error.name==='AbortError'?'同步超时，稍后会重试':error.message;}
      finally{clearTimeout(timeout);sending=null;}
    })();return sending;
  }
  window.ougonSyncRanks=sync;
  setInterval(tick,1000);setInterval(sync,60000);
  window.addEventListener('pagehide',()=>void sync());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void sync();else last=performance.now();});
})();
