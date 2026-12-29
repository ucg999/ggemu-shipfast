(() => {
  'use strict';
  const native=window.tenkaiNative;
  const balanceKey='game-adventure-coin-balance', coin=document.getElementById('paid-coin'),cashout=document.getElementById('cashout'),notice=document.getElementById('account-status');
  let accountStatus='正在登录';
  let db,record={version:1,round:null,snapshot:null,native:null},member=null,busy=false,ready=false,owned=false,saveBusy=false,initError=false;
  const browserCoins=()=>Math.max(0,Math.floor(Number(localStorage.getItem(balanceKey))||0));
  const setBrowser=value=>{localStorage.setItem(balanceKey,String(value));window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:value}));};
  const withBrowser=fn=>navigator.locks.request('ggemu-browser-coins',fn);
  const wallet=window.tenkaiWallet={canPlay:()=>ready&&owned&&native.read()?.phase>0&&!busy&&!record.round?.pending&&!initError&&!!record.round?.invested&&!record.round.closed&&!window.MahjongChallenge?.blocked(),deposit:()=>operate(deposit),cashout:()=>window.MahjongChallenge?.cashout()};

  wallet.state=()=>({ready,busy:busy||saveBusy,memberId:member?.id||null,browserCoins:browserCoins(),guest:accountStatus==='你还没有账号',browserRound:record.round?.source==='browser'&&!record.round.closed,invested:record.round?.closed?0:record.round?.invested||0});
  wallet.settle=async()=>{
    if(!ready||!owned||busy||saveBusy||initError)throw Error('请稍后重试退币');
    busy=true;render();
    try{if(record.round?.pending?.kind==='deposit')await deposit(true);await refund();if(record.round&&!record.round.closed)throw Error('退币尚未完成');}
    finally{busy=false;render();}
  };
  wallet.rankState=()=>{
    const round=record.round,value=native.read();
    return {memberId:round?.rankMemberId||null,active:ready&&owned&&!initError&&!round?.closed&&!round?.pending&&!!round?.invested,
      score:round?.closed?Math.max(0,round.net):Math.max(0,(value?.credit||0)-(round?.invested||0))};
  };
  function rememberCashout(round,receipt){
    const owner=round.rankMemberId;
    if(!owner||round.testStart||receipt.amount<=0)return;
    record.bestCashouts??={};
    if((record.bestCashouts[owner]?.amount||0)<receipt.amount)
      record.bestCashouts[owner]={expectedMember:owner,sessionId:receipt.id,amount:receipt.amount};
  }
  let uploading=null;
  async function uploadBest(){
    const best=record.bestCashouts?.[member?.id];
    if(!best||uploading)return uploading;
    const key='tenkaibb-ranked:'+best.expectedMember;
    uploading=(async()=>{
      if(localStorage.getItem(key)===best.sessionId)return;
      const response=await fetch('/api/tenkaibb-rankings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(best),signal:AbortSignal.timeout(8000)});
      if(response.ok)localStorage.setItem(key,best.sessionId);
    })().catch(()=>{}).finally(()=>{uploading=null;});
    return uploading;
  }
  wallet.syncRank=uploadBest;
  window.addEventListener('online',uploadBest);
  const format=value=>Number(value).toLocaleString('zh-CN');
  const show=(id,value)=>{const el=document.getElementById(id);if(el&&el.textContent!==value)el.textContent=value;};
  function render(){
    const value=native.read(),round=record.round;
    show('browser-coins',format(browserCoins()));show('member-coins',member?format(member.coinBalance):accountStatus);
    show('invested-coins',format(round?.invested||0));
    const net=value?.credit||0;
    const reserveLabel=document.getElementById('challenge-total');if(reserveLabel){reserveLabel.hidden=!(value?.reserve>0);if(!reserveLabel.hidden)reserveLabel.textContent='挑战总分 '+format(value.credit)+' 分';}
    show('earned-coins',(net>0?'+':'')+format(net));
    coin.disabled=!!window.MahjongSave?.paused||!ready||!owned||busy||saveBusy||!!window.tenkaiSessionClosing;if(cashout)cashout.disabled=!wallet.canPlay()||!window.MahjongChallenge?.canCashout();
    const ranks=document.getElementById('open-ranks');if(ranks)ranks.disabled=!ready||busy||saveBusy;
    document.querySelectorAll('nav [data-code]').forEach(button=>{button.disabled=!wallet.canPlay();});
  }
  function persist(){return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(record,'active');tx.oncomplete=resolve;tx.onerror=()=>{initError=true;reject(tx.error||Error('游戏进度保存失败，请刷新恢复'));};tx.onabort=()=>{initError=true;reject(tx.error||Error('游戏进度保存失败，请刷新恢复'));};});}
  function persistPause(value){return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(value,'active');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('暂停存档保存失败，请重试'));tx.onabort=()=>reject(tx.error||Error('暂停存档保存失败，请重试'));});}
  async function confirmSaveFee(){
    const fee=record.suspended?.fee;
    if(!fee||fee.phase==='paid')return;
    if(fee.phase!=='prepared'||!Number.isSafeInteger(fee.before)||fee.before<10)throw Error('保存费用记录不完整，请保留存档页面');
    await withBrowser(async()=>{
      const balance=browserCoins();
      if(balance!==fee.before&&balance!==fee.before-10)throw Error('保存费用待核对，请保留存档页面');
      if(balance===fee.before)setBrowser(balance-10);
      const candidate={...record,suspended:{...record.suspended,fee:{...fee,phase:'paid'}}};
      await persistPause(candidate);record=candidate;
    });
  }
  wallet.saveAndPause=async()=>{
    if(!wallet.canPlay()||saveBusy||record.round?.source!=='browser')throw Error('请等当前操作完成后再保存');
    if(browserCoins()<10)throw Error('保存需要10浏览币，当前余额不足');
    busy=true;render();let keepPaused=false;
    try{
      const saved=await window.MahjongSave.capture();
      await withBrowser(async()=>{
        const before=browserCoins(),previous=record;
        if(before<10)throw Error('保存需要10浏览币，当前余额不足');
        let candidate={...record,...saved,suspended:{...saved.suspended,fee:{id:crypto.randomUUID(),before,phase:'prepared'}}};
        await persistPause(candidate);record=candidate;
        try{
          setBrowser(before-10);
          candidate={...candidate,suspended:{...candidate.suspended,fee:{...candidate.suspended.fee,phase:'paid'}}};
          await persistPause(candidate);record=candidate;
        }catch(error){
          try{
            const balance=browserCoins();
            if(balance===before-10)setBrowser(before);
            else if(balance!==before)throw Error('保存费用待核对');
            await persistPause(previous);record=previous;
          }catch{
            record={...record,suspended:{...record.suspended,fee:{...record.suspended.fee,phase:'prepared'}}};
            keepPaused=true;window.MahjongSave.show();
            throw Error('保存已保留，费用确认未完成，请点击继续重试');
          }
          throw error;
        }
      });
      notice.textContent='已保存并暂停，花费10浏览币；继续本局不再扣币';
    }catch(error){if(!keepPaused)window.MahjongSave.release();throw error;}
    finally{busy=false;render();}
  };
  wallet.cardState=()=>record.cards;
  wallet.revivePending=()=>!!record.revivePending&&!record.round?.closed;
  wallet.commitCards=async(cards,price=0,extras={})=>{
    if(!ready||!owned||busy||initError||!record.round||record.round.closed||record.round.pending)throw Error('请等当前操作完成后再试');
    while(saveBusy)await new Promise(r=>setTimeout(r,40));
    if(![0,10].includes(price))throw Error('卡片费用无效');
    busy=true;render();
    try{await withBrowser(async()=>{const before=browserCoins(),previous=record;if(before<price)throw Error('购买需要10浏览币，当前余额不足');const candidate={...record,...extras,cards,cardFee:{before,price}};await persistPause(candidate);record=candidate;try{if(price)setBrowser(before-price);const paid={...candidate,cardFee:null};await persistPause(paid);record=paid;}catch(error){try{const balance=browserCoins();if(price&&balance===before-price)setBrowser(before);else if(balance!==before)throw Error('购卡费用待核对');await persistPause(previous);record=previous;}catch{initError=true;throw Error('购卡费用待核对，请保留此页面');}throw error;}});}finally{busy=false;render();}
  };
  wallet.useReviveCard=async(cards)=>{
    if(!record.revivePending){const value=native.read();await wallet.commitCards(cards,0,{revivePending:{before:value.inserted,needsCoin:value.credit<1}});}
    busy=true;render();
    try{native.prepareRevive();const pending=record.revivePending;if(pending.needsCoin&&native.read().inserted===pending.before){native.pulse('Digit5','5');await native.wait(()=>native.read()?.inserted!==pending.before&&native.read()?.credit>=1);}const candidate={...record,revivePending:null};await persistPause(candidate);record=candidate;notice.textContent='已使用复活卡，保留剩余得分和押分档位';}
    finally{busy=false;render();}
  };
  wallet.resumeSaved=async()=>{
    if(busy||saveBusy||!record.suspended||!window.MahjongSave.paused)throw Error('请稍后再试');
    busy=true;render();
    try{await confirmSaveFee();const candidate={...record,suspended:null};await persistPause(candidate);record=candidate;notice.textContent='已恢复本局，未再次扣币';}
    finally{busy=false;render();}
  };
  async function checkpoint(){record.snapshot=await native.snapshot();record.native=native.read();await persist();}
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
    member=next;void uploadBest();if(member&&record?.round?.offlineMember&&!record.round.closed&&record.round.memberId===member.id)member.coinBalance=window.UcgLocalMemberWallet.available(record.round);accountStatus=member?'':'你还没有账号';render();return member;
  }
  async function post(body){if(['rank','cashout-rank','wins-rank','time','payout'].includes(body.action))return{ok:true,disabled:true};throw Error('天开眼bb推倒胡93仅支持浏览币，请保留页面核对');}
  async function operate(fn){
    if(window.MahjongChallenge?.blocked())return;
    if(!owned||busy||saveBusy)return;
    if(initError){notice.textContent='本局恢复未完成，请刷新重试；原记录已保留';return;}
    if(!ready||window.__arcadeGame.paused||document.hidden){notice.textContent='请等待游戏就绪并保持页面可见';return;}
    busy=true;render();
    try{await fn();}catch(error){notice.textContent=error.message||'操作未完成，请重试';}finally{busy=false;render();}
  }
  async function deposit(finishing=false){
    if(!finishing&&(!record.round||record.round.closed)&&window.UcgCoinTrial&&!window.UcgCoinTrial.check('tenkai'))return;
    if(record.round?.source==='member'&&!record.round.closed)throw Error('请先退币结清旧会员币牌局，再使用浏览币');
    if(window.tenkaiSessionClosing&&!finishing)return;
    if(record.round?.pending?.kind==='refund')throw Error('请先点击退币完成上次结算');
    if(!record.round||record.round.closed){
      const value=native.read();if(value.credit||value.bet)throw Error('游戏余分与结算记录不一致，请保留页面核对');
      let source='browser';if(source==='browser'&&browserCoins()<10)throw Error('浏览币不足，请到账号中将会员币转出为浏览币');
      record.round={source,fun:true,offlineMember:false,baseMemberBalance:member?.coinBalance||0,memberId:source==='member'?member.id:null,rankMemberId:member?.id||null,invested:0,receipts:[],closed:false,pending:null};
    }
    const round=record.round;
    if(round.source==='member')await account(true);
    if(!round.pending){
      if(round.receipts.length>=250)throw Error('请先退币结算本局再继续投币');
      if(round.source==='browser'&&browserCoins()<10)throw Error('浏览币不足10个，请到账号中转出会员币');
      await checkpoint();
      round.pending={kind:'deposit',id:crypto.randomUUID(),phase:'prepared',before:native.read().inserted};await persist();
    }
    const pending=round.pending;
    if(pending.phase==='prepared'){
      if(round.source==='browser'){
        await withBrowser(async()=>{
          if(pending.balanceBefore===undefined){pending.balanceBefore=browserCoins();if(pending.balanceBefore<10)throw Error('浏览器游戏币不足');await persist();}
          const balance=browserCoins();
          if(balance!==pending.balanceBefore&&balance!==pending.balanceBefore-10)throw Error('浏览器余额已变化，请保留页面核对');
          if(balance===pending.balanceBefore)setBrowser(balance-10);
          pending.phase='paid';await persist();
        });
      }else{
        try{const data=await post({action:'deposit',requestId:pending.id,expectedMember:round.memberId});member.coinBalance=data.balance;pending.phase='paid';await persist();}
        catch(error){if(error.message==='游戏币不足'){round.pending=null;if(!round.invested)round.closed=true;await persist();}throw error;}
      }
    }
    const delta=()=>((native.read().inserted-pending.before+65536)%65536);
    if(delta()===0){
      pending.phase='delivering';await persist();native.pulse('Digit5','5');
      try{await native.wait(()=>delta()>0);}catch(error){if(delta()===0){pending.phase='paid';await persist();}throw error;}
    }
    if(delta()!==1)throw Error('原版投币计数不匹配，请保留页面核对');
    const localTest = location.origin === 'http://localhost:3000' &&
      new URLSearchParams(location.search).get('testStart') === '100';
    if(localTest && !round.invested && round.source === 'browser'){
      await native.wait(()=>native.read()?.credit>0);
      round.testStart=true;
      // Native credit uses four decimal digits, most significant digit first.
      HEAPU8.set([0,1,0,0], Module.ramPtr + 0x938);
    }
    round.invested+=10;if(round.source==='member')round.receipts.push(pending.id);
    round.pending=null;await checkpoint();notice.textContent='已投入 10 个'+(round.source==='browser'?'浏览器':'会员')+'游戏币';
  }
  wallet.forfeit=()=>challengeTransfer(0);
  wallet.challengeCashout=()=>challengeTransfer(native.read()?.credit);
  wallet.useRefundCard=()=>challengeTransfer(null,true);
  async function challengeTransfer(amount,usingCard=false){
    if(!ready||!owned||busy||initError)throw Error('结算忙碌，请稍后重试');
    if(usingCard&&saveBusy)throw Error('请等待存档完成');
    while(saveBusy)await new Promise(resolve=>setTimeout(resolve,40));
    busy=true;render();
    try{
      const round=record.round;
      if(!round||round.closed){if(usingCard)throw Error('当前没有进行中的挑战');return;}
      if(usingCard){
        if(record.cards?.refunds!==1)throw Error('没有可用的退币卡');
        if(round.pending&&!round.pending.cardRefund)throw Error('请先完成当前结算');
        if(!round.pending){
          const value=native.read();
          if(!value||!window.tenkaiRoundExit?.canClear()||value.bet||value.credit<=0||window.MahjongSave?.paused||window.MahjongSave?.restoring)throw Error('请在一局结束、下一局押注前使用退币卡');
          amount=value.credit;
        }else amount=round.pending.amount;
      }
      if(round.pending?.kind==='deposit')throw Error('请先完成投币');
      if(!round.pending){
        if(!Number.isSafeInteger(amount)||amount<0||(!usingCard&&amount>0&&amount<500))throw Error('达到500分才可退币');
        if(round.source==='member')await account(true);
        if((round.source==='browser'?browserCoins():member.coinBalance)+amount>(member?.isVip ? 9999999 : 999999))throw Error('游戏币余额空间不足');
        round.pending={kind:'refund',id:crypto.randomUUID(),phase:'clearing',amount,cardRefund:usingCard};await persist();
      }
      const pending=round.pending;
      if(pending.phase==='clearing'){
        native.clearChallengeScore();pending.phase='crediting';await persist();
      }
      if(round.source==='browser'&&pending.phase!=='credited'){
        await withBrowser(async()=>{
          if(pending.balanceBefore===undefined){pending.balanceBefore=browserCoins();await persist();}
          const current=browserCoins(),before=pending.balanceBefore;
          if(current!==before&&current!==before+pending.amount)throw Error('余额已变化，请保留页面核对');
          if(current===before)setBrowser(before+pending.amount);
          pending.phase='credited';await persist();
        });
      }else if(round.source==='member'){
        const data=await post({action:'cashout',challenge:true,requestId:pending.id,expectedMember:round.memberId,tickets:round.receipts,count:pending.amount});member.coinBalance=data.balance;
      }
      rememberCashout(round,pending);
      round.closed=true;round.net=pending.amount-round.invested;round.pending=null;record.revivePending=null;record.cards=null;await persist();
      void uploadBest();
      notice.textContent=amount===0?'挑战积分已清零，继续挑战请重新投10币':'已退回 '+amount+' 游戏币';
    }finally{busy=false;render();}
  }
  async function refund(){throw Error('请使用挑战退币按钮');}
  // Retire the previous page without loading its game state. Only funds that
  // never entered the core, or an already started credit transfer, can return.
  async function retireBrowser(){
    for(const old of [...record.retired]){
      if(old.source!=='browser')continue;
      if(old.fun&&old.pending?.kind==='refund'&&old.pending.phase==='clearing'){old.pending.phase='crediting';await persist();}
      if(old.fun&&!(old.pending?.kind==='refund'&&['crediting','credited'].includes(old.pending.phase))){record.retired=record.retired.filter(row=>row!==old);await persist();continue;}
      const pending=old.pending;
      if(pending?.kind==='refund'&&['crediting','credited'].includes(pending.phase)){
        if(pending.phase!=='credited')await withBrowser(async()=>{
          if(pending.balanceBefore===undefined){pending.balanceBefore=browserCoins();await persist();}
          const before=pending.balanceBefore,value=browserCoins();
          if(value!==before&&value!==before+pending.amount)throw Error('上次浏览器退币待核对');
          if(value===before)setBrowser(value+pending.amount);
          pending.phase='credited';await persist();
        });
        rememberCashout(old,pending);
      }else if(pending?.kind==='deposit'&&['prepared','paid'].includes(pending.phase)&&pending.balanceBefore!==undefined){
        await withBrowser(async()=>{
          const value=browserCoins(),before=pending.balanceBefore;
          if(value!==before&&value!==before-1)throw Error('上次未投游戏币待核对');
          if(value===before-1)setBrowser(before);
        });
      }
      record.retired=record.retired.filter(row=>row!==old);await persist();
    }
  }
  async function retireMember(next){
    for(const old of [...(record.retired||[])]){
      if(old.source!=='member'||old.memberId!==next.id)continue;
      if(old.fun){record.retired=record.retired.filter(row=>row!==old);await persist();continue;}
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
        try{await post({action:'deposit',requestId:pending.id,expectedMember:next.id});}
        catch(error){if(error.message!=='游戏币不足')throw error;debited=false;}
        if(debited&&!retirement.tickets.includes(pending.id)){
          retirement.tickets.push(pending.id);
          if(['prepared','paid'].includes(pending.phase))retirement.amount++;
          await persist();
        }
      }
      if(retirement.tickets.length){
        const data=await post({action:'cashout',challenge:!!old.fun,requestId:retirement.id,expectedMember:next.id,tickets:retirement.tickets,count:retirement.amount});
        next.coinBalance=data.balance;
      }
      record.retired=record.retired.filter(row=>row!==old);await persist();
    }
  }
  async function initialize(){
    db=await new Promise((resolve,reject)=>{const request=indexedDB.open('tenkaibb-wallet-v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('state');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    const saved=await new Promise((resolve,reject)=>{const request=db.transaction('state').objectStore('state').get('active');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    if(saved?.suspended){
      record=saved;
      await native.ready();
      window.tenkaiModes.restore(saved.suspended.session?.modes);
      await window.MahjongSave.restore(saved);
      void account().catch(()=>{accountStatus='账号连接失败';render();});
      ready=true;notice.textContent='暂停牌局已恢复，点击继续游戏';render();return;
    }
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
  coin.onclick=()=>void wallet.deposit();render();
  if(!navigator.locks){notice.textContent='当前浏览器不支持可靠结算，请更新浏览器后重试';return;}
  void navigator.locks.request('tenkaibb-active-game',{ifAvailable:true},async lock=>{
    if(!lock){notice.textContent='另一个页面正在运行天开眼bb推倒胡93，请先关闭它';return;}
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


