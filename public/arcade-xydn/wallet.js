(() => {
  'use strict';
 const POINTS_PER_COIN=1;
  const native=window.cjddzspNative, endpoint='/api/raiden?game=xydn';
  const balanceKey='game-adventure-coin-balance', coin=document.getElementById('paid-coin'),cashout=document.getElementById('cashout'),notice=document.getElementById('account-status');
  let accountStatus='正在登录';
  let db,record={version:1,round:null,snapshot:null,native:null},member=null,busy=false,ready=false,owned=false,saveBusy=false,initError=false;
  const selectedSource=()=> 'browser';
  const selectedAmount=()=>Number(document.getElementById('coin-amount').value)||1;
  const browserCoins=()=>Math.max(0,Math.floor(Number(localStorage.getItem(balanceKey))||0));
  const setBrowser=value=>{localStorage.setItem(balanceKey,String(value));window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:value}));};
  const withBrowser=fn=>navigator.locks.request('ggemu-browser-coins',fn);
  const wallet=window.cjddzspWallet={canPlay:()=>ready&&owned&&!busy&&!record.round?.pending&&!initError&&!!record.round?.invested&&!record.round.closed,deposit:()=>operate(deposit),cashout:()=>operate(refund)};
  wallet.state=()=>({ready,busy:busy||saveBusy,memberId:member?.id||null,browserCoins:browserCoins(),guest:accountStatus==='你还没有账号',browserRound:record.round?.source==='browser'&&!record.round.closed,invested:record.round?.invested||0});
  wallet.settle=async()=>{
    if(!ready||!owned||busy||saveBusy||initError)throw Error('请稍后重试退币');
    busy=true;render();
    try{if(record.round?.pending?.kind==='deposit')await deposit(true);await refund();if(record.round&&!record.round.closed)throw Error('退币尚未完成');}
    finally{busy=false;render();}
  };
  wallet.rankState=()=>{
    const round=record.round,value=native.read();
    return {memberId:round&&!round.closed?round.rankMemberId:(member?.id||null),active:ready&&owned&&!initError&&!round?.closed&&!round?.pending&&!!round?.invested,
      score:Math.floor(native.won()/POINTS_PER_COIN),roundId:round?.id||null};
  };
  const format=value=>Number(value).toLocaleString('zh-CN');
  const show=(id,value)=>{const el=document.getElementById(id);if(el&&el.textContent!==value)el.textContent=value;};
  function render(){
    const value=native.read(),round=record.round;
    show('account-name',member?.displayName||accountStatus);show('trial-credit',format(value?.rawCredit||0));show('trial-score',format(value?.score||0));show('browser-coins',format(browserCoins()));show('member-coins',member?format(member.coinBalance):accountStatus);
    show('invested-coins',format(round?.invested||0));
    const net=round?.closed?round.net:!round?0:Math.floor((value?.credit||0)/POINTS_PER_COIN)-(round?.invested||0);
    if(!busy)show('earned-coins',(net>0?'+':'')+format(net));
    document.getElementById('coin-amount').disabled=busy;
    document.getElementById('coin-label').textContent='+'+selectedAmount()+'分 · 5';
    coin.disabled=!ready||!owned||busy||saveBusy||!!window.cjddzspSessionClosing;cashout.disabled=!ready||!owned||busy||saveBusy;
    document.getElementById('exit-game').disabled=!ready||!owned||busy||saveBusy;
    const ranks=document.getElementById('open-ranks');if(ranks)ranks.disabled=!ready||busy||saveBusy;
    document.querySelectorAll('[data-code]').forEach(button=>{button.disabled=!wallet.canPlay()||(button.dataset.code==='KeyQ'&&!value?.canSelect)||(window.cjddzspSessionClosing&&(!native.read()?.bet||!['Digit1','KeyX','KeyC','KeyV','KeyZ','KeyG'].includes(button.dataset.code)));});
  }
  function persist(){return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(record,'active');tx.oncomplete=resolve;tx.onerror=()=>{initError=true;reject(tx.error||Error('游戏进度保存失败，请刷新恢复'));};tx.onabort=()=>{initError=true;reject(tx.error||Error('游戏进度保存失败，请刷新恢复'));};});}
  async function checkpoint(){record.native=native.read();await persist();}
  let accountRequest=null;
  function account(required=false){
    if(!accountRequest)accountRequest=readAccount().finally(()=>{accountRequest=null;});
    return accountRequest.then(value=>{if(required&&!value)throw Error('请登录本局会员账号');return value;});
  }
  async function readAccount(){
    const response=await window.BrowserOnlyCoins.response();
    if(!response.ok){accountStatus='账号连接失败';throw Error('会员余额暂时无法读取');}const next=(await response.json()).member||null;
    if(next)await retireMember(next);
    const owner=record.round?.source==='member'&&!record.round.closed?record.round.memberId:null;
    if(owner&&next?.id!==owner)throw Error('请恢复本局原会员账号后继续');
    member=next;if(member&&record?.round?.offlineMember&&!record.round.closed&&record.round.memberId===member.id)member.coinBalance=window.UcgLocalMemberWallet.available(record.round);accountStatus=member?'':'你还没有账号';render();return member;
  }
  async function post(body){const local=await window.UcgLocalMemberWallet?.post('xydn',body,[record?.round,...(record?.retired||[])],persist);if(local)return local;
    if (['rank', 'cashout-rank', 'wins-rank', 'time', 'payout'].includes(body.action)) return { ok: true, disabled: true };const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),body:JSON.stringify(body)});const data=await response.json().catch(()=>({error:response.status===403?'请求来源校验失败，请刷新后重试':'账号服务暂时无法读取，请重试'}));if(!response.ok)throw Error(data.error||'结算未完成，请重试');return data;}
  async function operate(fn){
    if(!owned||busy||saveBusy)return;
    if(initError){notice.textContent='本局恢复未完成，请刷新重试；原记录已保留';return;}
    if(!ready||window.__arcadeGame.paused||document.hidden){notice.textContent='请等待游戏就绪并保持页面可见';return;}
    window.cjddzspReleaseInputs?.();busy=true;notice.textContent=fn===deposit?'正在投币…':'正在退币…';render();
    try{await fn();}catch(error){notice.textContent=error.name==='TimeoutError'?'账号连接超时，请重试，不会重复扣币':error.message||'操作未完成，请重试';}finally{busy=false;render();}
  }
  async function deposit(finishing=false){
    if(!finishing&&!record.round?.pending&&!native.read()?.bet&&window.UcgCoinTrial&&!window.UcgCoinTrial.check('xydn'))return;
    if(record.round?.source==='member'&&!record.round.closed)throw Error('请先退币结清旧会员币牌局，再使用浏览币');
    if(window.cjddzspSessionClosing&&!finishing)return;
    if(!record.round?.pending&&!native.read()?.canDeposit)throw Error('请先完成本局并收分再投币');
    if(record.round?.pending?.kind==='refund')throw Error('请先点击退币完成上次结算');
    if(!record.round?.pending){
      const source=selectedSource();
      if(source==='member'&&!member)await account(true);
      const available=source==='browser'?browserCoins():Number(member?.coinBalance||0);
      if(available<1)throw Error(source==='browser'?'浏览游戏币不足':'会员游戏币不足');
      if(record.round&&!record.round.closed&&record.round.source!==source)await refund();
    }
    if(!record.round||record.round.closed){
      const value=native.read();if(value.credit||value.bet)throw Error('游戏余分与结算记录不一致，请保留页面核对');
      const source=selectedSource();
      record.round={id:crypto.randomUUID(),source,offlineMember:source==='member'&&!!window.UcgLocalMemberWallet,baseMemberBalance:member?.coinBalance||0,memberId:source==='member'?member.id:null,rankMemberId:member?.id||null,invested:0,receipts:[],closed:false,pending:null};
    }
    const round=record.round;
    if(round.source==='member'&&member?.id!==round.memberId)await account(true);
    if(!round.pending){
      if(round.receipts.length>=250)throw Error('请先退币结算本局再继续投币');
      if(round.source==='browser'&&browserCoins()<1)throw Error('浏览器游戏币不足，请先退币结清本局');
      await checkpoint();
      const requested=selectedAmount();
      const amount=round.source==='browser'?Math.min(requested,browserCoins()):null;
      if(native.read().credit+Math.max(1,(amount??requested)*POINTS_PER_COIN)>999999)throw Error('游戏余分已达上限，请先退币');
      round.pending={kind:'deposit',id:crypto.randomUUID(),phase:'prepared',requested,amount,before:native.read().inserted};await persist();
    }
    const pending=round.pending;
    if(pending.phase==='prepared'){
      if(round.source==='browser'){
        await withBrowser(async()=>{
          if(pending.balanceBefore===undefined){const available=browserCoins();if(available<pending.amount)throw Error('浏览币不足，请补足本次投币数量后重试');pending.balanceBefore=available;await persist();}
          const balance=browserCoins();
          if(balance!==pending.balanceBefore&&balance!==pending.balanceBefore-pending.amount)throw Error('浏览器余额已变化，请保留页面核对');
          if(balance===pending.balanceBefore)setBrowser(balance-pending.amount);
          pending.phase='paid';await persist();
        });
      }else{
        try{const data=await post({action:'deposit',count:pending.requested||100,requestId:pending.id,expectedMember:round.memberId});member.coinBalance=data.balance;pending.amount=data.amount;pending.phase='paid';await persist();}
        catch(error){if(error.message==='游戏币不足'){round.pending=null;if(!round.invested)round.closed=true;await persist();}throw error;}
      }
    }
    const delta=()=>(native.read().inserted-pending.before);
    if(delta()===0){
      pending.phase='delivering';await persist();await native.deposit(pending.amount*POINTS_PER_COIN,pending.id);
      try{await native.wait(()=>delta()>0);}catch(error){if(delta()===0){pending.phase='paid';await persist();}throw error;}
    }
    if(delta()!==pending.amount*POINTS_PER_COIN)throw Error('原版投币计数不匹配，请保留页面核对');
    round.invested+=pending.amount;if(round.source==='member')round.receipts.push(pending.id);
    round.pending=null;await checkpoint();notice.textContent='已投入 '+pending.amount+' 个'+(round.source==='browser'?'浏览器':'会员')+'游戏币';
  }
  async function refund(){
    const round=record.round;
    if(!round||round.closed){notice.textContent='本局已结清';return;}
    if(round.pending?.kind==='deposit')throw Error('请先点击投币完成上次入分，再退币');
    if(round.source==='member'&&member?.id!==round.memberId)await account(true);
    if(!round.pending){
      const value=native.read();
      if(value.bet)throw Error('请等原版完成本局并收分，再点击退币');
      const balance=round.source==='browser'?browserCoins():member.coinBalance;
      if(balance+Math.floor(value.credit/POINTS_PER_COIN)>(member?.isVip ? 9999999 : 999999))throw Error('游戏币余额空间不足，请先使用部分游戏币');
      await checkpoint();const current=native.read();if(current.credit!==value.credit)throw Error('原版正在结算，请稍后再退币');round.pending={kind:'refund',id:crypto.randomUUID(),phase:'clearing',points:current.credit,amount:Math.floor(current.credit/POINTS_PER_COIN),before:current.paidOut};await persist();
    }
    const pending=round.pending;
    if(pending.phase==='clearing'){
      const delta=()=>(native.read().paidOut-pending.before);
      if(native.read().credit>0||native.read().bet>0){
        await native.clear(pending.points??pending.amount,pending.id);
        try{await native.wait(()=>native.read().credit===0&&native.read().bet===0,12000);}catch(error){
          if(delta()===0){round.pending=null;await checkpoint();throw Error('请等原版完成本局并收分，再点击退币');}
          throw error;
        }
      }
      if(delta()!==(pending.points??pending.amount))throw Error('原版退币计数不匹配，请保留页面核对');
      pending.phase='crediting';await checkpoint();
    }
    if(round.source==='browser'&&pending.phase!=='credited'){
      await withBrowser(async()=>{
        if(pending.balanceBefore===undefined){pending.balanceBefore=browserCoins();if(pending.balanceBefore+pending.amount>(member?.isVip ? 9999999 : 999999))throw Error('浏览器游戏币余额空间不足');await persist();}
        const balance=browserCoins();if(balance!==pending.balanceBefore&&balance!==pending.balanceBefore+pending.amount)throw Error('浏览器余额已变化，请保留页面核对');
        if(balance===pending.balanceBefore)setBrowser(balance+pending.amount);
        pending.phase='credited';await persist();
      });
    }else if(round.source==='member'){const data=await post({action:'cashout',requestId:pending.id,expectedMember:round.memberId,tickets:round.receipts,count:pending.amount});member.coinBalance=data.balance;}
    window.CoinNetRank?.record(round.rankMemberId,round.id||pending.id,round.invested,pending.amount);
    round.closed=true;round.net=pending.amount-round.invested;round.pending=null;await persist();
    notice.textContent='已退回 '+format(pending.amount)+' 个'+(round.source==='browser'?'浏览器':'会员')+'游戏币';
  }
  // Retire the previous page without loading its game state. Only funds that
  // never entered the core, or an already started credit transfer, can return.
  async function retireBrowser(){
    for(const old of [...record.retired]){
      if(old.source!=='browser')continue;
      const pending=old.pending;
      if(pending?.kind==='refund'&&['crediting','credited'].includes(pending.phase)){
        if(pending.phase!=='credited')await withBrowser(async()=>{
          if(pending.balanceBefore===undefined){pending.balanceBefore=browserCoins();await persist();}
          const before=pending.balanceBefore,value=browserCoins();
          if(value!==before&&value!==before+pending.amount)throw Error('上次浏览器退币待核对');
          if(value===before)setBrowser(value+pending.amount);
          pending.phase='credited';await persist();
        });
      }else if(pending?.kind==='deposit'&&['prepared','paid','delivering'].includes(pending.phase)&&pending.balanceBefore!==undefined){
        await withBrowser(async()=>{
          const value=browserCoins(),before=pending.balanceBefore;
          if(value!==before&&value!==before-pending.amount)throw Error('上次未投游戏币待核对');
          if(value===before-pending.amount)setBrowser(before);
        });
      }
      window.CoinNetRank?.record(old.rankMemberId,old.id||old.pending?.id,old.invested,old.pending?.kind==='refund'&&['crediting','credited'].includes(old.pending.phase)?old.pending.amount:0);
      record.retired=record.retired.filter(row=>row!==old);await persist();
    }
  }
  async function retireMember(next){
    for(const old of [...(record.retired||[])]){
      if(old.source!=='member'||old.memberId!==next.id)continue;
      const pending=old.pending;
      if(!old.retirement){
        const crediting=pending?.kind==='refund'&&['crediting','credited'].includes(pending.phase);
        old.retirement={id:crediting?pending.id:crypto.randomUUID(),amount:crediting?pending.amount:0,tickets:[...old.receipts]};
        await persist();
      }
      const retirement=old.retirement;
      if(pending?.kind==='deposit'&&!retirement.tickets.includes(pending.id)){
        // Replay an uncertain debit with its original id before closing it.
        let debited=true;
        try{const result=await post({action:'deposit',count:pending.requested||100,requestId:pending.id,expectedMember:next.id});pending.amount=result.amount;}
        catch(error){if(error.message!=='游戏币不足')throw error;debited=false;}
        if(debited&&!retirement.tickets.includes(pending.id)){
          retirement.tickets.push(pending.id);
          if(['prepared','paid','delivering'].includes(pending.phase))retirement.amount+=pending.amount;
          await persist();
        }
      }
      if(retirement.tickets.length){
        const data=await post({action:'cashout',requestId:retirement.id,expectedMember:next.id,tickets:retirement.tickets,count:retirement.amount});
        next.coinBalance=data.balance;
      }
      window.CoinNetRank?.record(old.rankMemberId,old.id||old.pending?.id,old.invested,old.pending?.kind==='refund'&&['crediting','credited'].includes(old.pending.phase)?old.pending.amount:0);
      record.retired=record.retired.filter(row=>row!==old);await persist();
    }
  }
  async function initialize(){
    db=await new Promise((resolve,reject)=>{const request=indexedDB.open('xydn-wallet-v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('state');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    const saved=await new Promise((resolve,reject)=>{const request=db.transaction('state').objectStore('state').get('active');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    record.retired=saved?.retired||[];
    if(saved?.round&&!saved.round.closed)record.retired.push(saved.round);
    await persist();
    await retireBrowser();
    void account().catch(()=>{accountStatus='账号连接失败';render();});
    await native.ready();
    ready=true;
    if(record.round?.pending)notice.textContent=record.round.pending.kind==='refund'?'上次退币未完成，请点击退币继续':'上次投币未完成，请点击投币继续';
    else notice.textContent='';
    render();
  }
  if(document.getElementById('refresh-account'))document.getElementById('refresh-account').onclick=()=>void account().then(()=>{if(!busy)notice.textContent='账号余额已刷新';}).catch(error=>{notice.textContent=error.name==='TimeoutError'?'账号连接超时，请点击刷新重试':error.message;});
  coin.onclick=()=>void wallet.deposit();cashout.onclick=()=>void wallet.cashout();render();
  document.getElementById('coin-amount').addEventListener('change',render);
  if(!navigator.locks){notice.textContent='当前浏览器不支持可靠结算，请更新浏览器后重试';return;}
  void navigator.locks.request('xydn-active-game',{ifAvailable:true},async lock=>{
    if(!lock){notice.textContent='另一个页面正在运行西游斗牛，请先关闭它';return;}
    owned=true;
    try{await initialize();}catch(error){initError=true;notice.textContent=error.message||'本局恢复失败，请刷新重试';}
    await new Promise(resolve=>window.addEventListener('pagehide',resolve,{once:true}));
    owned=false;ready=false;render();
  });
  setInterval(render,250);
  setInterval(()=>{
    if(!wallet.canPlay()||saveBusy||!record.round||record.round.closed||window.__arcadeGame.paused||document.hidden)return;
    saveBusy=true;void checkpoint().catch(error=>{notice.textContent=error.message;}).finally(()=>{saveBusy=false;render();});
  },5000);
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
  window.addEventListener('storage',render);window.addEventListener('game-adventure-coin-balance-change',render);
})();
