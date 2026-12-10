(()=>{
 'use strict';
 const endpoint='/api/raiden?game=mgdh',recordKey='mgdh-wallet-v1',balanceKey='game-adventure-coin-balance';
 const coin=document.querySelector('[data-code="Digit5"]'),cashout=document.querySelector('[data-code="Digit4"]'),notice=document.getElementById('exit-status');
 let record=null,ready=false,owned=false,busy=false,release;
 const save=()=>localStorage.setItem(recordKey,JSON.stringify(record));
 const browserBalance=()=>Math.max(0,Number(localStorage.getItem(balanceKey))||0);
 const setBrowser=value=>{localStorage.setItem(balanceKey,String(value));dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:value}));};
 const member=()=>window.mgdhAccount?.view().member;
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const selector=document.getElementById('coin-amount');
 const selected=()=>[1,10,100].includes(Number(selector.value))?Number(selector.value):1;
 const remaining=()=>record?.pending?.paid?Math.max(0,(record.pending.amount||1)-(record.pending.delivered||0)):0;
 const read=()=>window.mgdhNative?.read();
 function render(){
  coin.disabled=!ready||!owned||busy||!!window.mgdhExit?.pending;
  cashout.disabled=!ready||!owned||busy;selector.disabled=busy;
  document.getElementById('invested-coins').textContent=record?.invested||0;
  document.getElementById('earned-coins').textContent=record?((read()?.credit||0)+remaining()-record.invested):0;
  document.getElementById('funding-source').textContent=record?(record.source==='browser'?'浏览游戏币':'账号游戏币'):'仅使用浏览币';
 }
 async function post(action,data,owner=record?.owner){const local=await window.UcgLocalMemberWallet?.post('mgdh',{action,expectedMember:owner,...data},[record],save);if(local){window.mgdhAccount?.balance(local.balance);return local;}
    if (['rank', 'cashout-rank', 'wins-rank', 'time', 'payout'].includes(action)) return { ok: true, disabled: true };
  const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),body:JSON.stringify({action,expectedMember:owner,...data})});
  const body=await response.json();if(!response.ok)throw Object.assign(Error(body.error||'结算失败，请重试'),{status:response.status});
  window.mgdhAccount?.balance(body.balance);return body;
 }
 async function chargePending(){
  const pending=record.pending;if(!pending||pending.paid)return;
  if(record.source==='browser'){
   await navigator.locks.request('ggemu-browser-coins',()=>{
    if(browserBalance()<1)throw Error('浏览游戏币不足');
    pending.amount=Math.min(pending.requested||1,Math.floor(browserBalance()));setBrowser(browserBalance()-pending.amount);pending.paid=true;record.invested+=pending.amount;save();
   });
  }else{
   let result;
   try{result=await post('deposit',{requestId:pending.id,count:pending.requested||1});}
   catch(error){if(!error.status){pending.uncertain=true;save();}else if(!pending.uncertain){record.pending=null;save();}throw error;}
   if(!Number.isInteger(result.amount)||result.amount<1||result.amount>(pending.requested||1))throw Error('投币金额不匹配');pending.amount=result.amount;
   pending.paid=true;record.tickets.push(pending.id);record.invested+=pending.amount;save();
  }
 }
 async function deliverPending(){
  if(!record.pending)return;
  await chargePending();
  const pending=record.pending;
  while((pending.delivered||0)<(pending.amount||1)){
   const before=read();if(!before)throw Error('原机尚未准备好，已扣游戏币会保留等待投入');
   if(!pending.injected){pending.beforeCredit=before.credit;pending.injected=true;save();window.mgdhPulse('Digit5','5');}
   let accepted=false;
   for(let i=0;i<40;i++){
    await wait(100);const value=read();
    if(value&&value.credit>=pending.beforeCredit+1){accepted=true;break;}
   }
   if(!accepted)throw Error('原机尚未接受投币，已扣游戏币保留；请点投币重试或退币');
   window.mgdhNative.depositFinished?.();pending.delivered=(pending.delivered||0)+1;pending.injected=false;save();
   notice.textContent='已投 '+pending.delivered+' / '+(pending.amount||1)+' 游戏币';
   await wait(220);
  }
  record.pending=null;save();notice.textContent='';
 }

 async function returnFunds(amount){
  if(!record)return;
  if(!record.refund){record.refund={id:crypto.randomUUID(),amount};save();}
  const refund=record.refund;
  if(record.source==='browser'){
   await navigator.locks.request('ggemu-browser-coins',()=>{
    // Retain a local receipt for normal retry and reload recovery.
    const key='mgdh-browser-return:'+refund.id;
    if(!localStorage.getItem(key)){setBrowser(browserBalance()+refund.amount);localStorage.setItem(key,'1');}
    window.CoinNetRank?.record(record.rankMember,refund.id,record.invested,refund.amount);
    record=null;save();
   });
  }else{
   if(record.tickets.length)await post('cashout',{requestId:refund.id,tickets:record.tickets,count:refund.amount});
   window.CoinNetRank?.record(record.rankMember,refund.id,record.invested,refund.amount);
    record=null;save();
  }
 }
 async function refund(){
  if(!record){if((read()?.credit||0)>0)throw Error('当前余分不是本次游戏币投入，请重新加载游戏');return;}
  if(record.refund){await returnFunds(record.refund.amount);return;}
  const state=read();if(!state)throw Error('正在等待原机准备');
  if(state.inHand)throw Error('本局尚未结束，请完成牌局后退币');
  if(record.pending&&!record.pending.paid)await chargePending();
  const amount=state.credit+Math.max(0,remaining()-(record.pending?.injected?1:0));
  if(!record.payout){record.payout={amount};save();}
  let stable=0;
  for(let i=0;i<100;i++){
   const value=read();
   if(!value||value.inHand)throw Error('原机仍在牌局中，余分保留');
   if(value.credit===0){if(++stable>=3){record.refund={id:crypto.randomUUID(),amount:record.payout.amount};save();await returnFunds(record.refund.amount);notice.textContent='已退回 '+amount+' 游戏币';return;}}
   else{stable=0;if(i%10===0)window.mgdhPulse('Digit4','4');}
   await wait(150);
  }
  throw Error('原机暂未完成退币，余分和退币记录已保留，请重试');
 }
 async function deposit(){
  if(record?.source==='member')throw Error('请先退币结清旧会员币牌局');
  let useMember=false;
  notice.textContent='';
  if(!read()||!window.__arcadeGame.loaded)throw Error('请等待游戏加载完成');
  if(window.__arcadeGame.paused)throw Error('请关闭排行榜后投币');
  if(record?.refund||record?.payout)await refund();
  if(record?.pending){await deliverPending();return;}

  if(record?.source==='member'&&record.tickets.length>=256)throw Error('请先退币结清本局，再继续投币');
  if(!record){
   if((read()?.credit||0)>0||read()?.inHand)throw Error('当前原机存在试玩牌局，请刷新后使用游戏币');
   const account=member(),source='browser';
   if(source==='member'&&!account)throw Error('浏览游戏币不足，请登录账号后投币');
   record={source,offlineMember:source==='member'&&!!window.UcgLocalMemberWallet,baseMemberBalance:account?.coinBalance||0,owner:source==='member'?account.id:null,rankMember:account?.id||null,tickets:[],invested:0,pending:null,payout:null,refund:null};save();
  }
  record.pending={id:crypto.randomUUID(),paid:false,requested:selected(),delivered:0};save();await deliverPending();
 }
 async function operate(action){
  if(!ready||!owned)throw Error('游戏币系统正在准备，或本游戏已在其它窗口打开');
  if(busy)throw Error('正在处理投退币，请稍候');
  busy=true;render();
  try{return await action();}finally{busy=false;render();}
 }
 const report=operation=>void operation.catch(error=>notice.textContent=error.message);
 const wallet=window.mgdhWallet={
  deposit:()=>operate(deposit),cashout:()=>operate(refund),
  canPlay:()=>ready&&owned&&!busy&&!record?.pending&&!record?.payout&&!record?.refund,
  state:()=>({ready,owned,busy,invested:record?.invested||0,source:record?.source,rankMember:record?.rankMember,pending:!!record?.pending})
 };
 coin.onclick=()=>report(wallet.deposit());cashout.onclick=()=>report(wallet.cashout());
 addEventListener('keydown',event=>{
  if(!event.isTrusted)return;
  if(['Digit5','Digit4','KeyW'].includes(event.code)){
   event.preventDefault();event.stopImmediatePropagation();if(event.repeat)return;
   if(event.code==='Digit5'){if(!window.mgdhExit?.pending)report(wallet.deposit());}else report(wallet.cashout());return;
  }
  if(!wallet.canPlay()){event.preventDefault();event.stopImmediatePropagation();}
 },true);
 async function initialize(){
  await window.mgdhAccount.ready;
  await navigator.locks.request('mgdh-wallet-instance',{ifAvailable:true},async lock=>{
   if(!lock){notice.textContent='本游戏已在其它窗口打开，请先关闭另一窗口';return;}
   owned=true;
   try{
    record=JSON.parse(localStorage.getItem(recordKey)||'null');
    if(record){
     if(record.pending&&!record.pending.paid){
      try{await chargePending();}catch(error){if(record.source==='member'&&![400,401,409].includes(error.status))throw error;if(error.status===401||error.status===409)throw error;record.pending=null;save();}
     }
     // A new native instance forfeits only previously inserted, unreturned credit.
     await returnFunds(record.refund?.amount??remaining());
    }
    ready=true;render();
   }catch(error){notice.textContent=error.message+'；刷新账号后重新加载重试';render();}
   await new Promise(resolve=>release=resolve);
  });
 }
 addEventListener('pagehide',()=>{ready=false;release?.();});
 setInterval(render,500);render();void initialize().catch(error=>notice.textContent=error.message);
})();
