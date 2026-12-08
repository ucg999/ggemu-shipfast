(()=>{
 'use strict';
 function show(id,value){const node=document.getElementById(id);if(node&&node.textContent!==value)node.textContent=value;}
 const format=value=>Number.isFinite(value)?value.toLocaleString('zh-CN'):'—';
 show('wlcc-browser-balance',format(Math.max(0,Number(localStorage.getItem('game-adventure-coin-balance'))||0)));
 window.addEventListener('wlcc-wallet-balance',({detail})=>{show('wlcc-browser-balance',format(detail.browser));show('wlcc-member-balance',detail.member==null?(detail.accountStatus||'正在登录'):format(detail.member));});
 window.addEventListener('wlcc-counters',({detail})=>{
  const {inserted,paidOut}=detail;if(!Number.isSafeInteger(inserted)||!Number.isSafeInteger(paidOut)||inserted<0||paidOut<0)return;
  show('wlcc-session-inserted',format(inserted));show('wlcc-session-returned',format(paidOut));
  const net=paidOut-inserted;show('wlcc-session-net',paidOut?(net>0?'+':'')+format(net):'待退币结算');
  const node=document.getElementById('wlcc-session-net');if(node)node.style.color=!paidOut?'#bbb':net<0?'#fca5a5':net>0?'#86efac':'#facc15';
 });
})();
