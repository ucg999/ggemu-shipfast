(() => {
  'use strict';
  const endpoint='/api/raiden?game=wildbountyshowdown', balanceKey='game-adventure-coin-balance';
  const fractionKey='wildbountyshowdown-fractions-v1';
  const cashoutRanksKey='wildbountyshowdown-cashout-ranks-v2';
  let rankSync=null,unloading=false;
  const journalKey='wildbountyshowdown-wallet-v1', ranksKey='wildbountyshowdown-ranks-v2';
  let frame=document.getElementById('screen');
  const notice=document.getElementById('notice');
  let record=null,member=null,ready=false,owned=false,busy=false,spinning=false,active=false,closing=false,lastInput=0;
  const exitSettlement=document.documentElement?.dataset?.exitSettlement==='true';
  const automaticMode=document.documentElement?.dataset?.autoWallet==='true';let automaticSource=null;let funding=null,releaseSession=null;
  let accountStatus='正在登录',rankRows={};
  let startupGate=null,releaseStartup=null,failStartup=null;
  let pendingWork=null,exitWork=null;
  const manualMode=document.documentElement?.dataset?.manualWallet==='true';
  const selectedSource=()=> 'browser';
  function openFunding(){const dialog=document.getElementById('funding-dialog');if(dialog&&!dialog.open)dialog.showModal?.();}
  function currentPending(wallet,p){
    const latest=JSON.parse(localStorage.getItem(journalKey)||'null');
    if(record!==wallet||latest?.pending?.id!==p.id)throw Error('游戏币记录已变化，已保留余额，请重新进入核对');
    return latest;
  }
  const coins=()=>Math.max(0,Math.floor(Number(localStorage.getItem(balanceKey))||0));
  const money=x=>{const value=Math.round(Number(x)*100)/100;return Object.is(value,-0)?0:value;};
  const save=()=>localStorage.setItem(journalKey,JSON.stringify(record));
  const setCoins=n=>{localStorage.setItem(balanceKey,String(n));window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:n}));};
  const browserLock=fn=>navigator.locks.request('ggemu-browser-coins',fn);
  const readCredit=()=>record?.credit||0;
  const fractionOwner=()=>record?.source==='member'?record.memberId:'browser';
  const fractions=()=>JSON.parse(localStorage.getItem(fractionKey)||'{}');
  const readFraction=()=>Number(fractions()[fractionOwner()]?.amount||0);
  function writeFraction(amount,id){const data=fractions();data[fractionOwner()]={amount:money(amount),id};localStorage.setItem(fractionKey,JSON.stringify(data));}
  const format=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:2});
  const show=(id,text)=>document.getElementById(id).textContent=text;
  function render(){
    show('browser-coins',format(coins()));show('member-coins',member?format(member.coinBalance):accountStatus);
    show('invested-coins',format(record?.invested||0));show('credit-coins',readCredit().toFixed(2));
    const fraction=document.getElementById('fraction-coins');if(fraction)fraction.textContent=format(readFraction());
    show('earned-coins',money(readCredit()-(record?.invested||0)-(record?.carried||0)).toFixed(2));
    const bets=document.getElementById('open-bets');if(bets)bets.disabled=!ready||!owned||busy||spinning||active||closing;
    for(const id of ['paid-coin','cashout','exit-game','coin-amount'])document.getElementById(id).disabled=!ready||!owned||busy||spinning||closing;
    const sourcePicker=document.getElementById('coin-source');
    if(sourcePicker){
      sourcePicker.disabled=!ready||!owned||busy||spinning||active||closing;
      const memberOption=sourcePicker.querySelector?.('option[value="member"]');
      if(memberOption){memberOption.disabled=!member;memberOption.textContent=member?'会员游戏币':'会员游戏币（需登录）';}
    }
    window.dispatchEvent(new CustomEvent('pg-wallet-state',{detail:{ready,owned,busy,spinning,active,credit:readCredit(),source:record?.source||null,selectedSource:selectedSource(),memberId:member?.id||null,notice:notice.textContent}}));
  }
  async function post(body,exiting=false){
    if (['rank', 'cashout-rank', 'wins-rank', 'time', 'payout'].includes(body.action)) return { ok: true, disabled: true };
    const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',keepalive:exiting||body.action==='rank'||body.action==='cashout-rank',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
    const data=await response.json();if(!response.ok)throw Error(data.error||'结算未完成，请重试');return data;
  }
  async function account(){
    const response=await window.BrowserOnlyCoins.response();
    if(!response.ok)throw Error('账号连接失败');member=(await response.json()).member||null;accountStatus=member?'':'你还没有账号';render();
  }
  const runtime=()=>frame.contentWindow?.__PG_OFFLINE__;
  function assertOwner(){if(record?.source==='member'&&member?.id!==record.memberId)throw Error('请登录本局原会员账号后退币');}
  async function settleExitRecord(p,exiting){
    const delta=p.amount-record.invested;
    if(!delta)return {balance:record.baseMemberBalance};
    const response=await fetch('/api/local-coin-settlement',{method:'POST',credentials:'same-origin',keepalive:exiting,headers:{'Content-Type':'application/json'},body:JSON.stringify({game:'wildbountyshowdown',requestId:p.id,expectedMember:record.memberId,delta,returned:p.amount})});
    const data=await response.json();if(!response.ok)throw Error(data.error||'结算未完成，本地记录已保留');return data;
  }
  function finishPending(exiting=false){
    if(pendingWork)return pendingWork;
    if(!record?.pending)return Promise.resolve();
    pendingWork=completePending(exiting).finally(()=>pendingWork=null);
    return pendingWork;
  }
  async function completePending(exiting=false){
    const wallet=record,p=wallet?.pending;if(!p)return;
    currentPending(wallet,p);
    if(p.kind==='deposit'){
      if(record.source==='browser')await browserLock(async()=>{
        const latest=currentPending(wallet,p);if(latest.pending.browserApplied)p.browserApplied=true;
        if(p.before===undefined){p.before=coins();p.amount=Math.min(p.requested,p.before);if(!p.amount)throw Error('浏览游戏币不足');save();}
        if(!p.browserApplied){
          if(coins()===p.before)setCoins(p.before-p.amount);
          else if(coins()!==p.before-p.amount)throw Error('浏览游戏币发生变化，记录已保留，请重新进入核对');
          p.browserApplied=true;save();
        }
      });
      else if(record.offlineMember){
        assertOwner();if(p.amount===undefined){p.amount=Math.min(p.requested,member.coinBalance);if(!p.amount)throw Error('会员游戏币不足');save();}
        member.coinBalance=Math.max(0,record.baseMemberBalance-record.invested-p.amount);
      }
      else {
        assertOwner();
        try {
          const result=await post({action:'deposit',expectedMember:record.memberId,requestId:p.id,count:p.requested});
          p.amount=result.amount;member.coinBalance=result.balance;
        } catch(error) {
          // A legacy deposit may already be committed. Only discard it when the server confirms it rejected the denomination.
          if([1,10,100,1000].includes(p.requested)||error.message!=='投币档位无效')throw error;
          record.pending=null;save();return;
        }
      }
      currentPending(wallet,p);
      if(p.fraction===undefined){p.fraction=readFraction();save();}
      writeFraction(0,p.id);
      record.credit=money(record.credit+p.amount+p.fraction);record.carried=money((record.carried||0)+p.fraction);record.invested+=p.amount;record.receipts.push(p.id);record.pending=null;save();
    }else{
      if(record.source==='browser')await browserLock(async()=>{
        const latest=currentPending(wallet,p);
        if(latest.pending.before!==undefined)p.before=latest.pending.before;
        if(latest.pending.browserApplied)p.browserApplied=true;
        if(!p.browserApplied){
          if(p.before===undefined){p.before=coins();save();}
          if(coins()===p.before)setCoins(p.before+p.amount);
          else if(coins()!==p.before+p.amount)throw Error('退币余额发生变化，记录已保留，请重新进入核对');
          p.browserApplied=true;save();
        }
      });
      else {assertOwner();const result=record.offlineMember?await settleExitRecord(p,exiting):await post({action:'cashout',expectedMember:record.memberId,requestId:p.id,tickets:record.receipts,count:p.amount},exiting);member.coinBalance=result.balance;}
      currentPending(wallet,p);
      if(p.fraction>0&&fractions()[fractionOwner()]?.id!==p.id)writeFraction(readFraction()+p.fraction,p.id);
      window.CoinNetRank?.record(record.rankMemberId,p.id,record.invested,p.amount);
      recordCashout(p);
      record=null;save();
      void window.mahjongWaysSyncRanks();
    }
  }
  async function refund(rank=true){
    await finishPending();if(!record)return;
    if(active||spinning)throw Error('请等本局连消及免费旋转结算完再退币');
    const amount=Math.floor(readCredit());
    record.pending={kind:'refund',id:crypto.randomUUID(),amount,fraction:money(readCredit()-amount),netCents:!rank?null:Math.round(money(readCredit()-record.invested-(record.carried||0))*100)};save();await finishPending();
  }
  async function deposit(){
    if(record?.source==='member')throw Error('请先退币结清旧会员币牌局');
    if(active)throw Error('请先完成本局再投币');
    if(record?.pending?.kind==='deposit'){await finishPending();if(!unloading)runtime()?.updateBalance(readCredit());return;}
    await finishPending();if(unloading)return;
    const requested=automaticSource ? 1000 : Number(document.getElementById('coin-amount').value);
    if(!Number.isSafeInteger(requested)||requested<1||requested>1000||(!automaticMode&&![1,10,100,1000].includes(requested)))throw Error('请选择投币数量');
    const useMember=false;
    const source='browser';
    if(manualMode){
      // Validate the chosen wallet before returning the current session. Merely
      // choosing a source never moves funds, and a short wallet never falls back.
      if(source==='member'){
        if(!member)await account();
        if(unloading)return;
        if(!member)throw Error('请先登录会员账号后使用会员币');
        if(member.coinBalance<1)throw Error('会员币不足，请补充余额或手动选择浏览币');
      }else if(coins()<1)throw Error('浏览币不足，请补充余额或手动选择会员币');
      if(record&&record.source!==source){await refund(false);if(!unloading)runtime()?.updateBalance(0);}
    }else if(record?.source==='browser'&&useMember){await refund(false);if(!unloading)runtime()?.updateBalance(0);}
    if(unloading)return;
    if(!record&&coins()<1&&(!member||member.coinBalance<1))throw Error('可用游戏币不足，请先补充余额');
    if(record&&readCredit()<0.01){await refund(false);}
    if(!record){record={source,offlineMember:!manualMode&&exitSettlement&&source==='member',baseMemberBalance:member?.coinBalance||0,memberId:source==='member'?member.id:null,rankMemberId:member?.id||null,credit:0,invested:0,receipts:[],pending:null};save();}
    if(record.receipts.length>=250)throw Error('请先退币后再投币');assertOwner();
    record.pending={kind:'deposit',id:crypto.randomUUID(),requested};save();await finishPending();if(!unloading)runtime()?.updateBalance(readCredit());
  }
  function reloadGame(){const next=frame.cloneNode(false);frame.replaceWith(next);frame=next;frame.src='/135/index.html';}
  async function operate(fn){if(!ready||!owned||busy||spinning||closing||unloading||funding)return;busy=true;render();try{await fn();notice.textContent='';}catch(e){notice.textContent=e.message||'操作未完成，请重试';}finally{busy=false;render();}}
  function saveRanks(){localStorage.setItem(ranksKey,JSON.stringify(rankRows));}
  function recordCashout(p){
    const id=record.rankMemberId;if(!id||!Number.isSafeInteger(p.netCents)||!p.netCents)return;
    const data=JSON.parse(localStorage.getItem(cashoutRanksKey)||'{}');
    const row=data[id]??={device:crypto.randomUUID(),winsCents:0,lossesCents:0,lastCashout:null};
    if(row.lastCashout===p.id)return;
    if(p.netCents>0)row.winsCents+=p.netCents;else row.lossesCents-=p.netCents;
    row.lastCashout=p.id;localStorage.setItem(cashoutRanksKey,JSON.stringify(data));
  }
  function rankRow(){const id=record?.rankMemberId;return id?(rankRows[id]??= {device:crypto.randomUUID(),score:0,elapsedMs:0}):null;}
  function spendable(){return readCredit();}
  async function autoFund(required=0){
    if(!automaticMode||!owned||!ready||unloading||active||spinning)return;
    const beforeFunding=readCredit();
    await finishPending();
    if(!record&&coins()>0){
      automaticSource='browser';
      try{while(coins()>0&&(!record||record.source==='browser')){await deposit();if(record.receipts.length>=249)break;}}finally{automaticSource=null;}
    }
    if(required>readCredit()&&!active)throw Error('浏览币不足，请到账号中转出会员币');
    if(readCredit()!==beforeFunding&&!active)runtime()?.updateBalance(spendable());
  }
  const api=window.mahjongWaysWallet={
    prepare(required){if(!funding)funding=(async()=>{
      if(startupGate)await startupGate;
      if(automaticMode)return autoFund(required);
      if(!ready||!owned||unloading||busy||pendingWork||record?.pending)throw Error('请等待游戏币结算完成');
      // Free spins/cascades use their existing round, even with zero spendable coins.
      if(!active&&(!record||Number(required)>readCredit()+0.001)){
        notice.textContent='游戏余币不足，请选择数量后投币';openFunding();render();throw Error(notice.textContent);
      }
    })().finally(()=>funding=null);return funding;},
    sdk:{
      async getBagStatus(){if(!ready||!owned||unloading)return {bag_count:0,bag_max:999999};return {bag_count:automaticMode&&!spinning?spendable():readCredit(),bag_max:999999};},
      async settle(changes){
        if(!ready||unloading||!record||!owned||record.pending)throw Error('游戏已退出或尚未投币');
        const debit=money(changes.filter(c=>c.type==='debit').reduce((a,c)=>a+c.amount,0));
        const credit=money(changes.filter(c=>c.type==='credit').reduce((a,c)=>a+c.amount,0));
        if(!Number.isFinite(debit)||!Number.isFinite(credit)||debit<0||!Number.isInteger(debit)||debit>100||credit<0||debit>readCredit()+0.001)throw Error('游戏币余额不足');
        if(debit>0&&!member&&window.UcgCoinTrial&&!window.UcgCoinTrial.consume('wildbountyshowdown'))throw Error('游客试玩已满5局，请登录后继续');
        record.credit=money(readCredit()-debit+credit);save();render();
        return {bag_count:readCredit(),bag_max:999999};
      }
    },
    begin(){if(!ready||!owned||busy||spinning||!record||record.pending||closing&&!active)throw Error('请先投币，或等待当前结算');if(!active&&!member&&window.UcgCoinTrial&&!window.UcgCoinTrial.check('wildbountyshowdown'))throw Error('游客试玩已满5局，请登录后继续');spinning=true;lastInput=performance.now();document.dispatchEvent(new Event("pointerdown"));render();},
    roundEnded(value){active=value;},
    end(){spinning=false;render();if(closing&&!active)setTimeout(()=>void exit(),1200);},
    playing(){return owned&&ready&&!unloading&&!closing&&!busy&&!record?.pending&&!!record?.invested&&!document.hidden&&(active||spinning||performance.now()-lastInput<120000);},
    async syncRanks(){
      if(rankSync)return rankSync;
      const owner=member?.id;if(!owner)return;
      rankSync=(async()=>{
        const results=JSON.parse(localStorage.getItem(cashoutRanksKey)||'{}')[owner];
        const row=rankRows[owner];
        if(row)await post({action:'rank',rankVersion:2,expectedMember:owner,device:row.device,score:0,elapsedMs:row.elapsedMs});
        if(results)await post({action:'cashout-rank',rankVersion:2,expectedMember:owner,device:results.device,winsCents:results.winsCents,lossesCents:results.lossesCents});
      })();
      try{await rankSync;}finally{rankSync=null;}
    },
    state(){return {ready,owned,busy,spinning,active,credit:readCredit(),source:record?.source||null,memberId:member?.id||null,notice:notice.textContent};}
  };
  async function exit(){
    if(active||spinning){closing=true;notice.textContent='本局结束后退光游戏币退出，请完成当前连消或免费旋转';render();return;}
    closing=false;await operate(async()=>{await refund();void window.mahjongWaysSyncRanks();frame.remove();location.href='/zh-CN/';});
  }
  document.getElementById('open-bets').onclick=()=>{
    if(!ready||!owned||busy||spinning||active||closing){notice.textContent='请等待本局结算后再调整投注';return;}
    try {
      const game=runtime();
      if(!game?.openBetSettings)throw Error('请等待游戏加载完成');
      game.openBetSettings();notice.textContent='';
    } catch(error){notice.textContent=error.message;}
  };
  document.getElementById('paid-coin').onclick=()=>void operate(async()=>{await deposit();if(!unloading&&readCredit()>0)document.getElementById('funding-dialog')?.close?.();});
  document.getElementById('cashout').onclick=()=>void operate(async()=>{await refund();if(!unloading)runtime()?.updateBalance(0);});
  document.getElementById('exit-game').onclick=()=>void exit();
  window.mahjongWaysSyncRanks=()=>api.syncRanks().catch(e=>show('rank-sync-status',e.message));

  document.getElementById('coin-source')?.addEventListener?.('change',render);
  window.addEventListener('storage',render);
  setInterval(()=>{const row=rankRow();if(row&&api.playing()&&!document.querySelector('dialog[open]')){row.elapsedMs+=1000;saveRanks();}},1000);
  setInterval(()=>void window.mahjongWaysSyncRanks(),3600000);
  function returnOnClose(){
    if(exitWork)return exitWork;
    exitWork=(async()=>{
      try{
        // Complete any in-flight debit/refund with its original ID before closing this session.
        await funding?.catch(()=>{});await finishPending(true);
        if(record&&!record.pending){
          const amount=Math.floor(readCredit());
          record.pending={kind:'refund',id:crypto.randomUUID(),amount,fraction:money(readCredit()-amount),netCents:null};save();
        }
        await finishPending(true);
      }finally{owned=false;releaseSession?.();render();}
    })().finally(()=>exitWork=null);
    return exitWork;
  }
  window.addEventListener('pagehide',()=>{
    unloading=true;ready=false;void returnOnClose().catch(()=>{});
    void api.syncRanks().catch(()=>{});
  });
  async function retryRefund(){if(exitWork||!record?.pending||record.pending.kind!=='refund'||busy||funding)return;busy=true;try{await finishPending(unloading);}catch{}finally{busy=false;render();}}
  window.addEventListener('online',()=>void retryRefund());
  setInterval(()=>{if(record?.pending?.kind==='refund')void retryRefund();},3600000);
  if(automaticMode)setInterval(()=>{if(!automaticMode||!ready||!owned||busy||spinning||active||closing||unloading||funding||record?.pending)return;const bet=runtime()?.selectedBet?.()||0;if(bet>readCredit()&&member?.coinBalance>0)void api.prepare(bet).catch(e=>notice.textContent=e.message);},500);
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
  async function settleLegacyBrowserFraction(){
    await browserLock(async()=>{
      const data=fractions(),row=data.browser;
      if(!row?.migration)return;
      const pending=row.migration;
      if(pending.amount){
        if(coins()===pending.before)setCoins(pending.before+pending.amount);
        else if(coins()!==pending.before+pending.amount)throw Error('旧版余币结算待核对，请保留当前页面');
      }
      row.amount=0;row.id=pending.id;delete row.migration;localStorage.setItem(fractionKey,JSON.stringify(data));
    });
  }
  async function init(){
    if(unloading)return;
    notice.textContent='正在后台连接游戏币…';
    try{rankRows=JSON.parse(localStorage.getItem(ranksKey)||'{}');record=JSON.parse(localStorage.getItem(journalKey)||'null');
      const previous=record;let browserReconciled=false;
      if(previous){
        if(previous.source==='browser'){
          await finishPending();if(record)await refund(false);
          await settleLegacyBrowserFraction();browserReconciled=true;
          ready=true;render();if(automaticMode)await autoFund();releaseStartup();
        }
      }
      if(!previous){await settleLegacyBrowserFraction();ready=true;render();if(!automaticMode)releaseStartup?.();}
      if(automaticMode&&!previous){ready=true;await autoFund();}
      await account().catch(()=>{accountStatus='账号连接失败';render();});if(unloading)return;
      if(previous&&!browserReconciled&&record===previous){
        if(record.source==='member'&&member?.id!==record.memberId)throw Error('请登录上次投币账号后清理未完成结算');
        if(record.pending?.kind==='refund')await finishPending();
        else {await finishPending();await refund(false);}
      }
      if(previous&&!browserReconciled)await settleLegacyBrowserFraction();
      ready=true;render();if(automaticMode)await autoFund();releaseStartup?.();if(automaticMode&&!active&&!spinning)runtime()?.updateBalance(spendable());notice.textContent=accountStatus==='账号连接失败'?'账号连接失败，浏览器游戏币仍可使用。':'';void window.mahjongWaysSyncRanks();
    }catch(e){failStartup?.(e);notice.textContent=e.message;render();}
  }
  async function switchGame(){
    if(unloading)return false;
    // Fence late spins and account callbacks before discarding only this game's credit.
    unloading=true;closing=true;ready=false;render();
    try{
      await funding?.catch(()=>{});
      await finishPending();
      // Finish a committed transfer first; never erase an unresolved journal.
      record=null;save();active=false;spinning=false;
      frame.remove();owned=false;releaseSession?.();
      notice.textContent='已切换到另一页面，本页游戏余币已作废';
      render();return true;
    }catch(error){unloading=false;closing=false;ready=true;render();throw error;}
  }
  const startSession=async lock=>{if(!lock){notice.textContent=automaticMode?'已有自动用币游戏打开，请先退出那款游戏':'已有用币游戏打开或正在退币，请先退出后再进入';render();return;}owned=true;
    // Start native resources first. Wallet I/O runs only after iframe load and
    // the native controls are visible; funds remain zero until safely verified.
    startupGate=new Promise((resolve,reject)=>{releaseStartup=resolve;failStartup=reject;});startupGate.catch(()=>{});
    reloadGame();
    frame.onload=()=>{
      frame.onload=null;
      const afterPaint=window.requestAnimationFrame||((fn)=>setTimeout(fn,0));
      const connectWhenPlayable=()=>{
        if(unloading)return;
        if(runtime()?.gameReady){void init();return;}
        setTimeout(connectWhenPlayable,250);
      };
      afterPaint(()=>afterPaint(connectWhenPlayable));
    };
    await new Promise(resolve=>releaseSession=resolve);};
  if(window.requestPgSession)window.requestPgSession(startSession,switchGame);
  else navigator.locks.request('ggemu-automatic-coin-game',{ifAvailable:true},startSession);
})();
