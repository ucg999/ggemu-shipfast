(function(){
 'use strict';
 const key='game-adventure-coin-balance',journal='ucg-kof97-challenge-v3',feedback=document.getElementById('wallet-status'),funding=document.getElementById('funding'),retry=document.getElementById('retry-settlement');
 const stakes=[1,10,50,100],stakeButtons=Array.from(document.querySelectorAll('[data-stake]'));
 let stake=1,busy=false,pending=null,ready=false;
 const poolStatus=document.getElementById('weekly-pool');
 let pool=null,poolRequest=0;
 function displayPool(value){
  if(!value||!Number.isSafeInteger(value.remaining)||value.remaining<0||value.remaining>value.limit)throw Error('周奖池暂不可用');
  pool=value;
  document.getElementById('pool-left').textContent=value.remaining?value.remaining.toLocaleString('zh-CN'):'已发完';
  document.getElementById('pool-total').textContent='/ '+value.limit.toLocaleString('zh-CN')+' 币';
  poolStatus.style.setProperty('--pool-fill',100*value.remaining/value.limit+'%');
  poolStatus.dataset.empty=String(!value.remaining);
 }
 async function refreshPool(){
  const request=++poolRequest;
  try{
   const response=await fetch('/api/kof97-challenge?pool=1&refresh=1',{cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw Error();
   const value=await response.json();if(request===poolRequest)displayPool(value);
  }catch{if(request===poolRequest){document.getElementById('pool-left').textContent='—';poolStatus.style.removeProperty('--pool-fill');}}
 }
 async function poolAction(action,fields){
  const response=await fetch('/api/kof97-challenge',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(15000)});
  const result=await response.json();
  if(!response.ok){void refreshPool();throw Error(result.error||'周奖池暂不可用');}
  ++poolRequest;displayPool(result.pool);
  return result;
 }
 async function claim(action,progress,max){
  // An interrupted pre-update round has no server ticket. Finish it under the previous rules.
  if(!pending.weeklyPool)return max;
  const {amount}=await poolAction(action,{ticket:pending.ticket,clears:progress.clears,frames:progress.frames});
  if(!Number.isSafeInteger(amount)||amount<0||amount>max)throw Error('奖池返奖记录无效');
  return amount;
 }
 window.addEventListener('focus',()=>{if(ready&&!busy&&!pending)void refreshPool();});
 window.setInterval(()=>{if(!document.hidden&&ready&&!busy&&!pending&&!document.getElementById('status').hidden)void refreshPool();},60000);
 const read=()=>Math.max(0,Math.floor(Number(localStorage.getItem(key))||0));
 const multiplier=clears=>[0,1,2,3,5,8,10][clears]||0;
 const recoveryOutcome=()=>pending?.phase==='debit'?'cancel':pending?.progressRequest||!pending?.risk?'cashout':'loss';
 const clone=value=>value?JSON.parse(JSON.stringify(value)):null;
 const orochiReady=()=>!!pending?.orochi&&!pending.outcome&&['orochi-ready','orochi-start'].includes(pending.phase);
 function prepareOrochi(record,amount){return {...record,orochi:true,phase:'orochi-ready',baseAward:amount,clears:0,frames:0,outcome:null,risk:false,progressRequest:null,award:undefined,creditBefore:undefined};}
 function save(next){const text=next?JSON.stringify(next):null;if(text)localStorage.setItem(journal,text);else localStorage.removeItem(journal);if(localStorage.getItem(journal)!==text)throw Error('用币记录保存失败，请保留页面重试');pending=clone(next);}
 function write(value){localStorage.setItem(key,String(value));if(read()!==value)throw Error('浏览币保存失败');window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:value}));}
 async function lock(fn){if(!navigator.locks)throw Error('当前浏览器不支持安全用币，请更换浏览器');return navigator.locks.request('ggemu-browser-coins',fn);}
 function randomOrder(){const order=[0,1,2,3,4];for(let i=4;i>0;i--){const max=2**32-(2**32%(i+1));let value;do{value=crypto.getRandomValues(new Uint32Array(1))[0];}while(value>=max);const j=value%(i+1);[order[i],order[j]]=[order[j],order[i]];}return [...order,5];}
 async function api(action,extra={}){
  const response=await fetch('/api/kof97-challenge',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...pending,...extra,action}),signal:AbortSignal.timeout(15000)});
  const result=await response.json();if(!response.ok){const error=Error(result.error||'结算失败');error.status=response.status;throw error;}
  if(UcgMemberAccess.member?.id===pending.expectedMember&&Number.isSafeInteger(result.balance))UcgMemberAccess.member.coinBalance=result.balance;
  return result;
 }
 const accountRow=funding.closest('.funding-options');
 function syncAccount(){accountRow.hidden=!!UcgMemberAccess.member?.id;accountRow.style.display=accountRow.hidden?'none':'';funding.value='browser';}
 window.addEventListener('ucg-member-access-changed',()=>{syncAccount();if(ready&&!busy&&!pending)show();});
 window.addEventListener('ucg-member-logout',()=>{syncAccount();if(ready&&!busy&&!pending)show();});
 function show(message){
  feedback.textContent=message||('浏览币 '+read()+' · '+(UcgMemberAccess.member?'仅使用浏览币':'游客剩余 '+UcgCoinTrial.remaining('kof97boss')+' 局'));
  stakeButtons.forEach(button=>{button.disabled=busy||!!pending;button.setAttribute('aria-pressed',String(Number(button.dataset.stake)===stake));});funding.disabled=busy||!!pending;
 }
 stakeButtons.forEach(button=>button.addEventListener('click',()=>{if(!pending&&!busy){stake=Number(button.dataset.stake);show();}}));
 document.getElementById('wallet-login').onclick=()=>UcgMemberAccess.login().then(()=>{syncAccount();show();}).catch(error=>show(error.message));
 async function recoverBrowser(){
  if(pending.phase==='debit'){
   const value=read(),after=pending.before-pending.stake;
   if(value===pending.before)write(after);else if(value!==after)throw Error('浏览币记录需核对，请保留浏览器数据');
   save({...pending,phase:'playing'});
  }
  if(pending.phase==='credit'){
   const value=read(),after=pending.creditBefore+pending.award;
   if(value===pending.creditBefore)write(after);else if(value!==after)throw Error('奖励记录需核对，请保留浏览器数据');
   window.CoinNetRank?.record(pending.expectedMember,pending.ticket,pending.stake,pending.award);
   const result={amount:pending.award,clears:pending.clears,multiplier:pending.award/pending.stake};
   if(pending.outcome==='win'&&pending.clears===6){save(prepareOrochi(pending,pending.award));result.orochiReady=true;}else save(null);return result;
  }
 }
 async function flushProgress(){
  if(!pending.progressRequest)return;
  const progress=pending.progressRequest;
  if(pending.funding==='member')await api('progress',progress);
  save({...pending,...progress,risk:false,progressRequest:null});
 }
 async function finish(outcome){
  if(pending?.orochi)return finishOrochi(outcome);
  if(!pending)return {amount:0};if(busy)throw Error('用币处理中，请稍候');
  if(outcome==='cashout'&&pending.risk&&!pending.progressRequest)throw Error('已继续挑战，本场结束前不能领奖');
  if(outcome==='win'&&pending.clears!==6)throw Error('尚未完成六场挑战');
  busy=true;show();
  try{
   if(!pending.outcome)save({...pending,outcome});
   let result;
   if(pending.funding==='member'){
    if(pending.phase==='debit')await api('start');
    await flushProgress();result=await api('finish');window.CoinNetRank?.record(pending.expectedMember,pending.ticket,pending.stake,result.amount);if(pending.outcome==='win'&&pending.clears===6){save(prepareOrochi(pending,result.amount));result.orochiReady=true;}else save(null);
   }else await lock(async()=>{
    const recovered=await recoverBrowser();if(recovered){result=recovered;return;}
    await flushProgress();
    if(pending.phase!=='credit'){
     if(pending.outcome==='cashout'&&pending.risk)throw Error('已继续挑战，本场结束前不能领奖');
     if(pending.outcome==='win'&&pending.clears!==6)throw Error('尚未完成六场挑战');
     const award=pending.outcome==='loss'?0:pending.outcome==='cancel'?pending.stake:await claim('pool-claim',pending,pending.stake*multiplier(pending.clears));
     if(read()+award>(UcgMemberAccess.member?.isVip?9999999:999999))throw Error('浏览币空间不足，请先使用后重试');
     save({...pending,award,creditBefore:read(),phase:'credit'});
    }
    result=await recoverBrowser();
   });
   retry.hidden=true;show(result.amount?'本轮已返还 '+result.amount+' 币':outcome==='loss'?'挑战失败，本轮奖励清零':'本周奖池已发完，本轮返还 0 币');return result;
  }catch(error){retry.hidden=false;show('结算待重试：'+error.message);throw error;}finally{busy=false;show(feedback.textContent);if(orochiReady())window.dispatchEvent(new Event('kof97-orochi-ready'));}
 }
 async function flushOrochiProgress(){
  if(!pending.progressRequest)return;
  if(pending.funding==='member'){
   const progress=pending.progressRequest;await api('orochi-progress',progress);window.CoinNetRank?.record(pending.expectedMember,progress.rankId,0,pending.stake);
   save({...pending,...progress,phase:'orochi-playing',risk:false,progressRequest:null});return;
  }
  await lock(async()=>{
   const progress=pending.progressRequest;
   if(pending.phase!=='orochi-credit'){
    const award=await claim('pool-orochi',progress,pending.stake);
    if(read()+award>(UcgMemberAccess.member?.isVip?9999999:999999))throw Error('浏览币空间不足，请先使用后重试领奖');
    save({...pending,phase:'orochi-credit',creditBefore:read(),award});
   }
   const after=pending.creditBefore+pending.award,value=read();
   if(value===pending.creditBefore)write(after);else if(value!==after)throw Error('大蛇奖励记录需核对，请保留浏览器数据');
   window.CoinNetRank?.record(pending.expectedMember,progress.rankId,0,pending.award);
   const totalAward=(pending.totalAward??pending.stake*pending.clears)+pending.award;
   save({...pending,...progress,totalAward,lastAward:pending.award,phase:'orochi-playing',risk:false,progressRequest:null,creditBefore:undefined,award:undefined});
  });
 }
 async function finishOrochi(outcome){
  if(outcome==='win'&&pending.clears!==35&&pending.progressRequest?.clears!==35)throw Error('尚未完成35人挑战');
  if(busy)throw Error('用币处理中，请稍候');busy=true;show();
  try{
   if(!pending.outcome)save({...pending,outcome});
   await flushOrochiProgress();
   if(pending.outcome==='win'&&pending.clears!==35)throw Error('尚未完成35人挑战');
   let result={amount:0,clears:pending.clears,totalAward:pending.totalAward??pending.stake*pending.clears,lastAward:pending.lastAward??pending.stake};
   if(pending.funding==='member')result=await api('orochi-finish');
   save(null);retry.hidden=true;show('大蛇挑战结束，已获得 '+result.totalAward+' 币，奖励保留');return result;
  }catch(error){retry.hidden=false;show('大蛇奖励待重试：'+error.message);throw error;}finally{busy=false;show(feedback.textContent);}
 }
 window.kof97Pay={
  get remaining(){return pool?.remaining;},get totalAward(){return pending?.totalAward??(pending?.clears||0)*this.stake;},get lastAward(){return pending?.lastAward??this.stake;},
  multiplier,get busy(){return busy||!ready;},get active(){return !!pending;},get stake(){return pending?.stake||stake;},get risk(){return !!pending?.risk;},get orochi(){return !!pending?.orochi;},get orochiReady(){return orochiReady();},get baseAward(){return pending?.baseAward||0;},
  async startOrochi(){
   if(!orochiReady()||pending.outcome)throw Error('需先通关六连战、击败大蛇后解锁');if(busy||!ready)throw Error('用币处理中，请稍候');
   busy=true;show();try{
    let order;
    if(pending.funding==='member'){save({...pending,phase:'orochi-start'});const result=await api('orochi-start');order=result.order;}
    else{order=KOF97_DATA.fighters.map(f=>f.id);for(let i=order.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[order[i],order[j]]=[order[j],order[i]];}}
    save({...pending,phase:'orochi-playing',order,clears:0,frames:0,risk:true});show('免费进入大蛇模式 · 每胜最多 '+pending.stake+' 币');return {order:order.slice()};
   }finally{busy=false;show(feedback.textContent);}
  },
  async start(fighter){
   if(!ready||busy)throw Error('正在核对用币记录，请稍候');if(pending)throw Error('请先完成上次结算');
   if(!document.querySelectorAll('[data-fighter]').length||!Array.from(document.querySelectorAll('[data-fighter]')).some(button=>button.dataset.fighter===fighter))throw Error('人物不可选');
   if(!UcgCoinTrial.check('kof97boss'))throw Error('5局游客试玩已用完，请登录');
   busy=true;show();
   try{
    const member=UcgMemberAccess.member;if(funding.value==='member'&&!member)throw Error('请先登录账号，或选择浏览币');
    if(read()<stake)throw Error('浏览币不足'+stake);
    const {ticket}=await poolAction('pool-start',{stake});
    if(!/^[a-f0-9-]{36}$/.test(ticket||''))throw Error('挑战记录无效');
    const record={mode:'boss-rush-v3',ticket,weeklyPool:true,fighter,stake,funding:'browser',expectedMember:member?.id||null,phase:'debit',clears:0,frames:0,risk:true};
    await lock(async()=>{
     if(read()<stake)throw Error('浏览币不足'+stake);
     save({...record,before:read(),order:randomOrder()});
     await recoverBrowser();
    });
    if(!UcgCoinTrial.consume('kof97boss')){busy=false;await finish('cancel');throw Error('游客局数保存失败，本次投币已退回');}
    show('已投 '+stake+' 币 · 失败本轮奖励清零');return {order:pending.order.slice()};
   }catch(error){if(pending)retry.hidden=false;throw error;}finally{busy=false;show(feedback.textContent);}
  },
  async progress(clears,frames,opponent){
   if(!pending||pending.outcome)throw Error('本轮挑战已结束');if(busy)throw Error('用币处理中，请稍候');
   if(pending.orochi){
    if(!Number.isInteger(clears)||clears<1||clears>35||clears!==pending.clears+1&&clears!==pending.clears)throw Error('大蛇挑战顺序不正确');
    if(opponent!==pending.order[clears-1])throw Error('挑战对手不匹配');
    if(clears===pending.clears&&!pending.progressRequest)return this.lastAward;
    busy=true;show();try{if(!pending.progressRequest)save({...pending,progressRequest:{clears,frames,opponent,rankId:crypto.randomUUID()}});await flushOrochiProgress();show('已击败 '+clears+'/35，奖励 '+this.lastAward+' 币已到账');return this.lastAward;}finally{busy=false;show(feedback.textContent);}
   }
   if(!Number.isInteger(clears)||clears<1||clears>6||clears!==pending.clears+1)throw Error('连胜记录顺序不正确');
   busy=true;show();try{save({...pending,progressRequest:{clears,frames}});await flushProgress();return pending.stake*multiplier(clears);}finally{busy=false;show();}
  },
  async continue(){
   if(!pending||pending.outcome||pending.clears<1||pending.clears>=(pending.orochi?35:6))throw Error('当前不能继续挑战');if(busy)throw Error('用币处理中，请稍候');
   busy=true;show();try{
    save({...pending,risk:true});if(pending.funding==='member'&&!pending.orochi)await api('continue');
   }finally{busy=false;show();}
  },finish
 };
 retry.onclick=()=>finish(pending?.outcome||recoveryOutcome()).catch(()=>{});
 window.addEventListener('pagehide',()=>{if(pending&&!pending.outcome&&!orochiReady())try{save({...pending,outcome:pending.progressRequest||!pending.risk?'cashout':'loss'});}catch{}});
 window.addEventListener('beforeunload',event=>{if(pending&&!pending.outcome&&!orochiReady()){event.preventDefault();event.returnValue='';}});
 window.addEventListener('game-adventure-coin-balance-change',()=>{if(!busy)show();});
 async function init(){
  void refreshPool();
  await UcgMemberAccess.check(false).catch(()=>null);
  syncAccount();
  try{
   const stored=JSON.parse(localStorage.getItem(journal)||'null');pending=stored;
   if(pending&&!orochiReady())await finish(pending.outcome||recoveryOutcome());
   show();
  }catch(error){show(error.message);retry.hidden=false;}finally{ready=true;show(feedback.textContent);window.dispatchEvent(new Event('kof97-wallet-ready'));}
 }
 if(navigator.locks)navigator.locks.request('ucg-kof97-active',{ifAvailable:true},async owned=>{if(!owned){show('本游戏已在另一个页面打开');return;}await init();await new Promise(()=>{});});
 else show('当前浏览器不支持安全用币，请更换浏览器');
})();
