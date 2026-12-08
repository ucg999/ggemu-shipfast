(() => {
  'use strict';
  const key='tswxp-member-ranks-v1',status=document.getElementById('rank-sync-status');
  let records={},last=performance.now(),sending=null;
  try{records=JSON.parse(localStorage.getItem(key)||'{}');}catch{}
  const save=()=>localStorage.setItem(key,JSON.stringify(records));
  function tick(){
    const now=performance.now(),delta=Math.min(1500,Math.max(0,now-last));last=now;
    const state=window.tswxpWallet?.rankState(),game=window.__arcadeGame;
    if(!state?.memberId)return;
    const row=records[state.memberId]??={device:crypto.randomUUID(),elapsedMs:0,sentMs:0};
    if(state.active&&!document.hidden&&!game.paused&&!document.querySelector('dialog[open]')&&now-game.lastInput<120000){row.elapsedMs=Math.min(3_600_000_000,row.elapsedMs+Math.floor(delta));save();}
  }
  async function post(payload){
    const response=await fetch('/api/raiden?game=tswxp',{method:'POST',credentials:'same-origin',keepalive:true,signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!response.ok)throw Error(response.status===401||response.status===409?'请登录本局原会员账号后同步':'成绩暂未同步，稍后会重试');
  }
  async function sync(){
    tick();if(sending)return sending;
    const state=window.tswxpWallet?.cashoutRankState(),owner=state?.memberId;
    if(!owner)return;
    sending=(async()=>{
      const row=records[owner]??={device:crypto.randomUUID(),elapsedMs:0,sentMs:0};
      const result=state.row;
      if(result&&(row.sentWin!==result.winsCents||row.sentLoss!==result.lossesCents||row.resultDevice!==result.device)){
        const payload={action:'cashout-rank',rankVersion:1,expectedMember:owner,device:result.device,winsCents:result.winsCents,lossesCents:result.lossesCents};
        await post(payload);row.sentWin=payload.winsCents;row.sentLoss=payload.lossesCents;row.resultDevice=payload.device;save();
      }
      if(row.elapsedMs!==row.sentMs){const elapsedMs=row.elapsedMs;await post({action:'rank',expectedMember:owner,device:row.device,elapsedMs,score:0});row.sentMs=elapsedMs;save();}
      status.textContent='成绩已同步';
    })().catch(error=>{status.textContent=error.name==='TimeoutError'?'同步超时，稍后会重试':error.message;}).finally(()=>{sending=null;});return sending;
  }
  window.tswxpSyncRanks=sync;
  setInterval(tick,1000);setInterval(sync,3600000);
  window.addEventListener('pagehide',()=>void sync());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void sync();else last=performance.now();});
})();
