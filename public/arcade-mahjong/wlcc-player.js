const cumulativeWins=window.wlccWins=window.createArcadeWins('wlcc');
const canvas = document.querySelector('#canvas');
const loading = document.querySelector('#loading-status');
const retry = document.querySelector('#start');
const paidCoin = document.querySelector('#paid-coin');
const activeKeys = new Map();

function pulseKey(code, key) {
  if(window.__arcadeGame.paused)return;
  canvas.focus();
  const options = { code, key, bubbles: true, cancelable: true };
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
  pulsePaidCoin() {
    pulseKey('Digit5', '5');
  },
};

function requestCoin() {
  if (window.__arcadeGame.loaded) void window.requestRaidenCoin();
}

window.addEventListener('keydown', event => {
  if (event.code !== 'Digit5' || !event.isTrusted) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) requestCoin();
}, true);

paidCoin.addEventListener('click', requestCoin);
document.querySelectorAll('[data-code]:not([data-code="AltLeft"])').forEach(button => {
  button.addEventListener('click', () => {
    if (window.__arcadeGame.loaded) pulseKey(button.dataset.code, button.dataset.key);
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
  const wasmBinary=await ArcadeCoreCache.compile('./wlcc-wins-core.bin','b07fb87016e4b7983b0e888baa64426b7085a2062edee636cd2ce676b31e28aa');
  window.Module = { arcadeRenderSize:ArcadePower.renderSize,
    canvas,
    instantiateWasm(imports, receiveInstance) {
      ArcadeCoreCache.instantiate(wasmBinary, imports)
        .then(({ instance, module }) => receiveInstance(instance, module))
        .catch(fail);
      return {};
    },
    onWlccFrame(credit, inserted) {
      window.UcgCoinTrial?.wlccCredit(credit);
      window.__arcadeGame.rankCredit=credit;
      cumulativeWins.sample({credit,inserted,owner:window.wlccRankOwner?.()});
    },
    onWlccCounters(inserted, paidOut) {
      window.dispatchEvent(new CustomEvent("wlcc-counters", { detail: { inserted, paidOut } }));
    },
    noInitialRun: true,
    onAbort: fail,
    async onRuntimeInitialized() {
      try {
        loading.textContent = '正在下载游戏…';
        const rom = await fetch('./verified/wlcc.zip');
        if (!rom.ok) throw new Error('ROM download failed');
        Module.FS.writeFile('/wlcc.zip', new Uint8Array(await rom.arrayBuffer()));
        const settings = await fetch('./wlcc-default-98.nv');
        if (!settings.ok) throw new Error('Default settings download failed');
        const nvram = new Uint8Array(await settings.arrayBuffer());
        if (nvram.length !== 16384) throw new Error('Invalid default settings');
        Module.FS.mkdirTree('/nvram/wlcc');
        Module.FS.writeFile('/nvram/wlcc/nvram', nvram);
        const exitCode = Module.callMain([
          'wlcc', '-rompath', '/', '-nvram_directory', '/nvram', '-window', '-resolution', ArcadePower.resolution,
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
  script.src = './wlcc-wins-core.js';
  script.onerror = fail;
  document.head.append(script);
}

loadGame().catch(fail);


bindArcadeHoldBet(document.querySelector('[data-code="AltLeft"]'),()=>pulseKey('AltLeft','Alt'),()=>window.__arcadeGame.loaded&&!window.__arcadeGame.paused);
