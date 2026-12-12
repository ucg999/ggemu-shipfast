(()=>{'use strict';
 let state={version:1,next:100,bonus:0,revives:0,refunds:0},busy=false;
 const shop=document.createElement('dialog'),revive=document.createElement('dialog');shop.id='card-shop';revive.id='card-revive';
 shop.innerHTML='<h2>选择一张挑战卡</h2><p id="card-shop-score"></p><p>每张10浏览币，也可免费跳过。退币卡限持1张。</p><div class="card-choices" style="display:grid;grid-template-columns:minmax(0,1fr);gap:8px"><button style="width:100%;min-height:44px;margin:0" id="card-bet">押注+1卡 · 10币</button><button style="width:100%;min-height:44px;margin:0" id="card-life">复活卡 · 10币</button><button style="width:100%;min-height:44px;margin:0" id="card-refund">退币卡 · 10币</button><button style="width:100%;min-height:44px;margin:0" id="card-skip">什么都不买</button></div><p id="card-shop-error" role="status"></p>';
 revive.innerHTML='<h2>使用复活卡继续？</h2><p>保留本次剩余得分和押分档位，消耗1张复活卡。若余分为零，补1分开局，不再扣浏览币。</p><button id="card-use-life">使用复活卡</button><button id="card-end">结束挑战并清零</button><p id="card-revive-error" role="status"></p>';
 document.body.append(shop,revive);for(const dialog of [shop,revive])dialog.addEventListener('cancel',e=>e.preventDefault());
 const inventory=document.createElement('p');inventory.id='card-inventory';document.getElementById('account-status').after(inventory);
 const fixedRefundButton=document.getElementById('use-refund-card');
 const useRefund=fixedRefundButton||document.createElement('button');
 if(!fixedRefundButton){useRefund.textContent='使用退币卡并结束挑战';document.getElementById('account-status').after(useRefund);}
 useRefund.onclick=async()=>{
   if(api.blocked()||!state.refunds)return;if(!window.MahjongChallenge.isIdle()||window.MahjongChallenge.blocked()){document.getElementById('account-status').textContent='请在本局结束后使用退币卡';return;}
   busy=true;render();
   try{await wallet().useRefundCard();api.reset();window.MahjongChallenge.resetAfterRefund();}
   catch(error){document.getElementById('account-status').textContent=error.message;}
   finally{busy=false;render();}
 };
 const native=()=>location.pathname.includes('sdmg2641c')?window.sdmg641Native:window.ougonNative,wallet=()=>location.pathname.includes('sdmg2641c')?window.sdmg641Wallet:window.ougonWallet;
 function render(){const life=document.getElementById('card-life');life.hidden=state.next<500;life.disabled=busy||life.hidden||!!state.revives;useRefund.hidden=fixedRefundButton?false:!state.refunds;useRefund.disabled=busy||!!fixedRefundButton&&!state.refunds;document.getElementById('card-refund').disabled=busy||!!state.refunds;inventory.hidden=!state.bonus&&!state.revives&&!state.refunds;inventory.textContent='押注加成 +'+state.bonus+' · 复活卡 '+state.revives+'/1 · 退币卡 '+state.refunds+'/1';window.MahjongChallenge?.refreshBet();document.getElementById('card-bet').disabled=busy||window.MahjongChallenge?.multiplier()>=window.MahjongChallenge.betLimit;document.getElementById('card-skip').disabled=busy;document.getElementById('card-use-life').disabled=busy;document.getElementById('card-end').disabled=busy;}
 function validate(value){if(value?.version!==1||!Number.isSafeInteger(value.next)||value.next<100||value.next%100||!Number.isInteger(value.bonus)||value.bonus<0||value.bonus>19||![0,1].includes(value.revives))throw Error('挑战卡存档信息不完整');if(value.refunds!==undefined&&![0,1].includes(value.refunds))throw Error('退币卡存档无效');return{refunds:0,...value};}
 const api=window.pairCards={
  snapshot:()=>({...state}),blocked:()=>busy||shop.open||revive.open,
  restore(value){state=value?validate(value):{version:1,next:100,bonus:0,revives:0,refunds:0};render();},
  reset(){state={version:1,next:100,bonus:0,revives:0,refunds:0};shop.close();revive.close();render();},
  offer(value){if(location.pathname.includes('sdmg2641c')&&value?.phase!==1)return;if(api.blocked()||window.MahjongSave?.restoring||!wallet()?.state().invested||value.credit<state.next)return;document.getElementById('card-shop-score').textContent='达到'+state.next+'分，获得一次选卡机会。';document.getElementById('card-shop-error').textContent='';render();shop.showModal();},
  async choose(type){if(!shop.open||busy)return;if((type==='life'&&state.next<500)||!['life','bet','refund','skip'].includes(type))return;busy=true;render();try{if(type==='refund'&&state.refunds)throw Error('最多只能持有1张退币卡');if(type==='life'&&state.revives)throw Error('最多只能持有1张复活卡');if(type==='bet'&&window.MahjongChallenge.multiplier()>=window.MahjongChallenge.betLimit)throw Error('已达本游戏押注上限：'+window.MahjongChallenge.betLimit+'分');const next={...state,next:state.next+100,bonus:state.bonus+(type==='bet'?1:0),refunds:type==='refund'?1:state.refunds,revives:type==='life'?1:state.revives};await wallet().commitCards(next,type==='skip'?0:10);state=next;shop.close();}catch(e){document.getElementById('card-shop-error').textContent=e.message;}finally{busy=false;render();}if(!shop.open)setTimeout(()=>{const value=native().read();if(location.pathname.includes('sdmg2641c')&&value?.phase!==1)return;window.MahjongChallenge.boundary(value);},0);},
  offerRevive(){if(!state.revives&&!wallet()?.revivePending?.())return false;if(revive.open||busy)return true;document.getElementById('card-revive-error').textContent='';render();revive.showModal();return true;},
  async useRevive(){if(!revive.open||busy||(!state.revives&&!wallet()?.revivePending?.()))return;busy=true;render();const next={...state,revives:0};revive.close();window.ArcadePower?.reconcile();try{await wallet().useReviveCard(next);state=next;}catch(e){const recorded=wallet().cardState?.();if(recorded)state=validate(recorded);document.getElementById('card-revive-error').textContent=e.message;revive.showModal();}finally{busy=false;render();}if(!revive.open)window.MahjongChallenge.boundary(native().read());},
 };
 document.getElementById('card-life').onclick=()=>void api.choose('life');document.getElementById('card-refund').onclick=()=>void api.choose('refund');document.getElementById('card-bet').onclick=()=>void api.choose('bet');document.getElementById('card-skip').onclick=()=>void api.choose('skip');document.getElementById('card-use-life').onclick=()=>void api.useRevive();document.getElementById('card-end').onclick=()=>{if(busy)return;revive.close();window.MahjongChallenge.fail(true);};render();
})();
