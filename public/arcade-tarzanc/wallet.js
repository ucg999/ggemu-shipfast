(()=>{
 'use strict';
 const POINTS_PER_COIN=50;
 const remainderKey='tarzanc-browser-point-remainder';
 function savedPoints(){
  const points=Number(localStorage.getItem(remainderKey)||0);
  if(!Number.isInteger(points)||points<0||points>=POINTS_PER_COIN)throw Error('余分记录需核对');
  return points;
 }
 function startWallet(){
 const endpoint='/api/raiden?game=tarzanc',coin=document.querySelector('#paid-coin'),out=document.querySelector('#cashout'),notice=document.querySelector('#account-status'),runtime=crypto.randomUUID();
 let busy=false,owner=null,member=null,accountPromise=null,preparing=null,syncing=null,stockLoaded=false,autoPrepare=false,fundsEmpty=false,nextRetry=0;
 let accountStatus='正在登录';
 let accountChecked=false,invested=0,walletBalance=null,browserRound=localStorage.getItem("tarzanc-round-source")==="browser";
 const selectedCount=()=>[1,10,100,1000].includes(Number(localStorage.getItem('tarzanc-coin-count-v2')))?Number(localStorage.getItem('tarzanc-coin-count-v2')):1;
 const browserKey='game-adventure-coin-balance',browserReturn='tarzanc-browser-return';
 const abandonedBrowser=browserRound;
 if(abandonedBrowser&&!localStorage.getItem(browserReturn)){browserRound=false;localStorage.removeItem('tarzanc-round-source');localStorage.removeItem('tarzanc-browser-deposit');}
 const reconciledMembers=new Set();
 const browserCoins=()=>Math.max(0,Math.floor(Number(localStorage.getItem(browserKey))||0));
 const writeBrowser=n=>{localStorage.setItem(browserKey,String(n));window.dispatchEvent?.(new CustomEvent('game-adventure-coin-balance-change',{detail:n}));};
 async function clearReturned(row,storageKey){
  if(row.phase!=='clearing')return;
  if(tarzanGame.credit>0)await window.tarzanClearReturnedCredits();
  const until=performance.now()+120000;while(tarzanGame.credit>0&&performance.now()<until)await sleep(100);
  if(tarzanGame.credit>0)throw Error('游戏币已返还，游戏仍在清退余分，请勿继续押注，点退币继续');
  localStorage.removeItem(storageKey);
 }
 async function browserCashout(){
  if(read('tarzanc-browser-deposit',null))throw Error('请先完成上次入分再退币');
  if(tarzanGame.win>0){pulse('Digit1','1');const until=performance.now()+5000;while(tarzanGame.win>0&&performance.now()<until)await sleep(100);}
  if(!read(browserReturn,null)&&!tarzanGame.credit&&!tarzanGame.bet&&!tarzanGame.win){browserRound=false;localStorage.removeItem('tarzanc-round-source');invested=0;showBalances();notice.textContent='本局已结清';return;}
  let row=read(browserReturn,null);
  if(!row){if(tarzanGame.bet>0||tarzanGame.win>0)throw Error('请先收分、完成本局再退币');const amount=Math.floor(tarzanGame.credit/POINTS_PER_COIN);if(browserCoins()+amount>999999)throw Error('浏览器游戏币空间不足，请先使用游戏币');row={amount,remainder:tarzanGame.credit%POINTS_PER_COIN,before:browserCoins(),phase:'prepared',rankMember:localStorage.getItem('tarzanc-net-owner'),rankId:crypto.randomUUID(),rankPrincipal:invested};save(browserReturn,row);}
  if(row.phase==='prepared'){if(browserCoins()!==row.before&&browserCoins()!==row.before+row.amount)throw Error('浏览器余额已变化，请保留页面核对');if(browserCoins()===row.before)writeBrowser(row.before+row.amount);row.phase='clearing';save(browserReturn,row);}
  if(row.remainder!==undefined)localStorage.setItem(remainderKey,String(row.remainder));
  window.CoinNetRank?.record(row.rankMember,row.rankId,row.rankPrincipal??0,row.amount,row.rankPrincipal!==undefined);
  notice.textContent='已退回 '+row.amount+' 浏览币'+(row.remainder?'，剩余 '+row.remainder+' 分下次投币自动带入':'');showBalances();await clearReturned(row,browserReturn);browserRound=false;localStorage.removeItem('tarzanc-round-source');invested=0;showBalances();
 }

 function showBalances(){
  const set=(id,value)=>{const node=document.querySelector(id);if(node)node.textContent=value==null?'—':Number(value).toLocaleString('zh-CN');};
  set('#browser-coins',browserCoins());
  const earned=document.querySelector('#earned-coins');
  if(earned){const remaining=(window.tarzanGame?.credit||0)+(window.tarzanGame?.win||0),net=Math.floor(remaining/POINTS_PER_COIN)-invested;earned.textContent=!invested&&remaining>0?'—':(net>0?'+':'')+net.toLocaleString('zh-CN');earned.style.color=net>0?'#86efac':net<0?'#fca5a5':'#facc15';}
  const accountLabel=document.querySelector('#member-coins');if(accountLabel)accountLabel.textContent=member?(Number.isFinite(walletBalance)?walletBalance.toLocaleString('zh-CN'):'—'):accountStatus;set('#reserved-coins',member?read(key('stock'),[]).reduce((n,row)=>n+row.amount,0):null);set('#invested-coins',invested);
 }
 const browserLock=work=>navigator.locks?navigator.locks.request('ggemu-browser-coins',work):work();
 let tail=Promise.resolve();
 const lock=work=>{if(navigator.locks)return navigator.locks.request('tarzanc-member-wallet',work);const result=tail.then(work);tail=result.catch(()=>{});return result;};
 const save=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
 const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||'null')||fallback;}catch{return fallback;}};
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const key=(name,id=member?.id)=>'tarzanc-'+name+':'+id;
 const playable=()=>window.tarzanGame?.booted&&!tarzanGame.paused&&!document.hidden&&!document.querySelector('dialog[open]');
 async function account(){
  if(accountPromise)return accountPromise;
  accountPromise=(async()=>{const r=await window.BrowserOnlyCoins.response();if(!r.ok)throw Error('会员账号暂时无法连接');const value=(await r.json()).member;if(!value){if(owner)throw Error('请恢复本局原会员账号再操作');member=null;walletBalance=null;accountStatus='你还没有账号';showBalances();throw Error('请先登录网站会员');}accountStatus='';if(owner&&owner!==value.id)throw Error('请恢复本局原会员账号再操作');if(member?.id!==value.id)stockLoaded=false;const returnedBalance=await retirePreviousVisit(value.id);if(Number.isFinite(returnedBalance))value.coinBalance=returnedBalance;member=value;walletBalance=value.coinBalance;showBalances();return value;})().catch(error=>{if(accountStatus!=='你还没有账号')accountStatus='账号连接失败';showBalances();throw error;}).finally(()=>accountPromise=null);
  return accountPromise;
 }
 async function retirePreviousVisit(id){
  if(reconciledMembers.has(id))return;
  const hasLegacy=['pending-return','abandoned-return','pending-deposit','open-receipts','stock','activation','preparing','used-stock'].some(name=>{const value=read(key(name,id),null);return Array.isArray(value)?value.length>0:!!value;})||!!localStorage.getItem('ucg-local-ticket-ledger-v1:tarzanc:'+id);
  if(!hasLegacy){reconciledMembers.add(id);return;}
  let settledBalance;
  // Recovery finishes an already requested refund; it never revives game credit.
  const pending=read(key('pending-return',id),null);
  if(pending){
   const result=pending.refunded||await post({action:'cashout',requestId:pending.requestId,expectedMember:id,tickets:pending.receipts,count:pending.amount});
   pending.refunded=result;pending.phase='clearing';save(key('pending-return',id),pending);
  }
  let old=read(key('abandoned-return',id),null);
  if(!old){
   const local=await window.UcgLocalMemberWallet?.tickets('tarzanc',{action:'stock',expectedMember:id},member);const response=local?{ok:true}:await fetch(endpoint+'&stock=1',{cache:'no-store'}),data=local||await response.json();if(!local)window.UcgLocalMemberWallet?.observeTickets('tarzanc',{action:'stock',expectedMember:id},data,member);
   if(!response.ok||data.memberId!==id)throw Error('预备游戏币暂时无法核对');
   const consumed=new Set(read(key('used-stock',id),[]));
   const delivery=read(key('pending-deposit',id),null);
   if(delivery?.phase==='delivering')consumed.add(delivery.requestId);
   const already=new Set(pending?.receipts||[]);
   const stock=data.tickets.filter(row=>!already.has(row.ticket));
   const receipts=[...new Set([...read(key('open-receipts',id),[]),...stock.map(row=>row.ticket),...(delivery?.phase==='delivering'?[delivery.requestId]:[])])].filter(ticket=>!already.has(ticket));
   old={requestId:crypto.randomUUID(),receipts,amount:stock.filter(row=>!consumed.has(row.ticket)).reduce((sum,row)=>sum+row.amount,0)};
   if(receipts.length)save(key('abandoned-return',id),old);
  }
  if(old.receipts.length){const result=await post({action:'cashout',requestId:old.requestId,expectedMember:id,tickets:old.receipts,count:old.amount});settledBalance=result.balance;}
  for(const name of ['abandoned-return','pending-return','pending-deposit','open-receipts','stock','activation','preparing','used-stock'])localStorage.removeItem(key(name,id));
  reconciledMembers.add(id);return settledBalance;
 }
 async function post(body){const local=await window.UcgLocalMemberWallet?.tickets('tarzanc',body,member);if(local)return local;
    if (['rank', 'cashout-rank', 'wins-rank', 'time', 'payout'].includes(body.action)) return { ok: true, disabled: true };const r=await fetch(endpoint,{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok){const error=Error(data.error||'操作未完成，请重试');error.status=r.status;error.invalidTickets=data.invalidTickets;throw error;}window.UcgLocalMemberWallet?.observeTickets('tarzanc',body,data,member);return data;}
 function mergeStock(id,tickets){
  const used=read(key('used-stock',id),[]),receipts=read(key('open-receipts',id),[]),pending=read(key('pending-deposit',id),null);
  const unique=new Map(read(key('stock',id),[]).concat(tickets).map(row=>[row.ticket,row]));
  save(key('stock',id),[...unique.values()].filter(row=>!used.includes(row.ticket)&&!receipts.includes(row.ticket)&&pending?.requestId!==row.ticket).sort((a,b)=>b.amount-a.amount));
 }
 async function loadStock(id){
  const local=await window.UcgLocalMemberWallet?.tickets('tarzanc',{action:'stock',expectedMember:id},member);const r=local?{ok:true}:await fetch(endpoint+'&stock=1',{cache:'no-store'}),data=local||await r.json();if(!local)window.UcgLocalMemberWallet?.observeTickets('tarzanc',{action:'stock',expectedMember:id},data,member);if(!r.ok)throw Error(data.error||'投币额度暂时无法连接');if(data.memberId!==id)throw Error('账号已切换，请恢复原账号后重试');
  await lock(()=>{save(key('stock',id),[]);mergeStock(id,data.tickets);});stockLoaded=true;fundsEmpty=data.balance<1;walletBalance=data.balance;showBalances();
 }
 async function prepare(){}
 async function synchronize(){
  if(!autoPrepare)return;
  if(syncing)return syncing;
  const id=member?.id;if(!id)return;
  syncing=(async()=>{for(const ticket of read(key('activation',id),[])){
   await post({action:'activate',ticket,expectedMember:id});
   await lock(()=>save(key('activation',id),read(key('activation',id),[]).filter(value=>value!==ticket)));
  }})().finally(()=>syncing=null);return syncing;
 }
 async function run(work){if(busy||!playable())return;busy=true;window.tarzanWalletBusy=true;coin.disabled=out.disabled=true;try{await work();}catch(error){notice.textContent=error.message||'操作未完成，请重试';}finally{busy=false;window.tarzanWalletBusy=!!read(browserReturn,null)||!!(member&&read(key('pending-return'),null));coin.disabled=out.disabled=false;}}
 async function deposit(){if(window.tarzanSessionClosing)return;await run(async()=>{
  if(read(browserReturn,null))throw Error('请先点退币完成上次返还');
  if(browserRound||(!invested&&!tarzanGame.credit&&!tarzanGame.win)){
   if(member&&read(key('pending-return'),null))throw Error('请先点退币完成上次会员返还');
   if(browserCoins()<1&&!read('tarzanc-browser-deposit',null))throw Error('浏览币不足，请到账号中转出会员币');
   await browserLock(()=>lock(async()=>{let pending=read('tarzanc-browser-deposit',null);if(pending&&pending.runtime===runtime)throw Error('入分待核对，请勿重复投币');const amount=pending?.amount||Math.min(selectedCount(),browserCoins()),before=browserCoins();const carry=pending?.carry??savedPoints();
   const points=pending?.points??amount*POINTS_PER_COIN+carry;
   if(tarzanGame.credit+points>999999)throw Error('游戏余分已达上限，请先退币');if(!pending){pending={before,amount,points,carry,runtime,rankId:crypto.randomUUID(),rankMember:member?.id||null};save('tarzanc-browser-deposit',pending);writeBrowser(before-amount);}else{if(before===pending.before)writeBrowser(before-amount);else if(before!==pending.before-amount)throw Error('上次投币余额已变化，请保留页面核对');}if(!tarzanGame.credit&&!tarzanGame.bet&&!tarzanGame.win)invested=0;if(pending.rankMember)localStorage.setItem('tarzanc-net-owner',pending.rankMember);else localStorage.removeItem('tarzanc-net-owner');browserRound=true;localStorage.setItem('tarzanc-round-source','browser');await window.tarzanDeliverCoins(points);if(carry)localStorage.removeItem(remainderKey);invested+=amount;localStorage.removeItem('tarzanc-browser-deposit');showBalances();notice.textContent='已投入 '+amount+' 浏览币，入分 '+points+(carry?'（含上次余分 '+carry+'）':'');}));return;
  }
  throw Error('浏览币不足或旧会员币牌局未结清，请先退币');
 });}
 async function cashout(){await run(async()=>{
  if(browserRound||read(browserReturn,null)){await browserLock(()=>lock(browserCashout));return;}
  autoPrepare=false;notice.textContent='正在结算退币…';const current=member||await account(),id=current.id;owner=id;
  if(preparing)await preparing.catch(()=>{});
  if(read(key('preparing',id),null)){autoPrepare=true;try{await prepare(true);}finally{autoPrepare=false;}}
  if(!stockLoaded)await loadStock(id);
  await lock(async()=>{
   if(read(key('pending-deposit',id),null))throw Error('请先点投币完成上次入分');
   let row=read(key('pending-return',id),null);
   if(!row){
    const stock=read(key('stock',id),[]),receipts=[...new Set(read(key('open-receipts',id),[]).concat(stock.map(item=>item.ticket)))];
    if(!receipts.length){if(tarzanGame.credit||tarzanGame.bet||tarzanGame.win)throw Error('本局投币记录未确认，请保留页面');return;}
    if(tarzanGame.win>0){pulse('Digit1','1');const until=performance.now()+5000;while(tarzanGame.win>0&&performance.now()<until)await sleep(100);if(tarzanGame.win>0)throw Error('请先完成本局得分后再退币');}
    if(tarzanGame.bet>0)throw Error('请先完成本局后再退币');
    const amount=Math.floor(tarzanGame.credit/POINTS_PER_COIN)+stock.reduce((total,item)=>total+item.amount,0);if(!Number.isSafeInteger(amount)||amount<0)throw Error('当前余分无效');
    row={requestId:crypto.randomUUID(),phase:'returning',runtime,amount,receipts,member:id};save(key('pending-return',id),row);
   }
   if(row.phase==='clearing'&&!row.refunded)row.phase='returning';
   let result=row.refunded;
   if(!result){try{result=await post({action:'cashout',requestId:row.requestId,expectedMember:id,tickets:row.receipts,count:row.amount});}catch(error){
    if(!error.invalidTickets?.length)throw error;
    const valid=row.receipts.filter(ticket=>!error.invalidTickets.includes(ticket));if(!valid.length)throw error;
    save(key('return-recovery',id),row);
    const stock=read(key('stock',id),[]).filter(ticket=>valid.includes(ticket.ticket));
    row={...row,cleanupReceipts:row.receipts,requestId:crypto.randomUUID(),receipts:valid,amount:tarzanGame.credit>0?Math.floor(tarzanGame.credit/POINTS_PER_COIN)+stock.reduce((n,ticket)=>n+ticket.amount,0):row.amount};save(key('pending-return',id),row);
    result=await post({action:'cashout',requestId:row.requestId,expectedMember:id,tickets:row.receipts,count:row.amount});
   }row.refunded=result;row.phase='clearing';save(key('pending-return',id),row);}
   walletBalance=result.balance;notice.textContent='已退回 '+result.amount+' 个会员游戏币';showBalances();
   await clearReturned(row,key('pending-return',id));
   const closed=row.cleanupReceipts||row.receipts;
   save(key('activation',id),read(key('activation',id),[]).filter(ticket=>!closed.includes(ticket)));
   save(key('open-receipts',id),read(key('open-receipts',id),[]).filter(ticket=>!closed.includes(ticket)));
   save(key('stock',id),read(key('stock',id),[]).filter(ticket=>!closed.includes(ticket.ticket)));localStorage.removeItem(key('pending-return',id));
   invested=0;walletBalance=result.balance;showBalances();
   notice.textContent='已退回 '+result.amount+' 个会员游戏币（含未用预备额度），余额 '+result.balance;
  });
 });}
 window.tarzanWallet={
  prepareCount:()=>{fundsEmpty=false;nextRetry=0;return prepare(true);},
  rankOwner:()=>browserRound?null:owner,
  state:()=>({busy,browserRound,memberId:member?.id||null,guest:accountStatus==='你还没有账号',invested}),
  async settle(){
   if(busy||!playable())throw Error('请等待游戏就绪再结算');
   autoPrepare=false;
   if(!member&&!browserRound&&!tarzanGame.credit&&!tarzanGame.win&&!tarzanGame.bet&&!read(browserReturn,null))return;
   await cashout();
   const pending=read(browserReturn,null)||(member&&read(key('pending-return'),null));
   const receipts=member?read(key('open-receipts'),[]):[];
   const stock=member?read(key('stock'),[]):[];
   if(pending||browserRound||receipts.length||stock.length||tarzanGame.credit||tarzanGame.win||tarzanGame.bet)throw Error(notice.textContent||'退币尚未完成');
   owner=null;invested=0;
  }
 };
 void account().catch(()=>{});
 coin.onclick=deposit;out.onclick=cashout;
 window.addEventListener('keydown',event=>{if(!event.isTrusted)return;if(event.code==='Digit5'||event.code==='Digit4'){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)void(event.code==='Digit5'?deposit():cashout());}else if(busy||read(browserReturn,null)||member&&read(key('pending-return'),null)){event.preventDefault();event.stopImmediatePropagation();}},true);
 window.addEventListener('beforeunload',event=>{if(busy||window.tarzanGame?.credit>0||window.tarzanGame?.win>0){event.preventDefault();event.returnValue='';}});
 window.addEventListener('focus',()=>{nextRetry=0;fundsEmpty=false;void account().then(()=>prepare()).catch(()=>{});});
 setInterval(()=>{showBalances();if(!busy&&playable()){if(browserCoins()>=1&&!member&&!accountChecked){accountChecked=true;void account().catch(()=>{});}void prepare().catch(()=>{nextRetry=Date.now()+3600000;});}},500);

 }
 if(navigator.locks){
  window.tarzanSessionClosing=true;
  void navigator.locks.request('tarzanc-active-page',{ifAvailable:true},async acquired=>{
   if(!acquired){document.querySelector('#account-status').textContent='泰山已在另一个页面运行，请先退出那个页面';return;}
   window.tarzanSessionClosing=false;startWallet();
   await new Promise(resolve=>window.addEventListener('pagehide',resolve,{once:true}));
  });
 }else startWallet();
})();
