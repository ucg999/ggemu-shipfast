// Recover abandoned wallets only after their game-wide ownership lock is released.
export async function recoverAutomaticGameRefunds(onMember:(id:string,balance:number)=>void=()=>{}) {
 if(!navigator.locks)return;
 try {
  const shuihu = JSON.parse(localStorage.getItem('ucg-shuihu-wallet-v1') || 'null');
  if (shuihu?.invested || shuihu?.pending || shuihu?.receipt) {
   // Use an absolute URL so Vite serves the public module without its ?import transform.
   const url = new URL('/arcade-shuihu/settlement.js?v=wallet2', window.location.origin).href;
   const {recoverShuihu} = await import(/* @vite-ignore */ url);
   await recoverShuihu();
  }
 } catch { /* Keep the machine record for the next visit or reconnect. */ }
 try {
  const iq = JSON.parse(localStorage.getItem('ucg-iqblocka-wallet-v2') || 'null');
  if (iq?.score >= 10 || iq?.transaction || iq?.receipt) {
   const url = new URL('/arcade-iqblocka/settlement.js?v=3', window.location.origin).href;
   const {recoverIq} = await import(/* @vite-ignore */ url);
   await recoverIq();
  }
 } catch { /* Retry from the saved SCORE on the next visit. */ }
 await navigator.locks.request('ggemu-automatic-coin-game',{ifAvailable:true},async lock=>{
  if(!lock)return;
  for(const game of ['wildbountyshowdown','mahjongways2','mahjongways','emojiriches','wildbandito','supermarketspree'])try{
   const key=game+'-wallet-v1',fractionKey=game+'-fractions-v1',balanceKey='game-adventure-coin-balance';
   const read=()=>JSON.parse(localStorage.getItem(key)||'null');
   let record=read();if(!record)continue;
   const save=()=>localStorage.setItem(key,JSON.stringify(record));
   const money=(value:number)=>Math.round(value*100)/100;
   // A closing old page can finish after releasing its lock. Its callback must
   // never clear or credit a different journal now occupying this storage key.
   const currentPending=(id:string,kind:string)=>{
    const latest=read();
    return latest&&latest.pending?.id===id&&latest.pending.kind===kind&&latest.source===record.source&&latest.memberId===record.memberId?latest:null;
   };
   const post=async(body:Record<string,unknown>)=>{const r=await fetch('/api/raiden?game='+game,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedMember:record.memberId,...body}),signal:AbortSignal.timeout(12000)});const j=await r.json();if(!r.ok)throw Error(j.error||'退币待重试');return j;};
   const finishDeposit=(id:string,amount:number)=>{
    const latest=currentPending(id,'deposit');if(!latest)return false;record=latest;
    if(!Number.isSafeInteger(amount)||amount<0)throw Error('投币金额待核对');
    const p=record.pending,carry=Number(p.fraction||0);
    if(carry>0){
     const rows=JSON.parse(localStorage.getItem(fractionKey)||'{}'),owner=record.source==='member'?record.memberId:'browser',row=rows[owner];
     if(row?.id!==id){
      if(Number(row?.amount)!==carry)throw Error('投币零头待核对');
      rows[owner]={amount:0,id};localStorage.setItem(fractionKey,JSON.stringify(rows));
     }
    }
    record.credit=money((record.credit||0)+amount+carry);record.invested=(record.invested||0)+amount;
    record.carried=money((record.carried||0)+carry);record.receipts||=[];
    if(amount&&!record.receipts.includes(id))record.receipts.push(id);
    record.pending=null;save();return true;
   };
   if(record.pending?.kind==='deposit'){
    const p=record.pending;let completed=false;
    if(record.source==='member'&&record.offlineMember){
     // These old local reservations have never debited the server wallet.
     completed=finishDeposit(p.id,Number.isSafeInteger(p.amount)?p.amount:0);
    }else if(record.source==='member'){
     const j=await post({action:'deposit',requestId:p.id,count:p.requested});
     completed=finishDeposit(p.id,j.amount);
    }else completed=await navigator.locks.request('ggemu-browser-coins',()=>{
     const latest=currentPending(p.id,'deposit');if(!latest)return false;record=latest;
     const pending=record.pending,balance=Number(localStorage.getItem(balanceKey)||0);
     if(pending.before===undefined&&pending.browserApplied!==true){record.pending=null;save();return true;}
     // A legacy before/after snapshot cannot prove a debit once another page
     // changes the balance. Retain its evidence instead of dropping the coins.
     // New deposits persist their applied marker while holding the coin lock,
     // so unrelated subsequent balance changes do not invalidate that receipt.
     if(!Number.isSafeInteger(pending.amount)||pending.amount<1||(pending.browserApplied!==true&&balance!==pending.before-pending.amount))throw Error('投币余额待核对');
     return finishDeposit(pending.id,pending.amount);
    });
    if(!completed)continue;
   }
   // Re-read after asynchronous work instead of overwriting a newer record.
   if(JSON.stringify(read())!==JSON.stringify(record))continue;
   if(!record.pending){const amount=Math.floor(record.credit||0);record.pending={kind:'refund',id:crypto.randomUUID(),amount,fraction:money((record.credit||0)-amount),netCents:null};save();}
   let p=record.pending;if(p.kind!=='refund')continue;
   let refunded=true;
   if(record.source==='member'){
    if(record.offlineMember){
     const delta=p.amount-(record.invested||0);let balance=record.baseMemberBalance;
     if(delta){const r=await fetch('/api/local-coin-settlement',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({game,expectedMember:record.memberId,requestId:p.id,delta,returned:p.amount}),signal:AbortSignal.timeout(12000)});const data=await r.json();if(!r.ok)throw Error(data.error||'退币待重试');balance=data.balance;}
     onMember(record.memberId,balance);
    }else{const result=await post({action:'cashout',requestId:p.id,tickets:record.receipts,count:p.amount});onMember(record.memberId,result.balance);}
   }else refunded=await navigator.locks.request('ggemu-browser-coins',()=>{
    const latest=currentPending(p.id,'refund');if(!latest)return false;record=latest;p=record.pending;
    const balance=Number(localStorage.getItem(balanceKey)||0);
    if(!p.browserApplied){
     if(p.before===undefined){p.before=balance;save();}
     if(balance===p.before)localStorage.setItem(balanceKey,String(balance+p.amount));else if(balance!==p.before+p.amount)throw Error('退币余额待核对');
     // Persist completion before fractional bookkeeping or notification can fail.
     p.browserApplied=true;save();
    }
    window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:Number(localStorage.getItem(balanceKey))}));
    return true;
   });
   const latest=currentPending(p.id,'refund');if(!refunded||!latest)continue;record=latest;p=record.pending;
   if(p.fraction>0){const fractions=JSON.parse(localStorage.getItem(fractionKey)||'{}'),owner=record.source==='member'?record.memberId:'browser';if(fractions[owner]?.id!==p.id){fractions[owner]={amount:money((fractions[owner]?.amount||0)+p.fraction),id:p.id};localStorage.setItem(fractionKey,JSON.stringify(fractions));}}
   if(currentPending(p.id,'refund'))localStorage.setItem(key,'null');
  }catch{ /* Keep each journal intact for reconnection or the next visit. */ }
 });
}
