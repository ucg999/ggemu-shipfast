const canvas = document.querySelector('#canvas');
const loading = document.querySelector('#loading-status');
const retry = document.querySelector('#start');
const paidCoin = document.querySelector('#paid-coin');
const activeKeys = new Map();

let startingHand=false;
async function startHand(){
 const challenge=window.MahjongChallenge, native=window.ougonNative;
 if(startingHand||!challenge||challenge.blocked()||!window.ougonWallet?.canPlay())return;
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
  if(window.ougonSessionClosing&&(code==='Digit3'||(code==='Digit1'&&!window.ougonNative?.read()?.bet)))return;
  canvas.focus();
  if(code==='Digit1'){window.ougonRoundExit?.start();}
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
  if(event.code==='Digit1'&&window.ougonWallet?.canPlay()){window.ougonRoundExit?.start();}
  if(playCodes.has(event.code))window.__arcadeGame.lastInput=performance.now();
  if(event.code==='Digit5'||event.code==='KeyW'||event.code==='Digit4'){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat&&event.code==='Digit5')window.ougonWallet?.deposit();return;
  }
  if(!playCodes.has(event.code)||!window.ougonWallet?.canPlay()){
    event.stopImmediatePropagation();
    if(!event.ctrlKey&&!event.metaKey)event.preventDefault();
  }
},true);

document.querySelectorAll('[data-code]:not([data-code="Digit3"])').forEach(button => {
  button.addEventListener('click', () => {
    if (window.__arcadeGame.loaded && window.ougonWallet?.canPlay()) pulseKey(button.dataset.code, button.dataset.key);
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
  const wasmBinary=await ArcadeCoreCache.compile('./core.bin?v=reach-1','5b400ba5160e4670c7290dfa648590c71cdb1b9023e53edc753cf5ed35900632',{cacheBytes:true});
  window.Module = { arcadeRenderSize:ArcadePower.renderSize,
    canvas,
    instantiateWasm(imports, receiveInstance) {
      ArcadeCoreCache.instantiate(wasmBinary, imports)
        .then(({ instance, module }) => receiveInstance(instance, module))
        .catch(fail);
      return {};
    },
    onOugonFrame(ptr,len){Module.ramPtr=ptr;Module.ramLength=len;window.ougonNative?.frame();window.checkOugonWinChoice?.();},
    noInitialRun: true,
    onAbort: fail,
    async onRuntimeInitialized() {
      Module.FS=FS;Module.callMain=callMain;
      try {
        loading.textContent = '正在读取游戏…';
        const bytes = await PairRomCache.load('ougonhaib1','f3ee8ad7fa07035af630a72c39fc9ecba7b8dfaf682935cdd2b4e82aeb06616e');
        Module.FS.writeFile('/ougonhaib1.zip', bytes);
        Module.FS.mkdir('/cfg');Module.FS.writeFile('/cfg/ougonhaib1.cfg','<?xml version="1.0"?><mameconfig version="10"><system name="ougonhaib1"><input><port tag=":DSW0" type="DIPSWITCH" mask="15" defvalue="7" value="15" /><port tag=":DSW1" type="DIPSWITCH" mask="112" defvalue="64" value="80" /><port tag=":DSW1" type="DIPSWITCH" mask="128" defvalue="0" value="128" /><port tag=":DSW2" type="DIPSWITCH" mask="128" defvalue="128" value="0" /><port tag=":DSW2" type="DIPSWITCH" mask="16" defvalue="0" value="0" /><port tag=":DSW3" type="DIPSWITCH" mask="16" defvalue="16" value="0" /></input></system></mameconfig>');
        const exitCode = Module.callMain([
          'ougonhaib1', '-rompath', '/', '-window', '-resolution', ArcadePower.resolution,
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
  script.src = './core.js?v=reach-1' + (window.MahjongRepairFresh ? '&repair=' + Date.now() : '');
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
