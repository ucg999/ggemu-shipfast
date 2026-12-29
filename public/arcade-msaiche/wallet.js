(() => {
 'use strict';
 const KEY='ucg-msaiche-wallet-v1',BALANCE='game-adventure-coin-balance',endpoint='/api/msaiche';
 const notice=document.getElementById('status'),pool=document.getElementById('coin-pool'),dialog=document.getElementById('funding-dialog'),sourceSelect=document.getElementById('coin-source');
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const id=()=>crypto.randomUUID(),read=()=>Math.max(0,Math.floor(Number(localStorage.getItem(BALANCE))||0));
 const browserLock=fn=>navigator.locks.request('ggemu-browser-coins',fn);
 const setBrowser=n=>{localStorage.setItem(BALANCE,String(n));window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:n}));};
 let record=null,member=null,accountReady=false,ready=false,owned=false,busy=false,closing=false,paused=false,sequence=0,lastActive=false,dirtyAt=0;
 let releaseSession,roundUntil=0,firstPrompt=false,viewState='',accountStatus='正在登录';
 const save=()=>localStorage.setItem(KEY,JSON.stringify(record));
 const native=()=>({credit:Module.msaicheCredit,bet:Module.msaicheBetTotal||0,win:Module.msaicheWin||0,active:!!Module.msaicheActive,collect:!!Module.msaicheCollect,paying:!!Module.msaichePaying});
 const idle=s=>!s.active&&!s.collect&&!s.bet&&!s.win&&!s.paying;
 const ownerOkay=()=>!record||record.source!=='member'||member?.id===record.memberId;
 const allowed=()=>!!member?.id||(window.UcgCoinTrial?.allowed('coin-challenge')??false);
 const show=(name,value)=>{const element=document.getElementById(name);if(element)element.textContent=value;};
 const format=value=>Number(value||0).toLocaleString('zh-CN');
 function openFunding(){firstPrompt=true;if(!dialog.open)dialog.showModal();if(window.Module)Module.msaicheInput=0;render();}
 function render(){
  const enabled=ready&&owned&&!!record&&!busy&&!closing&&!record.deposit&&!record.refund&&ownerOkay()&&!dialog.open;
  for(const b of document.querySelectorAll('[data-bit]'))b.disabled=!enabled||(Number(b.dataset.bit)!==14&&!wallet.canPlay());
  pool.disabled=!ready||!owned||busy||closing;
  const state=window.Module?native():{};
  const usable=ready&&owned&&!busy&&!closing;
  show('browser-coins',format(read()));show('member-coins',member?format(member.coinBalance):accountStatus);
  show('credit-coins',format(state.credit));show('invested-coins',format(record?.invested));
  const source='browser';
  sourceSelect.disabled=!usable||!!record?.deposit||!!record?.refund;
  const cannotFund=!usable||state.active||state.collect||state.win>0||state.paying||!!record?.deposit||!!record?.refund;
  document.getElementById('coin-amount').disabled=cannotFund;
  document.getElementById('paid-coin').disabled=cannotFund||(source==='member'&&!member?.id)||(!!record&&record.source!==source&&!idle(state));
  const sourceName=source==='member'?'会员币':'浏览币';
  show('funding-source-status',source==='member'&&!member?.id?accountStatus+'，请登录后使用会员币':record&&record.source!==source?'确认投币时，先将本局余币退回原来源，再使用'+sourceName:sourceName+'可用 '+format(source==='member'?member?.coinBalance:read()));
  document.getElementById('cashout').disabled=!usable||!record||!!record?.deposit||!idle(state);
  document.getElementById('exit-game').disabled=!usable||!!record?.deposit||!idle(state);
  show('funding-status',notice.textContent);
 }
 async function post(body,keepalive=false){const local=await window.UcgLocalMemberWallet?.post('msaiche',body,[record],save);if(local)return local;
  const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',keepalive,signal:keepalive?undefined:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();if(!response.ok){const error=Error(data.error||'结算失败，请重试');error.definitive=response.status>=400&&response.status<500;throw error;}return data;
 }
 async function account(){
  try{
   const response=await window.BrowserOnlyCoins.response();
   if(!response.ok)throw Error('账号余额暂时无法读取');member=(await response.json()).member;if(member&&record?.offlineMember&&record.memberId===member.id)member.coinBalance=window.UcgLocalMemberWallet.available(record);accountReady=true;accountStatus=member?'':'未登录';render();
  }catch(error){accountStatus='账号连接失败';render();throw error;}
 }
 async function command(before,delta,requestId){
  Module.msaicheWalletHold=false;
  const seq=++sequence;Module.msaicheWalletCommand={id:requestId,seq,before,delta};
  const until=performance.now()+10000;
  while(Module.msaicheWalletAck?.seq!==seq){if(performance.now()>until)throw Error('原机未确认转币，请刷新恢复');await sleep(20);}
  if(!Module.msaicheWalletAck.ok)throw Error('请先完成本局，再操作游戏币池');
 }
 function snapshot(){
  if(owned&&record&&!record.deposit&&!record.refund&&ready&&Number.isInteger(Module.msaicheCredit)&&Module.msaicheCredit>=0){record.credit=Module.msaicheCredit;save();}
 }
 async function refund(recover=false){
  if(!record)return;
  if(!record.refund){if(!recover)snapshot();record.refund={id:id(),amount:record.credit||0,phase:'prepared'};save();}
  const p=record.refund;
  if(!recover&&p.phase==='prepared'){
   const s=native();if(!idle(s))throw Error('请先完成本局并收分，再退币');
   if(s.credit>=10){
    Module.msaicheInput=(Module.msaicheInput||0)|(1<<14);await sleep(150);Module.msaicheInput&=~(1<<14);
    const deadline=performance.now()+120000;
    while(native().credit>=10||native().paying){if(performance.now()>deadline)throw Error('原机退币尚未完成，请保留页面重试');await sleep(30);}
   }
   const remainder=native().credit;await command(remainder,-remainder,p.id);p.phase='cleared';save();
  }
  if(record.source==='browser')await browserLock(()=>{
   if(p.phase==='credited')return;
   if(p.before===undefined){p.before=read();if(p.before+p.amount>(member?.isVip ? 9999999 : 999999))throw Error('浏览游戏币余额空间不足');save();}
   const balance=read();
   if(balance!==p.before&&balance!==p.before+p.amount)throw Error('浏览币余额已变化，请保留页面重试');
   setBrowser(p.before+p.amount);p.phase='credited';save();
  });
  else {
   if(!accountReady)await account();if(!ownerOkay())throw Error('请登录本局原会员账号后返还游戏币');
   if(record.receipts?.length){const data=await post({action:'cashout',requestId:p.id,expectedMember:record.memberId,tickets:record.receipts,count:p.amount},closing);member.coinBalance=data.balance;}
  }
  window.CoinNetRank?.record(record.rankMemberId,p.id,record.invested,p.amount);
  record=null;save();
 }
 async function recover(){
  if(!record)return;
  if(record.deposit){
   const p=record.deposit;
   if(record.source==='browser')await browserLock(()=>{
    if(p.phase==='prepared'){
     // No balance snapshot means this request never reached the coin lock.
     // Retire only the unpaid request, then return any earlier funded credit.
     if(p.before===undefined&&p.amount===0){record.deposit=null;save();return;}
     const balance=read();if(balance===p.before){record.deposit=null;save();return;}
     if(balance!==p.before-p.amount)throw Error('上次浏览币转入尚未核对，请保留记录');
    }
    record.credit=(record.credit||0)+p.amount;record.invested=(record.invested||0)+p.amount;record.deposit=null;save();
   });
   else {
    await account();if(!ownerOkay())throw Error('请登录上次游戏使用的会员账号');
    const data=await post({action:'deposit',requestId:p.id,expectedMember:record.memberId,count:p.requested});
    if(!record.receipts.includes(p.id))record.receipts.push(p.id);
    record.credit=(record.credit||0)+data.amount;record.invested=(record.invested||0)+data.amount;record.deposit=null;save();
   }
  }
  await refund(true);
 }
 async function fund(requested){
  if(!ready||!owned||busy||closing)return;
  if(![1,10,100,999].includes(requested)){notice.textContent='请选择本次投币数量';render();return;}
  const source='browser';
  busy=true;render();
  try{
   if(source!=='browser'&&source!=='member')throw Error('请选择浏览币或会员币');
   const s=native();if(s.active||s.collect||s.win||s.paying)throw Error('请等本局结束并收分后再投币');
   if(record?.deposit)throw Error('上次转币尚未确认，请刷新恢复');
   // Check the selected destination before returning any existing game credit.
   // Selecting a source never moves coins or falls back to the other wallet.
   if(source==='member'){
    if(!accountReady)await account();
    if(!member?.id)throw Error('请登录后使用会员币');
    if(member.coinBalance<1)throw Error('会员币不足，请自行选择其他来源');
   }else if(read()<1)throw Error('浏览币不足，请自行选择其他来源');
   const targetMemberId=source==='member'?member.id:null;
   if(!ownerOkay())throw Error('请登录本局原会员账号');
   if(!allowed()){paused=true;if(s.credit===0&&idle(s))Module.msaicheWalletHold=true;window.UcgCoinTrial?.check('coin-challenge');throw Error('请登录后继续投币');}
   if(record&&record.source!==source&&!idle(native()))throw Error('请先完成本局并收分，再切换投币来源');
   if(record?.refund)await refund();
   if(record&&(record.source!==source||(s.credit===0&&idle(s))))await refund();
   if(closing)return;
   if(source==='member'&&member?.id!==targetMemberId)throw Error('账号已切换，请重新确认投币');
   if(!record){
    record={id:id(),source,rankMemberId:member?.id||null,memberId:source==='member'?member.id:null,receipts:[],credit:native().credit,invested:0};save();
   }
   if(!ownerOkay())throw Error('请登录本局原会员账号');
   if(record.source==='member'&&record.receipts.length>=256)throw Error('请先退币，再继续投币');
   if(record.source==='browser'&&read()<1)throw Error('浏览币不足，请自行选择其他来源');
   const before=native().credit;
   requested=Math.min(requested,999,65535-before);if(requested<1)throw Error('游戏币池已满');
   const p=record.deposit={id:id(),requested,amount:0,phase:'prepared'};save();
   if(record.source==='browser')await browserLock(()=>{
    p.before=read();p.amount=Math.min(requested,p.before);if(!p.amount){const error=Error('浏览游戏币不足，请重新选择投币');error.definitive=true;throw error;}save();
    setBrowser(p.before-p.amount);p.phase='paid';save();
   });
   else {
    const data=await post({action:'deposit',requestId:p.id,expectedMember:record.memberId,count:requested});
    p.amount=data.amount;p.phase='paid';record.receipts.push(p.id);member.coinBalance=data.balance;save();
   }
   // If departure won the race, leave the paid request for recovery instead of
   // applying it to a stopped machine or overwriting it with the native zero.
   if(closing)return;
   await command(before,p.amount,p.id);record.credit=before+p.amount;record.invested=(record.invested||0)+p.amount;record.deposit=null;save();paused=false;notice.textContent='';dialog.close();
  }catch(error){
   if(record?.deposit?.phase==='prepared'&&error.definitive){record.deposit=null;if(!record.credit&&!record.receipts.length)record=null;save();}
   paused=native().credit===0||!!record?.deposit;notice.textContent=error.message;
  }
  finally{busy=false;render();}
 }
 async function cashout(){
  if(!ready||!owned||busy||closing)return;
  if(record?.deposit){notice.textContent='上次转币尚未确认，请刷新恢复';return;}
  if(!idle(native())){notice.textContent='请先完成本局并收分，再退币';return;}
  busy=true;paused=true;render();
  try{await refund();notice.textContent='已退币，继续游玩请自行选择投币';}catch(error){notice.textContent=error.message;}finally{busy=false;render();}
 }
 async function exitGame(){
  if(!ready||!owned||busy||closing)return;
  if(record?.deposit){notice.textContent='上次转币尚未确认，请保留页面重试';render();return;}
  if(!idle(native())){notice.textContent='请先完成本局并收分，再退币退出';dialog.close();render();return;}
  busy=true;render();
  try{await refund();closing=true;Module.msaicheInput=0;Module.msaicheWalletHold=true;owned=false;releaseSession?.();location.href='/zh-CN/';}
  catch(error){notice.textContent=error.message;}
  finally{busy=false;render();}
 }
 const wallet=window.MsaicheWallet={
  memberId:()=>member?.id||null,
  canPlay:()=>ready&&owned&&!!record&&!busy&&!closing&&!dialog.open&&ownerOkay()&&!record.deposit&&!record.refund&&(allowed()||native().active||native().collect||native().win>0),
  canStart(){const s=native();if(!wallet.canPlay())return false;if(s.active||s.collect||s.win)return true;if(!allowed()){window.UcgCoinTrial?.check('coin-challenge');return false;}roundUntil=performance.now()+3000;return true;},
  fund,cashout,exit:exitGame,
  state:()=>({ready,owned,busy,closing,source:record?.source||null,credit:record?.credit||0,memberId:member?.id||null}),
  frame(){
   if(!ready)return;const s=native();
   if(s.active&&!lastActive&&performance.now()<roundUntil){if(!member?.id)window.UcgCoinTrial?.consume('coin-challenge');roundUntil=0;}lastActive=s.active;
   if(owned&&!busy&&!closing&&record&&s.credit!==record.credit&&performance.now()-dirtyAt>250){snapshot();dirtyAt=performance.now();}
   if(dialog.open){const next=[s.credit,s.bet,s.win,s.active,s.collect,s.paying].join(':');if(next!==viewState){viewState=next;render();}}
  },
 };
 pool.addEventListener('click',openFunding);
 sourceSelect.addEventListener('change',render);
 document.getElementById('close-funding').onclick=()=>dialog.close();
 document.getElementById('paid-coin').onclick=()=>void fund(Number(document.getElementById('coin-amount').value));
 document.getElementById('cashout').onclick=()=>void cashout();
 document.getElementById('exit-game').onclick=()=>void exitGame();
 dialog.addEventListener('close',()=>{firstPrompt=true;render();pool.focus({preventScroll:true});});
 dialog.addEventListener('click',event=>{if(event.detail>1&&event.target.closest('#paid-coin,#cashout,#exit-game')){event.preventDefault();event.stopImmediatePropagation();}},true);
 dialog.addEventListener('keydown',event=>{if(event.repeat&&(event.key==='Enter'||event.key===' ')&&event.target.closest('button'))event.preventDefault();});
 new MutationObserver(()=>show('funding-status',notice.textContent)).observe(notice,{childList:true,characterData:true,subtree:true});
 document.querySelector('[data-bit="14"]').onclick=()=>void cashout();
 window.addEventListener('ucg-member-access-changed',()=>{void account().catch(()=>{});});
 window.addEventListener('pagehide',()=>{
  if(!owned||closing)return;snapshot();closing=true;Module.msaicheInput=0;Module.msaicheWalletHold=true;
  void (async()=>{
   try{
    while(busy)await sleep(20);
    if(record?.deposit)await recover();else await refund(true);
   }catch(error){/* Keep the checkpoint for homepage/reentry recovery. */}
   finally{Module.msaicheInput=0;Module.msaicheWalletHold=true;owned=false;releaseSession?.();}
  })();
  render();
 });
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
 async function init(){
  void account().catch(()=>{});void window.UcgMemberAccess?.check().catch(()=>{});
  await new Promise((resolve,reject)=>navigator.locks.request('ucg-msaiche-session',{ifAvailable:true},async lock=>{
   if(!lock){reject(Error('本游戏已在另一个页面打开'));return;}
   owned=true;resolve();await new Promise(release=>{releaseSession=release;});
  }));
  busy=true;
  try{
   record=JSON.parse(localStorage.getItem(KEY)||'null');await recover();
   while(!closing&&(!window.Module||Module.msaicheBooting||Module.msaicheCredit!==0))await sleep(40);
  }finally{busy=false;}
  if(closing)return;
  Module.msaicheWalletHold=true;ready=true;notice.textContent='';render();if(!firstPrompt)openFunding();
 }
 init().catch(error=>{paused=true;notice.textContent=error.message;render();});
})();
