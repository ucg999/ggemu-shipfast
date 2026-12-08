(() => {
  'use strict';
  const start=document.querySelector('.start'),button=document.getElementById('auto-start'),dialog=document.getElementById('auto-options'),select=document.getElementById('auto-count');
  const normal=start.textContent;
  let running=false,remaining=0,started=0,inRound=false,awaiting=false,stopping=false,nextInput=0,awaitSince=0,stake=5,lastState=null,lastStateAt=0;
  const game=()=>window.__arcadeGame;
  const native=()=>window.tswxpNative?.read();
  function render(){start.dataset.autoRounds=String(started);start.dataset.autoRemaining=String(remaining);start.textContent=running?(stopping?'本局结束后停止':'停止自动 · '+remaining):normal;button.textContent=running?'停止':'自动';button.setAttribute('aria-pressed',String(running));}
  function finish(){running=false;inRound=false;awaiting=false;stopping=false;render();}
  function stop(){if(!running)return;if(inRound||awaiting){stopping=true;remaining=0;render();}else finish();}
  function pulse(){if(window.tswxpPulse('Digit1','1')===false)return false;nextInput=performance.now()+650;return true;}
  function begin(count){
    const v=native();if(!v||!game()?.loaded||!window.tswxpWallet?.canPlay())return false;
    if(v.attract||v.credit<5&&!v.wager){document.getElementById('account-status').textContent='请先投币并确认押注';return false;}
    remaining=count;started=0;stake=Math.max(5,v.wager||5);running=true;stopping=false;inRound=v.stage===5;awaiting=false;nextInput=performance.now()+200;lastState=null;lastStateAt=performance.now();render();return true;
  }
  function tick(){
    if(!running)return;
    const v=native(),now=performance.now();
    if(window.tswxpSessionClosing)stop();
    if(document.hidden){stop();return;}
    if(!v||game()?.paused||!window.tswxpWallet?.canPlay()||document.querySelector('dialog[open]'))return;
    if(v.state!==lastState){lastState=v.state;lastStateAt=now;}
    if(now-lastStateAt>30000){finish();document.getElementById('account-status').textContent='自动已停止，请查看当前牌面或手动收分';return;}
    if(v.stage===5){
      if(!inRound){inRound=true;awaiting=false;started++;remaining=Math.max(0,remaining-1);render();}
      if(now>=nextInput)pulse();
      return;
    }
    if(v.state!==0x40002)return;
    if(inRound&&!v.wager){inRound=false;if(stopping||remaining<=0){finish();return;}}
    if(awaiting){if(now-awaitSince>2500){finish();document.getElementById('account-status').textContent='自动已停止，请检查余分和押注';}return;}
    if(stopping){finish();return;}
    if(!v.wager&&v.credit<stake){finish();document.getElementById('account-status').textContent='余分不足，自动已停止';return;}
    if(now>=nextInput&&pulse()){awaiting=true;awaitSince=now;}
  }
  const manual=start.onclick;
  start.onclick=()=>{if(running)stop();else manual?.();};
  button.onclick=()=>{if(running){stop();return;}dialog.showModal();};
  document.getElementById('auto-cancel').onclick=()=>dialog.close();
  document.getElementById('auto-confirm').onclick=()=>{const count=Number(select.value);if([10,30,50,100].includes(count)&&begin(count))dialog.close();};
  window.tswxpAuto={stop,state:()=>({running,remaining,inRound,stopping}),begin};
  window.addEventListener('pagehide',finish);
  document.addEventListener('pointerdown',event=>{if(event.target.closest('#cashout,#paid-coin,#exit-game,#open-ranks,[data-code]:not(.start)'))stop();},true);
  window.addEventListener('keydown',event=>{if(event.isTrusted&&!event.repeat)stop();},true);
  setInterval(tick,100);render();
})();
