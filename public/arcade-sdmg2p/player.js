const canvas = document.querySelector('#canvas');
const loading = document.querySelector('#loading-status');
const retry = document.querySelector('#start');
const paidCoin = document.querySelector('#paid-coin');
const activeKeys = new Map();

function pulseKey(code, key) {
  if(window.__arcadeGame.paused)return;
  if(window.sdmg2pSessionClosing&&(code==='Digit3'||(code==='Digit1'&&!window.sdmg2pNative?.read()?.bet)))return;
  canvas.focus();
  const options = { code, key, location:code.endsWith('Right')?2:code.endsWith('Left')?1:0, bubbles: true, cancelable: true };
  window.__arcadeGame.lastInput=performance.now();
  if (activeKeys.has(code)) clearTimeout(activeKeys.get(code));
  else canvas.dispatchEvent(new KeyboardEvent('keydown', options));
  activeKeys.set(code, setTimeout(() => {
    canvas.dispatchEvent(new KeyboardEvent('keyup', options));
    activeKeys.delete(code);
  }, 180));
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
  if(playCodes.has(event.code))window.__arcadeGame.lastInput=performance.now();
  if(event.code==='Digit5'||event.code==='KeyW'||event.code==='Digit4'){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat){if(event.code==='Digit5')window.sdmg2pWallet?.deposit();else window.sdmg2pWallet?.cashout();}return;
  }
  if(!playCodes.has(event.code)||!window.sdmg2pWallet?.canPlay()){
    event.stopImmediatePropagation();
    if(!event.ctrlKey&&!event.metaKey)event.preventDefault();
  }
},true);

document.querySelectorAll('[data-code]:not([data-code="Digit3"])').forEach(button => {
  button.addEventListener('click', () => {
    if (window.__arcadeGame.loaded && window.sdmg2pWallet?.canPlay()) pulseKey(button.dataset.code, button.dataset.key);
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
  const wasmBinary=await ArcadeCoreCache.compile('./core.bin?v=ordinary-reach-5-reward-1','5b9e3d534bb1f7f9565de7cfdaa0e3784a339b5b4197ae5025ef3f2234a988db');
  window.Module = { arcadeRenderSize:ArcadePower.renderSize,
    canvas,
    instantiateWasm(imports, receiveInstance) {
      ArcadeCoreCache.instantiate(wasmBinary, imports)
        .then(({ instance, module }) => receiveInstance(instance, module))
        .catch(fail);
      return {};
    },
    onSdmg2pFrame(ptr,len){Module.ramPtr=ptr;Module.ramLength=len;window.sdmg2pNative?.frame(ptr,len);},
    onSdmg2pPrepare(ptr,len,romPtr,romLength){window.sdmg2pChanceCycle?.prepare(ptr,len,romPtr,romLength);},
    noInitialRun: true,
    onAbort: fail,
    async onRuntimeInitialized() {
      Module.FS=FS;Module.callMain=callMain;
      try {
        loading.textContent = '正在下载游戏…';
        const rom = await fetch('./sdmg2p.zip?v=ordinary-reach-5-reward-1');
        if (!rom.ok) throw new Error('ROM download failed');
        Module.FS.writeFile('/sdmg2p.zip', new Uint8Array(await rom.arrayBuffer()));
        const settings = await fetch('./settings-max.bin?v=main-rate-83-1');
        if (!settings.ok) throw new Error('Game settings download failed');
        const seed = new Uint8Array(await settings.arrayBuffer());
        if (seed.length !== 16384) throw new Error('Invalid game settings');
        Module.FS.mkdir('/nvram');Module.FS.mkdir('/nvram/sdmg2p');
        Module.FS.writeFile('/nvram/sdmg2p/nvram', seed);
        Module.FS.mkdir('/cfg');Module.FS.writeFile('/cfg/sdmg2p.cfg','<?xml version="1.0"?><mameconfig version="10"><system name="sdmg2p"><input><port tag=":DSW2" type="DIPSWITCH" mask="1" defvalue="1" value="0" /></input></system></mameconfig>');
        const exitCode = Module.callMain([
          'sdmg2p', '-rompath', '/', '-nvram_directory', '/nvram', '-window', '-resolution', ArcadePower.resolution,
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
  script.src = './core.js?v=ordinary-reach-5-reward-1';
  script.onerror = fail;
  document.head.append(script);
}

window.sdmg2pPulse=(code,key)=>{pulseKey(code,key);return true;};
loadGame().catch(fail);


bindArcadeHoldBet(document.querySelector('[data-code="Digit3"]'),()=>pulseKey('Digit3','3'),()=>window.__arcadeGame.loaded&&!window.__arcadeGame.paused&&window.sdmg2pWallet?.canPlay());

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
