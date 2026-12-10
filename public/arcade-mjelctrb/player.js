const canvas = document.querySelector('#canvas');
const loading = document.querySelector('#loading-status');
const retry = document.querySelector('#start');
const paidCoin = document.querySelector('#paid-coin');
const activeKeys = new Map();

function pulseKey(code, key, single=false) {
  if(code==='Digit3'&&!single)return;
  if(code==='Digit1'&&!single){void window.MahjongChallenge?.startAtLimit(pulseKey);return;}
  if(window.__arcadeGame.paused)return;
  if(window.mjelctSessionClosing&&(code==='Digit3'||(code==='Digit1'&&!window.mjelctNative?.read()?.bet)))return;
  canvas.focus();
  if(code==='Digit1'){window.mjelctRoundExit?.start();}
  const options = { code, key, location:code.endsWith('Right')?2:code.endsWith('Left')?1:0, bubbles: true, cancelable: true };
  window.__arcadeGame.lastInput=performance.now();
  if (activeKeys.has(code)) clearTimeout(activeKeys.get(code));
  else canvas.dispatchEvent(new KeyboardEvent('keydown', options));
  const pressedFrame=window.mjelctNative?.frameCount;
  function release(){
    if((code==='Digit3'||code==='Digit1') && !document.hidden && !window.__arcadeGame.paused && window.mjelctNative.frameCount-pressedFrame<3){
      activeKeys.set(code,setTimeout(release,20));return;
    }
    canvas.dispatchEvent(new KeyboardEvent('keyup', options));
    activeKeys.delete(code);
  }
  activeKeys.set(code,setTimeout(release,120));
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
  if(event.code==='Digit3'||event.code==='Digit1'){event.preventDefault();event.stopImmediatePropagation();if(event.code==='Digit1'&&!event.repeat&&window.mjelctWallet?.canPlay())pulseKey(event.code,'1');return;}
  if(playCodes.has(event.code))window.__arcadeGame.lastInput=performance.now();
  if(event.code==='Digit5'||event.code==='KeyW'||event.code==='Digit4'){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat&&event.code==='Digit5')window.mjelctWallet?.deposit();return;
  }
  if(!playCodes.has(event.code)||!window.mjelctWallet?.canPlay()){
    event.stopImmediatePropagation();
    if(!event.ctrlKey&&!event.metaKey)event.preventDefault();
  }
},true);

document.querySelectorAll('[data-code]').forEach(button => {
  button.addEventListener('click', () => {
    if (window.__arcadeGame.loaded && window.mjelctWallet?.canPlay()) pulseKey(button.dataset.code, button.dataset.key);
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
  const wasmBinary=await ArcadeCoreCache.compile('./core.bin?v=a1799507ae20','a1799507ae2008424e078506c5886285a7982a3e18fb55e73421c6af76294a72');
  window.Module = { arcadeRenderSize:ArcadePower.renderSize,
    canvas,
    instantiateWasm(imports, receiveInstance) {
      ArcadeCoreCache.instantiate(wasmBinary, imports)
        .then(({ instance, module }) => receiveInstance(instance, module))
        .catch(fail);
      return {};
    },
    onMjelctFrame(ptr,len,count,out,workPtr,workLen){Module.ramPtr=ptr;Module.ramLength=len;Module.workPtr=workPtr;Module.workLength=workLen;window.mjelctNative?.frame(count,out);},
    noInitialRun: true,
    onAbort: fail,
    async onRuntimeInitialized() {
      Module.FS=FS;Module.callMain=callMain;
      try {
        loading.textContent = '正在下载游戏…';
        const rom = await fetch('./mjelctrb.zip?v=c1d22f63358a');
        if (!rom.ok) throw new Error('ROM download failed');
        Module.FS.writeFile('/mjelctrb.zip', new Uint8Array(await rom.arrayBuffer()));
        Module.FS.mkdir('/cfg');Module.FS.writeFile('/cfg/mjelctrb.cfg','<?xml version="1.0"?><mameconfig version="10"><system name="mjelctrb"><input><port tag=":DSW1" type="DIPSWITCH" mask="48" defvalue="48" value="16" /></input></system></mameconfig>');
        const exitCode = Module.callMain([
          'mjelctrb', '-rompath', '/', '-window', '-resolution', ArcadePower.resolution,
          '-video', 'soft', '-skip_gameinfo', '-noplugins', '-keyboardprovider', 'sdl', ...ArcadePower.arguments(),
        ]);
        if (exitCode) throw new Error('MAME exited with code ' + exitCode);
        window.__arcadeGame.loaded = true;
        ArcadePower.start({module:Module,game:window.__arcadeGame,isBusy:()=>activeKeys.size>0||(!window.MahjongSave?.paused&&!!window.mjelctWallet?.state().busy)});
        loading.textContent = '';
        canvas.focus();
      } catch (error) {
        fail(error);
      }
    },
  };
  const script = document.createElement('script');
  script.src = './core.js?v=a1799507ae20' + (window.MahjongRepairFresh ? '&repair=' + Date.now() : '');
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
