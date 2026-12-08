import { createCoinGamePlaytime, getCoinPlaytimeGameId } from './coin-game-playtime.js?v=tenkaibb-1';
import { playtimeUploadDue } from './playtime-policy.js?v=daily5-1';
// Static arcade pages use the same interval journal and server deduplication as the site shell.
export function startMemberGameplayClock(isPlaying, getOwner, onIdentity) {
 const prefix='ggemu-member-playtime-v1:',lock='ggemu-member-playtime-active-tab',tabId=crypto.randomUUID();
 let member=null,offset=0,lookup=null,lastLookup=-Infinity,last=Date.now(),lastInput=-Infinity,active=false,identityRevision=0;
 let intervals=[],journalKey='',lastSave=last,lastFlush=last,sending=false;
 const owner=()=>getOwner?getOwner():member?.id||null;
 const coinGameId=getCoinPlaytimeGameId(location.pathname);
 const coinTime=coinGameId?createCoinGamePlaytime(coinGameId,()=>member?.id||null,()=>Date.now()+offset):null;
 const storage=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}};
 const input=e=>{if(e.isTrusted&&!document.hidden){if(coinTime){if(document.hasFocus())coinTime.activity.input(e);}else lastInput=Date.now();}};
 const inputDocuments=new Set();
 const attachInputs=()=>{
  const current=new Set([document]);
  for(const frame of document.querySelectorAll?.('iframe')||[])try{if(frame.contentDocument)current.add(frame.contentDocument);}catch{}
  for(const doc of current){if(inputDocuments.has(doc))continue;inputDocuments.add(doc);for(const name of ['pointerdown','pointermove','keydown','touchstart'])doc.addEventListener(name,input,{capture:true,passive:true});}
  for(const doc of inputDocuments)if(!current.has(doc)){for(const name of ['pointerdown','pointermove','keydown','touchstart'])doc.removeEventListener(name,input,true);inputDocuments.delete(doc);}
 };
 const persist=sealed=>{
  if(!intervals.length||!member)return;
  localStorage.setItem(journalKey,JSON.stringify({memberId:member.id,intervals,sealed,updatedAt:Date.now()}));
 };
 const seal=()=>{try{persist(true);intervals=[];journalKey=prefix+member?.id+':'+crypto.randomUUID();}catch{};};
 let pendingFlush=null;
 function flush(){return pendingFlush||(pendingFlush=runFlush().finally(()=>{pendingFlush=null;}));}
 async function runFlush(){
  if(sending||!member)return;sending=true;const id=member.id;
  const send=async()=>{
   for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix+id+':')).sort()){
    if(owner()!==id)break;
    const raw=localStorage.getItem(key),row=storage(key);
    if(!row?.intervals?.length||row.memberId!==id||!playtimeUploadDue(row)||(!row.sealed&&Date.now()-row.updatedAt<60000))continue;
    if(id==='local-owner-00001'){
     const k='ggemu-local-test-playtime';localStorage.setItem(k,String((Number(localStorage.getItem(k))||0)+row.intervals.reduce((sum,r)=>sum+r.end-r.start,0)));
    }else{
     const r=await fetch('/api/member',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'game-playtime',memberId:id,intervals:row.intervals})});
     if(!r.ok)break;
    }
    if(localStorage.getItem(key)===raw)localStorage.removeItem(key);
   }
  };
  try{await(navigator.locks?navigator.locks.request('ggemu-member-playtime-upload',send):send());}catch{}finally{sending=false;}
 }
 function setMember(next){
  if((member?.id??null)===(next?.id??null))return;
  seal();active=false;member=next||null;journalKey=prefix+member?.id+':'+crypto.randomUUID();onIdentity?.(member?.id??null);
  coinTime?.activity.reset();
  // Resume only this verified member's independent journal after async login.
  if(member){void flush();void coinTime?.flush();}
 }
 function identify(){
  if(lookup||Date.now()-lastLookup<3600000)return;
  const revision=identityRevision;
  lastLookup=Date.now();lookup=fetch('/api/member',{credentials:'same-origin',cache:'no-store'}).then(async r=>{
   if(!r.ok)return;const data=await r.json();
   if(revision!==identityRevision)return;
   setMember(data.member);
   offset=Number.isFinite(data.serverNow)?data.serverNow-Date.now():0;
  }).catch(()=>{}).finally(()=>{lookup=null;});
 }
 function tick(){
  attachInputs();identify();const now=Date.now(),delta=now-last;last=now;
  let playing=!!member&&owner()===member.id&&!document.hidden&&document.hasFocus()&&!document.querySelector('dialog[open]')&&isPlaying();
  if(coinTime){
   if(playing)playing=coinTime.activity.sample(navigator.getGamepads?.()||[],now);
   else coinTime.activity.reset();
  }else{
   if(playing&&Array.from(navigator.getGamepads?.()||[]).some(pad=>pad&&(pad.buttons.some(button=>button.pressed)||pad.axes.some(axis=>Math.abs(axis)>.2))))lastInput=now;
   playing=playing&&now-lastInput<=120000;
  }
  try{
   const current=storage(lock);
   if(playing&&current&&current.tabId!==tabId&&now-current.at<=5000)playing=false;
   if(playing)localStorage.setItem(lock,JSON.stringify({tabId,at:now}));
   if(playing&&active&&delta>0&&delta<=5000){
    const end=now+offset,previous=intervals.at(-1);
    if(previous&&previous.end>=end-delta)previous.end=end;else intervals.push({start:end-delta,end});

   }
   if(!playing&&active)persist(false);
   if(now-lastSave>=15000){persist(false);lastSave=now;}
   if(intervals.length>=50||intervals.length&&now+offset-intervals[0].start>=280000)seal();
   if(now-lastFlush>=60000){if(playtimeUploadDue({intervals}))seal();void flush();lastFlush=now;}
  }catch{playing=false;}
  active=playing;
 }
 const finish=()=>{tick();seal();active=false;void flush();try{if(storage(lock)?.tabId===tabId)localStorage.removeItem(lock);}catch{}};
 attachInputs();
 document.addEventListener('load',event=>{if(event.target?.tagName==='IFRAME')attachInputs();},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){tick();persist(false);active=false;}else{last=Date.now();lastLookup=-Infinity;identify();}});
 window.addEventListener('pagehide',finish);window.addEventListener('blur',()=>{tick();persist(false);active=false;});window.addEventListener('online',()=>{lastLookup=-Infinity;identify();void flush();});
 const manual=()=>{tick();seal();lastFlush=Date.now();return flush();};
 window.addEventListener('ucg999-playtime-sync',event=>{const promise=manual();event.detail?.waits?.push(promise);});
 window.addEventListener('storage',event=>{if(event.key==='ucg999-playtime-sync-request')void manual();});
 // In-game save login already verified this session; adopt it without another query.
 window.addEventListener('ucg-member-access-changed',event=>{
  if((member?.id??null)===(event.detail?.id??null))return;
  identityRevision++;setMember(event.detail);
 });
 window.addEventListener('ucg-member-logout',()=>{identityRevision++;setMember(null);});
 identify();setInterval(tick,2000);
}
