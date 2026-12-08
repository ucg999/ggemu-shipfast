(()=>{
 'use strict';
 const endpoint='/api/raiden?game=lthyp',storageKey='lthyp-member-ranks-v1',balanceKey='game-adventure-coin-balance';
 const show=(id,text)=>document.getElementById(id).textContent=text;
 let member=null,rows=JSON.parse(localStorage.getItem(storageKey)||'{}'),last=performance.now(),lastInput=-Infinity,scoreBase=null,active=false,startCandidate=null,sending=null;
 const save=()=>localStorage.setItem(storageKey,JSON.stringify(rows));
 async function account(){try{const response=await window.BrowserOnlyCoins.response();if(!response.ok)throw Error();member=(await response.json()).member;show('member-coins',member?Number(member.coinBalance).toLocaleString():'未登录');show('member-name',member?.displayName||'游客');scoreBase=window.lthypNative?.read()?.won??null;}catch{show('member-name','未连接');show('member-coins','连接失败');}}
 const browser=()=>show('browser-coins',Math.max(0,Math.floor(Number(localStorage.getItem(balanceKey))||0)).toLocaleString());browser();window.addEventListener('storage',browser);window.addEventListener('game-adventure-coin-balance-change',browser);
 document.addEventListener('pointerdown',event=>{const button=event.target.closest('[data-code]');if(!button)return;lastInput=performance.now();if(button.dataset.code==='Digit1'||button.dataset.code==='Digit3')startCandidate={credit:window.lthypNative?.read()?.credit||0,at:performance.now()};});
 window.addEventListener('keydown',event=>{if(event.isTrusted&&event.code==='Digit5')window.lthypNative?.depositStarted();if(event.isTrusted&&/^(Key[A-NZ]|Digit[13]|Shift|Control|Alt|Space)/.test(event.code))lastInput=performance.now();});
 setInterval(()=>{const now=performance.now(),elapsed=Math.min(1500,now-last);last=now;const value=window.lthypNative?.read();if(!member||!value)return;const funded=window.lthypWallet?.state().rankMember===member.id;if(!value.inHand)active=false;if(value.inHand&&funded)active=true;if(startCandidate){if(startCandidate.credit>value.credit){active=true;startCandidate=null;}else if(now-startCandidate.at>3000)startCandidate=null;}const row=rows[member.id]??={device:crypto.randomUUID(),elapsedMs:0,score:0};if(scoreBase===null)scoreBase=value.won;if(value.won>scoreBase){if(funded)row.score+=value.won-scoreBase;scoreBase=value.won;}if(active&&funded&&!document.hidden&&!window.__arcadeGame.paused&&now-lastInput<120000&&!document.querySelector('dialog[open]'))row.elapsedMs+=Math.round(elapsed);save();},1000);
 async function sync(){}
 function settle(id,owner,net){if(!owner||!Number.isSafeInteger(net))return;const row=rows[owner]??={device:crypto.randomUUID(),elapsedMs:0,score:0};row.settled??={};if(row.settled[id])return;row.winsCents=(row.winsCents||0)+Math.max(0,net)*100;row.lossesCents=(row.lossesCents||0)+Math.max(0,-net)*100;row.settled[id]=true;save();void sync().catch(()=>{});}
 document.getElementById('refresh-account').onclick=()=>void account();
 window.lthypAccount={ready:account(),refresh:account,balance:value=>{if(member&&Number.isFinite(value)){member.coinBalance=value;show('member-coins',Number(value).toLocaleString());}},sync,settle,view:()=>({member,row:member?rows[member.id]:null}),playing:()=>active&&performance.now()-lastInput<120000};
 setInterval(()=>void sync().catch(()=>{}),3600000);window.addEventListener('pagehide',()=>void sync().catch(()=>{}));
})();
