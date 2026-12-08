(()=>{
const el=id=>document.getElementById(id),format=v=>Math.floor(Number(v)||0).toLocaleString('zh-CN');
async function account(){el('browser-coins').textContent=format(localStorage.getItem('game-adventure-coin-balance'));try{const r=await fetch('/api/member',{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error();const {member}=await r.json();el('account-name').textContent=member?.displayName||'未登录';el('member-coins').textContent=member?format(member.coinBalance):'—';}catch{el('account-name').textContent='连接失败，点击刷新';}}
el('refresh-account').onclick=account;window.addEventListener('game-adventure-coin-balance-change',account);account();
})();
