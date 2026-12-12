const canvas = document.querySelector('#canvas');
const loading = document.querySelector('#loading-status');
const retry = document.querySelector('#start');
const paidCoin = document.querySelector('#paid-coin');
const activeKeys = new Map();

let startingHand=false;
async function startHand(){
 const challenge=window.MahjongChallenge, native=window.sdmg641Native;
 if(startingHand||!challenge||challenge.blocked()||!window.sdmg641Wallet?.canPlay())return;
 const beforeStart = native.read();
 if (!beforeStart) return;
 if (beforeStart.phase === 1) {
   // Check rewards before automatic betting can lower credit below the threshold.
   challenge.boundary(beforeStart);
   if (challenge.blocked()) return;
 }
 if(!challenge.isIdle()){pulseKey('Digit1','1',true);return;}
 startingHand=true;
 try{const value=native.read(); const count=Math.max(0,Math.min(challenge.multiplier()-value.bet,value.credit));
 for(let i=0;i<count;i++){if(challenge.blocked()||document.hidden)return;pulseKey('Digit3','3',true);await new Promise(r=>setTimeout(r,170));}
 if(!challenge.blocked()&&!document.hidden)pulseKey('Digit1','1',true);
 }finally{startingHand=false;}
}
function pulseKey(code, key, single=false) {
  if(code==='Digit1'&&!single){void startHand();return;}
  if(code==='Digit3'&&!single&&window.MahjongChallenge){window.MahjongChallenge.bet(()=>pulseKey(code,key,true));return;}
  if(window.__arcadeGame.paused)return;
  if(window.sdmg641SessionClosing&&(code==='Digit3'||(code==='Digit1'&&!window.sdmg641Native?.read()?.bet)))return;
  canvas.focus();
  const options = { code, key, location:code.endsWith('Right')?2:code.endsWith('Left')?1:0, bubbles: true, cancelable: true };
  window.__arcadeGame.lastInput=performance.now();
  if (activeKeys.has(code)) clearTimeout(activeKeys.get(code));
  else canvas.dispatchEvent(new KeyboardEvent('keydown', options));
  activeKeys.set(code, setTimeout(() => {
    canvas.dispatchEvent(new KeyboardEvent('keyup', options));
    activeKeys.delete(code);
  }, 120));
}

window.__arcadeGame = {
  loaded: false,
  paused: false,
  lastInput: -Infinity,
  pulsePaidCoin() {
    pulseKey('Digit5', '5');
  },
};

const playCodes=new Set([...document.querySelectorAll('[data-code]')].map(el=>el.dataset.code));
window.addEventListener('keydown',event=>{
  if(!event.isTrusted)return;
  if(event.code==='Digit1'||event.code==='Digit3'){event.preventDefault();event.stopImmediatePropagation();if(event.code==='Digit1'&&!event.repeat)void startHand();return;}
  if(playCodes.has(event.code))window.__arcadeGame.lastInput=performance.now();
  if(event.code==='Digit5'||event.code==='KeyW'||event.code==='Digit4'){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat&&event.code==='Digit5')window.sdmg641Wallet?.deposit();return;
  }
  if(!playCodes.has(event.code)||!window.sdmg641Wallet?.canPlay()){
    event.stopImmediatePropagation();
    if(!event.ctrlKey&&!event.metaKey)event.preventDefault();
  }
},true);

document.querySelectorAll('[data-code]:not([data-code="Digit3"])').forEach(button => {
  button.addEventListener('click', () => {
    if (window.__arcadeGame.loaded && window.sdmg641Wallet?.canPlay()) pulseKey(button.dataset.code, button.dataset.key);
  });
});
retry.addEventListener('click', () => location.reload());

function fail(error) {
  window.__arcadeGame.loaded = false;
  loading.textContent = '游戏加载失败，请重新加载。';
  retry.hidden = false;
  console.error(error);
}

async function loadGame() {
  const wasmBinary=await ArcadeCoreCache.compile('./core.bin?v=sdmg641-2','3a3fe8ec4a77b3b52f2924343ba09dc4d6ced2938a5953080b2533a72d42b84d',{cacheBytes:true});
  window.Module = { arcadeRenderSize:ArcadePower.renderSize,
    canvas,
    instantiateWasm(imports, receiveInstance) {
      ArcadeCoreCache.instantiate(wasmBinary, imports)
        .then(({ instance, module }) => receiveInstance(instance, module))
        .catch(fail);
      return {};
    },
    onSdmg641Frame(ptr,len,count){Module.ramPtr=ptr;Module.ramLength=len;window.sdmg641Native?.frame(count);},
    noInitialRun: true,
    onAbort: fail,
    async onRuntimeInitialized() {
      Module.FS=FS;Module.callMain=callMain;
      try {
        loading.textContent = '正在读取游戏…';
        const bytes = await PairRomCache.load('sdmg2641c','b935698155c6ce632d7498bb06cb4be461740943a54b0127b58255d1cfcc68f0');
        Module.FS.writeFile('/sdmg2641c.zip', bytes);
        const exitCode = Module.callMain([
          'sdmg2641c', '-rompath', '/', '-window', '-resolution', ArcadePower.resolution,
          '-video', 'soft', '-skip_gameinfo', '-noplugins', '-keyboardprovider', 'sdl', ...ArcadePower.arguments(),
        ]);
        if (exitCode) throw new Error('MAME exited with code ' + exitCode);
        window.__arcadeGame.loaded = true;
        ArcadePower.start({module:Module,game:window.__arcadeGame,isBusy:()=>activeKeys.size>0});
        loading.textContent = '';
        canvas.focus();
      } catch (error) {
        fail(error);
      }
    },
  };
  const script = document.createElement('script');
  script.src = './core.js?v=sdmg641-2' + (window.MahjongRepairFresh ? '&repair=' + Date.now() : '');
  script.onerror = fail;
  document.head.append(script);
}

loadGame().catch(fail);




// Fit the original frame after measuring the controls, without stretching it.
(() => {
  const main = document.querySelector('main');
  const screen = document.querySelector('.game-screen');
  let pending = false;
  const fit = () => {
    pending = false;
    if (innerWidth < 700 || matchMedia('(pointer: coarse)').matches || innerHeight <= 600) { screen.style.width = ''; return; }
    const styles = getComputedStyle(main);
    const others = [...main.children].filter(el => el !== screen && getComputedStyle(el).display !== 'none');
    const reserved = others.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0)
      + parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom)
      + others.length * parseFloat(styles.rowGap);
    const width = main.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
    screen.style.width = Math.min(width, Math.max(140, innerHeight - reserved - 2) * 4 / 3) + 'px';
  };
  const schedule = () => { if (!pending) { pending = true; requestAnimationFrame(fit); } };
  const observer = new ResizeObserver(schedule);
  for (const el of main.children) if (el !== screen) observer.observe(el);
  window.addEventListener('resize', schedule);
  schedule();
})();
