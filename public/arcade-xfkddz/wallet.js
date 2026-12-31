import {returnMachine} from '/shared/machine-return.js?v=xfkddz1';
import {browserLock as locked, readBrowser as balance, writeBrowser} from '/shared/jzcf-wallet-journal.js';

window.createXfkWallet = native => {
  'use strict';
  const journal='xfkddz-wasm-wallet-v1', id='xfkddz';
  const el=name=>document.getElementById(name), trial=window.UcgCoinTrial;
  const amountSelect=el('coin-amount'), depositButton=el('deposit');
  const buttons=[...document.querySelectorAll('[data-key]')];
  const member=()=>window.UcgMemberAccess?.member;
  const ceiling=()=>member()?.isVip ? 9999999 : 999999;
  const message=text=>{el('notice').textContent=text;};
  const table=s=>s?.stage===4;
  const idle=s=>s?.stage===1 || table(s);
  let owned=false, busy=false, failed=false, round=null, stage=0, keyPending=false, returning=false;
  const playing=()=>!!round?.playing;
  const canDeposit=s=>playing() ? s?.stage===5||s?.stage===6 : idle(s);
  function save(value){
    if(value) localStorage.setItem(journal, JSON.stringify(value));
    else localStorage.removeItem(journal);
    round=value;
  }
  function render(){
    const s=native.read(), disabled=!owned||busy||failed||returning, active=!disabled&&!!round&&(playing()||table(s)&&s.credit>0);
    el('balance').textContent=balance().toLocaleString('zh-CN');
    el('credit').textContent=s?.credit??'—';
    amountSelect.disabled=busy||failed;
    depositButton.disabled=disabled||keyPending||!canDeposit(s);
    for(const b of buttons){
      b.disabled=!active;
      if(b.dataset.key==='start')b.textContent=s?.stage===8||s?.stage===11?'收分':'开始 / 出牌';
      if(b.dataset.key==='select')b.textContent=s?.stage===5?'确认倍数':'选牌';
    }
    el('refund').disabled=!active||keyPending||playing()||!table(s)||!s.credit;
    el('coin-net-open').disabled=busy;
    el('exit').disabled=busy||keyPending||returning;
  }
  function finish(returned){
    if(round?.invested) window.CoinNetRank.record(round.member,round.id,round.invested,returned);
    save(null);
  }
  // Keep the session lock until the last confirmed balance is returned or journalled.
  let departed=false;
  const departure=new Promise(resolve=>window.addEventListener('pagehide',()=>{
    departed=true;
    if(owned){
      owned=false;
      window.__arcadeGame.stopped=true;
      try{if(round)localStorage.setItem('ucg-machine-exit',crypto.randomUUID());}catch{}
    }
    resolve();
  },{once:true}));
  async function ready(){
    if(!navigator.locks){message('当前浏览器不支持安全结算');return;}
    await navigator.locks.request('xfkddz-session',{ifAvailable:true},async lock=>{
      if(!lock){message('另一页正在运行本游戏，请关闭后刷新');return;}
      try{
        await returnMachine(id);
        if(departed)return;
        owned=true;render();
        await departure;
        await returnMachine(id);
      }catch(e){failed=true;message(e.message);render();}
    });
  }
  function sample(s){
    if(!owned||failed)return;
    try{
      if(round && stage!==s.stage){
        // Only the transition to the actual deal counts. Low-credit confirmation and bets stay in phase 4.
        if(stage===4 && s.stage===5 && !playing()){
          save({...round,playing:true,cash:0});
          if(!window.UcgCoinTrial.consume(id))throw Error('游客局数无法记录，请登录后继续');
          message('');
        }else if(playing() && idle(s)){
          if(s.credit===0)finish(0);
          else save({...round,playing:false,cash:s.credit});
          // The closing cards still cover the board when the idle phase first appears.
          returning=true;
          native.delay(48).catch(e=>message(e.message)).finally(()=>{returning=false;render();});
        }
      }
      if(stage!==s.stage){stage=s.stage;render();}
    }catch(e){failed=true;message(e.message);render();}
  }
  async function operate(action){
    if(!owned||busy||keyPending||returning||failed||document.hidden||window.__arcadeGame.paused)return;
    busy=true;render();message('');
    try{await action();}
    catch(e){
      if(round?.pending)failed=true;
      message(e.message+(failed?'，请刷新页面恢复余额':''));
    }
    finally{busy=false;render();window.ArcadePower.reconcile();}
  }
  async function wakeMachine(s){
    for(let attempt=0;attempt<3;attempt++){
      native.pulse('coin');
      try{
        await native.wait(v=>v.inserted===s.inserted+1 && v.credit===s.credit+1,50);
        await native.wait(table);
        return;
      }catch(e){
        const v=native.read();
        if(!owned||window.__arcadeGame.stopped||v.inserted!==s.inserted||v.credit!==s.credit)throw e;
      }
    }
    throw Error('投币未生效，浏览币已退回');
  }
  async function deposit(amount){
    if(![1,10,100,1000].includes(amount)||!canDeposit(native.read()))return;
    if(!playing()&&!trial.check(id))return;
    const inHand=playing();
    let woke=false;
    await locked(async()=>{
      if(!owned||document.hidden||returning||failed||inHand!==playing())return;
      const before=balance(), s=native.read();
      if(before<amount)throw Error('浏览币不足');
      if(!canDeposit(s)||(!inHand && s.credit!==(round?.cash||0)))throw Error('请等游戏分同步后再投币');
      if(s.credit+amount>999999)throw Error('游戏分余额空间不足');
      const base=round||{id:crypto.randomUUID(),member:member()?.id||null,invested:0,cash:0,playing:false};
      save({...base,pending:{kind:'deposit',before,amount}});
      writeBrowser(before-amount);
      const wake=s.stage===1;
      let error;
      try{
        if(wake){await wakeMachine(s);woke=true;}
        if(!owned)return;
        const extra=amount-(wake?1:0);
        if(extra)native.addCoins(extra,native.read());
      }catch(e){error=e;}
      if(!owned)return;
      const actual=native.read(), accepted=actual.inserted-s.inserted;
      if(!Number.isInteger(accepted)||accepted<0||accepted>amount||actual.credit!==s.credit+accepted){
        throw Error('机台投币记录需核对');
      }
      // Only the initial wake-up pulse can succeed separately from the bulk credit.
      if(accepted!==amount)writeBrowser(before-accepted);
      if(accepted)save({...base,invested:base.invested+accepted,cash:inHand?0:actual.credit});
      else save(base.invested?base:null);
      if(!accepted)throw error||Error('投币未生效，浏览币已退回');
      message('已投入 '+accepted+' 币'+(accepted!==amount?'，其余已退回':''));
    });
    // The initial deal screen ignores controls until the entry animation finishes.
    if(woke && owned)await native.delay(45);
  }
  async function refund(){
    const s=native.read();
    if(!round||playing()||!table(s)||!s.credit||s.credit!==round.cash)throw Error('请在本局结算后退币');
    if(balance()+s.credit>ceiling())throw Error('浏览币余额空间不足');
    for(let attempt=0;attempt<3;attempt++){
      native.pulse('refund');
      try{await native.wait(v=>v.credit!==s.credit,48);break;}
      catch(e){if(attempt===2||native.read().credit!==s.credit||!table(native.read()))throw e;}
    }
    message('正在退币…');
    await native.wait(v=>{
      el('credit').textContent=v.credit;
      return v.credit===0;
    }, s.credit+150);
    if(departed)return;
    try{await returnMachine(id);round=null;}
    catch(e){failed=true;throw e;}
    message('已退回 '+s.credit+' 浏览币');
    await native.wait(v=>v.stage===1);
    await native.delay(45);
  }
  function play(key){
    const s=native.read();
    if(!['left','right','down','select','bet','start','pass'].includes(key)||!owned||!round||busy||failed||document.hidden||window.__arcadeGame.paused)return;
    if(!playing() && (!table(s)||!s.credit||!trial.check(id)))return;
    if(keyPending||returning)return;
    keyPending=true;
    native.pulse(key);
    render();
    native.delay(8).catch(e=>message(e.message)).finally(()=>{keyPending=false;render();});
  }
  depositButton.onclick=()=>operate(()=>deposit(Number(amountSelect.value)));
  for(const b of buttons)b.onclick=()=>play(b.dataset.key);
  el('refund').onclick=()=>operate(refund);
  const leave=()=>location.replace('/zh-CN/mahjong');
  el('exit').onclick=()=>{
    if(busy)return;
    if(!round){leave();return;}
    if(playing()){el('leave').showModal();return;}
    void operate(async()=>{await refund();leave();});
  };
  el('leave').onclose=()=>{if(el('leave').returnValue==='leave'){finish(0);leave();}};
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  window.addEventListener('storage',render);
  window.addEventListener('game-adventure-coin-balance-change',render);
  render();
  return {ready,sample,play,playing,busy:()=>busy,read:native.read};
};
