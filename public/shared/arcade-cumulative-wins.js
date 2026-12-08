(() => {
 'use strict';
 // Only settled credit increases count. Deposits, restores and guest play do not.
 window.createArcadeWins = function(game,pointsPerCoin=1) {
  const prefix=game+'-cumulative-wins-v1:',key=prefix+crypto.randomUUID();
  let records={},previous=null,sending=false,pendingDeposits=0;
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(records));}catch{}};
  function sample({credit,inserted=0,owner=null,blocked=false}) {
   if(!Number.isSafeInteger(credit)||credit<0||credit>999999)return;
   const old=previous;previous={credit,inserted,owner,blocked};
   if(!old)return;
   if(inserted<old.inserted)pendingDeposits=0;
   else pendingDeposits+=inserted-old.inserted;
   const increase=Math.max(0,credit-old.credit),deposit=Math.min(pendingDeposits,increase);
   pendingDeposits-=deposit;
   if(!owner||old.owner!==owner||blocked||old.blocked)return;
   const won=increase-deposit;
   if(!won)return;
   const row=records[owner]||(records[owner]={device:crypto.randomUUID(),score:0,sent:0});
   row.score=Math.min(2_000_000_000,row.score+Math.floor(((row.remainder||0)+won)/pointsPerCoin));
   row.remainder=((row.remainder||0)+won)%pointsPerCoin;save();
  }
  async function sync(){
    return;
   if(sending)return;sending=true;
   try{for(const source of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
    let pending;try{pending=JSON.parse(localStorage.getItem(source)||'{}');}catch{continue;}
    for(const [owner,row] of Object.entries(pending)){
    if(row.score<=row.sent)continue;
    const score=row.score;
    const response=await fetch('/api/raiden?game='+game,{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'wins-rank',expectedMember:owner,device:row.device,score})});
    if(response.ok){
     const latest=source===key?records:JSON.parse(localStorage.getItem(source)||'{}');
     if(latest[owner])latest[owner].sent=Math.max(latest[owner].sent||0,score);
     localStorage.setItem(source,JSON.stringify(latest));
    }
   }}}catch{}finally{sending=false;}
  }
  setInterval(sync,60000);window.addEventListener('pagehide',sync);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void sync();});
  return {sample,sync};
 };
})();
