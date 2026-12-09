const canvas = document.querySelector('#canvas');
const loading = document.querySelector('#loading-status');
const retry = document.querySelector('#start');
const paidCoin = document.querySelector('#paid-coin');
const activeKeys = new Map();

function pulseKey(code, key, single=false) {
  if(code==='Digit3'&&!single)return;
  if(code==='Digit1'&&!single){void window.MahjongChallenge?.startAtLimit(pulseKey);return;}
  if(window.__arcadeGame.paused)return;
  if(window.tenkaiSessionClosing&&(code==='Digit3'||(code==='Digit1'&&!window.tenkaiNative?.read()?.bet)))return;
  canvas.focus();
  if(code==='Digit1'){window.tenkaiRoundExit?.start();}
  const options = { code, key, location:code.endsWith('Right')?2:code.endsWith('Left')?1:0, bubbles: true, cancelable: true };
  window.__arcadeGame.lastInput=performance.now();
  if (activeKeys.has(code)) clearTimeout(activeKeys.get(code));
  else canvas.dispatchEvent(new KeyboardEvent('keydown', options));
  const pressedFrame=window.tenkaiNative?.frameCount;
  function release(){
    if((code==='Digit3'||code==='Digit1') && !document.hidden && !window.__arcadeGame.paused && window.tenkaiNative.frameCount-pressedFrame<3){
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
  if(event.code==='Digit3'||event.code==='Digit1'){event.preventDefault();event.stopImmediatePropagation();if(event.code==='Digit1'&&!event.repeat&&window.tenkaiWallet?.canPlay())pulseKey(event.code,'1');return;}
  if(playCodes.has(event.code))window.__arcadeGame.lastInput=performance.now();
  if(event.code==='Digit5'||event.code==='KeyW'||event.code==='Digit4'){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat&&event.code==='Digit5')window.tenkaiWallet?.deposit();return;
  }
  if(!playCodes.has(event.code)||!window.tenkaiWallet?.canPlay()){
    event.stopImmediatePropagation();
    if(!event.ctrlKey&&!event.metaKey)event.preventDefault();
  }
},true);

document.querySelectorAll('[data-code]').forEach(button => {
  button.addEventListener('click', () => {
    if (window.__arcadeGame.loaded && window.tenkaiWallet?.canPlay()) pulseKey(button.dataset.code, button.dataset.key);
  });
});
retry.addEventListener('click', () => location.reload());

function fail(error) {
  window.__arcadeGame.loaded = false;
  loading.textContent = '游戏加载失败，请重新加载。';
  retry.hidden = false;
  console.error(error);
}

 async function loadRom(){
  for(let attempt=0;attempt<2;attempt++){
   const response=await fetch('/api/arcade-rom?game=tenkaibb',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'X-ROM-Game':'tenkaibb'}});
   if(!response.ok)throw Error('游戏资源授权失败');
   const ticket=await response.json();if(typeof ticket.url!=='string')throw Error('游戏资源凭证无效');
   const url=new URL(ticket.url,location.href);if(url.origin!==location.origin||url.pathname!=='/api/arcade-rom'||url.searchParams.get('game')!=='tenkaibb')throw Error('游戏资源凭证来源无效');
   const result=await fetch(url.pathname+url.search,{credentials:'same-origin',cache:'no-store'});
   if(result.status===403&&attempt===0)continue;
   if(!result.ok)throw Error('游戏资源加载失败');
   const bytes=new Uint8Array(await result.arrayBuffer());if(bytes.length<4||bytes[0]!==80||bytes[1]!==75)throw Error('游戏资源响应无效');return bytes;
  }
 }

async function loadGame() {
  const [wasmBinary, romBytes] = await Promise.all([
    ArcadeCoreCache.compile('./core.bin?v=72557fa3cf1a','72557fa3cf1a22fccc7644e5e658679993c8f4f54c4785129d35596bebc4828d'),
    loadRom(),
  ]);
  window.Module = { arcadeRenderSize:ArcadePower.renderSize,
    canvas,
    instantiateWasm(imports, receiveInstance) {
      ArcadeCoreCache.instantiate(wasmBinary, imports)
        .then(({ instance, module }) => receiveInstance(instance, module))
        .catch(fail);
      return {};
    },
    onTenkaiFrame(ptr,len,count,out,romPtr,romLen){Module.ramPtr=ptr;Module.ramLength=len;Module.romPtr=romPtr;Module.romLength=romLen;window.tenkaiModes?.attach(romPtr,romLen);window.tenkaiNative?.frame(count,out);},
    noInitialRun: true,
    onAbort: fail,
    async onRuntimeInitialized() {
      Module.FS=FS;Module.callMain=callMain;
      try {
        Module.FS.writeFile('/tenkaibb.zip', romBytes);
        Module.FS.mkdirTree('/cfg');Module.FS.writeFile('/cfg/tenkaibb.cfg','<?xml version="1.0"?><mameconfig version="10"><system name="tenkaibb"><input><port tag=":DSW0" type="DIPSWITCH" mask="192" defvalue="64" value="0" /><port tag=":DSW3" type="DIPSWITCH" mask="1" defvalue="0" value="0" /><port tag=":DSW3" type="DIPSWITCH" mask="2" defvalue="0" value="0" /></input></system></mameconfig>');
        const exitCode = Module.callMain([
          'tenkaibb', '-rompath', '/', '-window', '-resolution', ArcadePower.resolution,
          '-video', 'soft', '-skip_gameinfo', '-noplugins', '-keyboardprovider', 'sdl', ...ArcadePower.arguments(),
        ]);
        if (exitCode) throw new Error('MAME exited with code ' + exitCode);
        window.__arcadeGame.loaded = true;
        ArcadePower.start({module:Module,game:window.__arcadeGame,isBusy:()=>activeKeys.size>0||(!window.MahjongSave?.paused&&!!window.tenkaiWallet?.state().busy)});
        loading.textContent = '';
        canvas.focus();
      } catch (error) {
        fail(error);
      }
    },
  };
  const script = document.createElement('script');
  script.src = './core.js?v=72557fa3cf1a' + (window.MahjongRepairFresh ? '&repair=' + Date.now() : '');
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
