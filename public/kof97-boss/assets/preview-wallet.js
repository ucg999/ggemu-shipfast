(function(){
 let active=false;
 const panel=document.getElementById('challenge-wallet');
 panel.textContent='游戏币规则待定 · 当前试玩不扣币、不发币';
 window.kof97Pay={get busy(){return false},get active(){return active},async start(){active=true;},async finish(outcome,frames,clears){
  if(outcome==='win'&&clears!==6)throw Error('需要完成全部六场');
  active=false;
  panel.textContent=outcome==='win'?'六场通关 · 试玩不发币':'游戏币规则待定 · 当前试玩不扣币、不发币';
 }};
})();
