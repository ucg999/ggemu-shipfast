(() => {
  'use strict';
  const dialog=document.createElement('dialog');dialog.id='win-choice';
  dialog.setAttribute('aria-labelledby','win-choice-title');
  dialog.innerHTML='<h2 id="win-choice-title"></h2><p>是否胡牌，由你选择</p><div class="win-choice-actions"><button type="button" data-choice="win">胡牌</button><button type="button" data-choice="pass">放过</button></div>';
  document.body.append(dialog);
  let offered=null,dismissed=null,choosing=false;
  function opportunity(){
    if(!window.__arcadeGame?.loaded||!window.Module?.ramPtr||!window.ougonWallet?.canPlay())return null;
    const r=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+Module.ramLength);
    const kind=r[0x8d1],tile=r[0x440];
    // Use the original game's legal-win result, not a separate hand evaluator.
    // The ROM can retain its last win result after the decision window closes.
    if(!(r[0x1a1]&0x10)||![1,2].includes(kind)||!r[0x550]||!r[0x7a6])return null;
    // For ron, the ROM has already checked the waiting tiles at 9B97. Its
    // C2F7 routine restores the shared tile scratch byte before returning.
    // Do not reject that legal result by rechecking the restored scratch tile.
    if(kind===2&&(r[0x871]||r[0x1a9]===0x50))return null;
    if(kind===1&&(!tile||r[0x1cd]!==tile||!r.subarray(0x1e0,0x1f0).includes(tile)))return null;
    return {kind,key:[kind,tile,r[0x1a4],r[0x1a5],r[0x123]].join(':')};
  }
  async function choose(win){
    if(choosing||!offered)return;
    // Preserve the paused opportunity if a wallet operation briefly blocks input.
    if(document.hidden||!window.ougonWallet?.canPlay()){
      dialog.querySelector('h2').textContent='操作暂未就绪，请稍后再点一次';return;
    }
    choosing=true;const selected=offered;dialog.close();
    // The shared power controller resumes the original clock after the modal closes.
    while(window.__arcadeGame.paused||document.hidden)await new Promise(resolve=>setTimeout(resolve,50));
    if(window.ougonWallet?.canPlay()){
      pulseKey(win?'KeyZ':'KeyN',win?'z':'n');dismissed=selected.key;offered=null;
    }else{dialog.showModal();}
    choosing=false;
  }
  dialog.querySelector('[data-choice="win"]').onclick=()=>void choose(true);
  dialog.querySelector('[data-choice="pass"]').onclick=()=>void choose(false);
  dialog.addEventListener('cancel',event=>event.preventDefault());
  window.addEventListener('keydown',event=>{
    if(!dialog.open||!event.isTrusted)return;
    if(['KeyZ','KeyN'].includes(event.code)){
      event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)void choose(event.code==='KeyZ');
    }
  },true);
  // Read the native result each frame so a brief win flag is not missed.
  window.checkOugonWinChoice=()=>{
    if(dialog.open||choosing||document.hidden||window.__arcadeGame?.paused||document.querySelector('dialog[open]'))return;
    if(dismissed&&window.Module?.ramPtr){
      // Win flags can remain set during scoring; do not offer that result again.
      const r=HEAPU8.subarray(Module.ramPtr,Module.ramPtr+Module.ramLength);
      if((r[0x1a1]&0x10)&&[1,2].includes(r[0x8d1]))return;
      dismissed=null;
    }
    const next=opportunity();
    if(!next){dismissed=null;return;}
    if(next.key===dismissed)return;
    offered=next;dialog.querySelector('h2').textContent=next.kind===1?'可以自摸胡牌':'可以胡对方的牌';dialog.showModal();
  };
})();
