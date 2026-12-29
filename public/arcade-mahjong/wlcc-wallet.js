(function(){
 'use strict';
 var gameId='wlcc';
 var endpoint='/api/raiden?game='+gameId;
 var BALANCE='game-adventure-coin-balance',JOURNAL=gameId+'-coin-pending-v1',QUEUE=gameId+'-coin-queue-v2',rawHeld=false;
 var principal=0,netOwner=null,previousPaidOut=null;
 window.addEventListener('wlcc-counters',function(event){
  var amount=event.detail.paidOut;
  if(!Number.isSafeInteger(amount)||amount<0)return;
  if(previousPaidOut!==null && amount>previousPaidOut){
    var payout=amount-previousPaidOut,repaid=Math.min(principal,payout);principal-=repaid;
    if(netOwner && payout>repaid)window.CoinNetRank?.record(netOwner,crypto.randomUUID(),0,payout-repaid,true);
  }
  previousPaidOut=amount;
 });
 var accountError=false,rankOwner=null,rankFunded=false;
 window.wlccRankOwner=()=>rankOwner;
 var member=null,accountReady=false,accountPromise=null,syncBusy=false,prepareBusy=false,nextDelivery=0,nextRetry=0,stockOwner=null,fundsEmpty=false;
 function uuid(key){var value=localStorage.getItem(key);if(!value){value=crypto.randomUUID();localStorage.setItem(key,value);}return value;}
 var guest=uuid('raiden-web-guest'),device=uuid('raiden-web-device');
 function read(){return Math.max(0,Math.min(9999999,Math.floor(Number(localStorage.getItem(BALANCE))||0)));}
 function write(value){localStorage.setItem(BALANCE,String(value));window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:value}));}
 function notice(text){var status=document.getElementById('status');if(!status)return;status.textContent=text;status.style.display='block';setTimeout(function(){status.style.display='none';},3500);}
 var localTail=Promise.resolve();
 function lock(operation){if(navigator.locks)return navigator.locks.request('ggemu-browser-coins',operation);var result=localTail.then(operation);localTail=result.catch(function(){});return result;}
 async function account(){var response=await window.BrowserOnlyCoins.response();if(!response.ok)throw Error('账号暂时无法连接，请重试');return (await response.json()).member||null;}
 async function refreshAccount(){if(accountPromise)return accountPromise;accountPromise=account().then(function(value){if((member&&member.id)!==(value&&value.id))stockOwner=null;member=value;accountReady=true;accountError=false;return value;}).catch(function(error){accountError=true;throw error;}).finally(function(){accountPromise=null;});return accountPromise;}
 async function post(body){var local=await window.UcgLocalMemberWallet?.tickets('wlcc',body,member);if(local){if(member&&Number.isFinite(local.balance))member.coinBalance=local.balance;return local;}var response=await fetch(endpoint,{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({guest:guest,device:device},body))});var data=await response.json();if(!response.ok){var error=Error(data.error||'操作失败，请重试');error.status=response.status;throw error;}window.UcgLocalMemberWallet?.observeTickets('wlcc',body,data,member);return data;}
 function load(){var state=JSON.parse(localStorage.getItem(QUEUE)||'null')||{rows:[],stock:{},used:[],preparing:{},migrated:false};if(!state.preparing)state.preparing={};return state;}
 function save(state){localStorage.setItem(QUEUE,JSON.stringify(state));}
 function recover(state){
  if(!state.migrated){
   var old=JSON.parse(localStorage.getItem(JOURNAL)||'null');
   if(old&&old.state!=='delivered'&&old.state!=='delivering')state.rows.push(Object.assign({},old,{delivered:false,registered:old.state==='paid',state:old.state==='pending'&&old.funding==='browser'?'prepared':'queued',legacy:true}));
   state.migrated=true;save(state);
  }
  state.rows.forEach(function(row){if(row.state==='prepared'){
   var balance=read();if(balance!==row.before&&balance!==row.after)throw Error('上次投币余额已变化，请联系站长核对');
   if(balance===row.before)write(row.after);row.state='queued';save(state);
  }});
 }
 function playable(){var game=window.__arcadeGame;return game&&game.loaded&&!game.paused&&!document.hidden;}
 function display(state){if(gameId==='wlcc')window.dispatchEvent(new CustomEvent('wlcc-wallet-balance',{detail:{browser:read(),member:member?Number(member.coinBalance):null,accountStatus:accountError?'账号连接失败':accountReady?'你还没有账号':'正在登录'}}));var button=document.querySelector&&document.querySelector('.system-buttons [data-key="2"]');if(!button)return;var available=read();if(button.getAttribute('aria-disabled')!==String(available===0))button.setAttribute('aria-disabled',String(available===0));var label=button.querySelector('span');var reserved=0;var game=window.__arcadeGame;var credits=game&&game.loaded?(game.getMidJoinCredits?game.getMidJoinCredits():game.getJoinCredits?game.getJoinCredits():0):0;var text='投币 · '+credits+(reserved?'（备'+reserved+'）':'');if(label&&label.textContent!==text)label.textContent=text;button.title=available?'投币：每次1币，未用额度保留':!accountReady||prepareBusy?'正在准备投币额度':'游戏币不足';}
 async function pump(){return lock(function(){
  var state=load();recover(state);display(state);
  if(!playable()||Date.now()<nextDelivery)return;
  var row=state.rows.find(function(item){return !item.delivered&&item.state==='queued'&&(!item.legacy||item.registered)&&(!item.memberId||member&&member.id===item.memberId);});
  if(!row)return;
  // Persist before the native edge. A reload never replays an ambiguous edge.
  if(window.__arcadeGame.rankCredit===0 || netOwner!==(row.netOwner||row.memberId||null))principal=0;principal++;netOwner=row.netOwner||row.memberId||null;
  row.delivered=true;state.rows=state.rows.filter(function(item){return !item.registered||!item.delivered;});save(state);nextDelivery=Date.now()+240;
  if(!rankFunded||window.__arcadeGame.rankCredit===0){rankOwner=row.memberId||null;rankFunded=true;}
  window.raidenCoinTicket=row.ticket||row.requestId;window.__arcadeGame.pulsePaidCoin();
 });}
 async function synchronize(){
  if(syncBusy||Date.now()<nextRetry)return;syncBusy=true;
  try{
   var row=await lock(function(){var state=load();recover(state);return state.rows.find(function(item){return !item.registered&&item.state==='queued'&&(!item.memberId||member&&member.id===item.memberId);});});
   if(!row)return;
   await post(row.ticket?{action:'coin-activate',ticket:row.ticket,requestId:row.requestId,expectedMember:row.memberId}:{action:'coin',requestId:row.requestId,funding:row.funding,expectedMember:row.memberId});
   await lock(function(){var state=load();var item=state.rows.find(function(item){return item.requestId===row.requestId;});if(item)item.registered=true;state.rows=state.rows.filter(function(item){return !item.registered||!item.delivered;});save(state);});
   window.dispatchEvent(new CustomEvent('raiden-coin-registered',{detail:row.ticket||row.requestId}));
  }catch(error){nextRetry=Date.now()+5000;}finally{syncBusy=false;}
 }
 async function prepare(){}
 window.requestRaidenCoin=async function(){
  if(!playable())return;
  try{await lock(function(){
   var state=load();recover(state);var row={requestId:crypto.randomUUID(),memberId:member?member.id:null,funding:'browser',state:'queued',registered:false,delivered:false};
   if(read()>0){
    row.netOwner=row.memberId;row.memberId=null;row.registered=true;row.before=read();row.after=row.before-1;row.state='prepared';state.rows.push(row);save(state);write(row.after);row.state='queued';save(state);
   }else{
    throw Error('浏览币不足，请到账号中转出会员币');
    var stock=member&&state.stock[member.id]||[];
    if(!stock.length){var empty=fundsEmpty;fundsEmpty=false;throw Error(empty?'网站游戏币不足，请充值后再投':!accountReady||prepareBusy||member?'投币额度准备中，请稍候再投':'网站游戏币不足，请先获取游戏币');}
    row.ticket=stock.shift();row.funding='member';state.used.push(row.ticket);state.stock[member.id]=stock;state.rows.push(row);save(state);
   }
   display(state);
  });await pump();synchronize();prepare();}catch(error){notice(error.message||'投币中断，请重试');if(!accountReady)refreshAccount().catch(function(){});prepare();}
 };
 window.raidenCoinInput=function(value){var wants=(value&4)===0;if(wants&&!rawHeld)window.requestRaidenCoin();rawHeld=wants;return value|4;};
 window.raidenCoinRegistered=function(ticket){return !load().rows.some(function(row){return (row.ticket||row.requestId)===ticket&&!row.registered;});};
 window.raidenPendingPrizes=function(){return Object.keys(localStorage).filter(function(key){return key.indexOf(gameId+'-weekly-claim:'+guest+':')===0;}).map(function(key){try{return JSON.parse(localStorage.getItem(key));}catch(e){return null;}}).filter(function(row){return row&&row.state!=='done';});};
 window.claimRaidenPrize=async function(period){return lock(async function(){
  var member=await account(),key=gameId+'-weekly-claim:'+guest+':'+period,receipt=JSON.parse(localStorage.getItem(key)||'null');
  if(receipt&&receipt.state==='done')return '奖励已领取';
  if(!receipt){if(!member&&read()>998999)throw Error('浏览币空间不足，请先使用游戏币再领奖');receipt={requestId:crypto.randomUUID(),period:period,memberId:member?member.id:null,state:'pending'};localStorage.setItem(key,JSON.stringify(receipt));}
  if(receipt.memberId!==(member?member.id:null))throw Error('请恢复原账号后继续领奖');
  var result=await post({action:'claim-week',period:period,requestId:receipt.requestId,expectedMember:receipt.memberId});
  if(result.destination==='browser'){
   if(receipt.state==='pending'){receipt.before=read();receipt.after=receipt.before+Number(result.amount);if(receipt.after>(member?.isVip ? 9999999 : 999999))throw Error('浏览币空间不足，请先使用游戏币再领奖');receipt.state='prepared';localStorage.setItem(key,JSON.stringify(receipt));}
   var balance=read();if(balance!==receipt.before&&balance!==receipt.after)throw Error('领奖中断后余额已变化，请联系站长核对');if(balance===receipt.before)write(receipt.after);
  }
  receipt.state='done';localStorage.setItem(key,JSON.stringify(receipt));return result.destination==='browser'?'1000币已存入浏览器':'1000币已存入会员账号';
 });};
 function initializeWallet(){
  post({action:'visit',requestId:crypto.randomUUID()}).catch(function(){});
  refreshAccount().then(prepare).catch(function(){});
  setInterval(function(){pump().catch(function(){});synchronize();prepare();},250);
 }
 if(document.readyState==='complete')initializeWallet();else window.addEventListener('load',initializeWallet,{once:true});
 window.addEventListener('pagehide',function(){void window.UcgLocalMemberWallet?.leaveTickets('wlcc',member?.id).catch(()=>{});});
 window.addEventListener('focus',function(){fundsEmpty=false;refreshAccount().then(prepare).catch(function(){});});
})();
