(() => {
  'use strict';
  const game = window.__arcadeGame = { loaded:false, paused:false };
  const canvas = document.querySelector('#canvas'), loading = document.querySelector('#loading');
  const keys = { down:0x2000, left:0x20, right:0x08, select:0x8000, bet:0x200000, start:0x800, pass:0x4000, coin:0x200, refund:0x80 };
  let ticks=0, pressed=0, until=0, current=null, ram=0;
  function readMachine(words){
    return {stage:words[(ram+0x51bf00)>>>2],credit:words[(ram+0x31bb04)>>>2],inserted:words[(ram+0x31ba6c)>>>2]};
  }
  // During play the machine queues only one physical coin until settlement.
  // Apply a confirmed browser deposit to the same three coin-in meters and credit together.
  function addCoins(amount,expected){
    const words=HEAPU32, state=readMachine(words);
    const meters=[0x101938,0x31b2d0,0x31ba6c].map(offset=>(ram+offset)>>>2);
    if(!ram || ram%4 || !Number.isInteger(amount) || amount<1 || amount>1000 ||
       ![4,5,6].includes(state.stage) || state.stage!==expected.stage ||
       state.credit!==expected.credit || state.credit+amount>999999 ||
       state.inserted+amount>0xffffffff || meters.some(i=>words[i]!==expected.inserted)){
      throw Error('机台分数尚未同步，请稍后重试');
    }
    for(const i of meters)words[i]+=amount;
    words[(ram+0x31bb04)>>>2]+=amount;
    current=readMachine(words);
  }
  const native = {
    read:()=>current, addCoins,
    pulse(key) { pressed=keys[key]; until=ticks+5; },
    async wait(check, frames=150) {
      const end=ticks+frames;
      while (!check(current)) {
        if (ticks>end || game.stopped) throw Error('游戏暂未确认操作，请稍后重试');
        await new Promise(resolve=>setTimeout(resolve,16));
      }
    },
    async delay(frames) { const end=ticks+frames; await this.wait(()=>ticks>=end,frames+10); }
  };
  const wallet=window.xfkddzWallet=window.createXfkWallet(native);
  // Repeat movement on a held arrow, but never repeat a wager, deal or selection.
  for(const arrow of document.querySelectorAll('[data-key=left],[data-key=right]')){
    let hold, repeat, moved=false;
    const release=()=>{clearTimeout(hold);clearInterval(repeat);};
    arrow.addEventListener('pointerdown',e=>{
      if(e.button!==0||!e.isPrimary)return;
      release();moved=false;
      arrow.setPointerCapture(e.pointerId);
      hold=setTimeout(()=>{
        moved=true;
        wallet.play(arrow.dataset.key);
        repeat=setInterval(()=>wallet.play(arrow.dataset.key),95);
      },320);
    });
    arrow.addEventListener('lostpointercapture',release);
    arrow.addEventListener('pointercancel',release);
    arrow.addEventListener('click',e=>{if(moved&&e.detail)e.stopImmediatePropagation();moved=false;},true);
    window.addEventListener('blur',release);
  }
  const fail = err => {
    game.stopped=true;
    loading.hidden=false;
    loading.textContent='启动失败，点击重新加载';
    loading.onclick=()=>location.reload();
    console.error(err);
  };
  // The native frame callback runs before the next input scan, including skipped video frames.
  function onXfkFrame(ptr) {
    ticks++;
    ram=ptr;
    const previousStage=current?.stage;
    current=readMachine(HEAPU32);
    // Restore the cabinet limit at the betting table. The game still applies its credit-based limit.
    if(current.stage===4 && previousStage!==4)HEAPU32[(ram+0x103680)>>>2]=50;
    // Restore only the original machine's win comparison option before it builds the result menu.
    if(current.stage===8 && previousStage!==8)HEAPU8[ram+0x31bc23]=1;
    if (!game.loaded && current.stage===1 && !current.credit) {
      if(fastBoot){
        Module.startArcadeClock();
        fastBoot=false;
      }
      game.loaded=true;
      loading.hidden=true;
      wallet.ready();
    }
    if(game.loaded) wallet.sample(current);
    return ticks<=until ? pressed : 0;
  }
  const keyboard={ ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right', ControlLeft:'select', ControlRight:'select', Space:'pass', Enter:'start', Digit1:'start', KeyB:'bet' };
  for (const type of ['keydown','keyup']) window.addEventListener(type,e=>{
    if(e.target?.tagName==='SELECT' && !/^F\d+$/.test(e.code)){
      e.stopImmediatePropagation();
      return;
    }
    if (document.querySelector('dialog[open]') || e.metaKey || e.altKey || e.ctrlKey && !keyboard[e.code]) return;
    if (!keyboard[e.code] && !e.code.startsWith('Digit') && !/^F\d+$/.test(e.code) && e.code!=='Tab') return;
    e.stopImmediatePropagation();
    if(e.code==='Tab')return;
    e.preventDefault();
    if(type==='keydown' && (!e.repeat || e.code.startsWith('Arrow')) && keyboard[e.code]) wallet.play(keyboard[e.code]);
  }, true);
  let fastBoot=false;
  async function boot(){
    const core=ArcadeCoreCache.compile('./core.bin?v=6992f426','6992f426fb339d650343424cfa965fa9fa964b82f44c07ec15838036a8d89bdf',{cacheBytes:true});
    const packageReady=PairRomCache.load('xfkddz','683864bfa54f422aeb8524f4c49c54845c8fbde0b90d3343413c458389f42d22');
    // Link the runtime while the protected game package is being authorized and verified.
    const runtimeReady=new Promise((resolve,reject)=>{
      window.Module={
        canvas,onXfkFrame,noInitialRun:true,onAbort:fail,
        instantiateWasm(imports,done){
          core.then(module=>ArcadeCoreCache.instantiate(module,imports))
            .then(({instance,module})=>done(instance,module)).catch(reject);
          return {};
        },
        onRuntimeInitialized:()=>resolve()
      };
      core.catch(reject);
      const script=document.createElement('script');
      script.src='core.js?v=6992f426';
      script.onerror=reject;
      document.head.append(script);
    });
    const [rom]=await Promise.all([packageReady,runtimeReady]);
    if(game.stopped)return;
    FS.writeFile('/xfkddz.zip',rom);
    const result=callMain(['xfkddz','-rompath','/','-window','-resolution',ArcadePower.resolution,
      '-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments()]);
    if(result)throw Error('游戏核心退出 '+result);
    ArcadePower.start({module:Module,game,isBusy:()=>wallet.busy()});
    // Skip the 60 Hz wait only during the machine self-test, never in a playable hand.
    if(!game.loaded && !game.paused && ArcadePower.arguments().includes('-nothrottle')){
      fastBoot=true;
      Module.setArcadeLoopTiming(0,0);
    }
  }
  boot().catch(fail);
})();
