(() => {
  'use strict';
  const dir = location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1);
  const allowed = ['/arcade-ougonhai/', '/arcade-sdmg2641c/', '/arcade-mjelctrb/', '/arcade-tenkaibb/'];
  if (!allowed.includes(dir)) return;
  const key = 'mahjong-repair:' + dir;
  let fresh = false;
  try { fresh = Date.now() - Number(sessionStorage.getItem(key) || 0) < 120000; sessionStorage.removeItem(key); } catch {}
  const attemptKey = key + ':attempt';
  let attempt = 0;
  try { attempt = fresh ? Number(sessionStorage.getItem(attemptKey) || 1) : 0; if (!fresh) sessionStorage.removeItem(attemptKey); } catch {}
  window.MahjongRepairFresh = fresh;
  if (fresh) {
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
      return originalFetch(input, url.origin === location.origin && url.pathname.startsWith(dir) ? { ...options, cache: 'reload' } : options);
    };
  }
  function mount() {
    const button = document.getElementById('repair-game');
    if (!button) return;
    let working = false;
    let retryTimer;
    const walletState = () => {
      const config = window.MahjongGameConfig;
      return (config ? window[config.wallet] : dir.includes('sdmg') ? window.sdmg641Wallet : window.ougonWallet)?.state?.();
    };
    if (fresh) {
      const started = Date.now();
      retryTimer = setInterval(() => {
        const state = walletState();
        if (window.__arcadeGame?.loaded) {
          clearInterval(retryTimer); try { sessionStorage.removeItem(attemptKey); } catch {}; button.textContent = '修复重进'; return;
        }
        button.textContent = '修复加载 ' + attempt + '/3';
        if (Date.now() - started < 120000 || state?.busy || window.MahjongSave?.restoring) return;
        clearInterval(retryTimer);
        if (attempt >= 3 || state?.invested > 0) { button.textContent = '修复重进'; return; }
        try {
          sessionStorage.setItem(attemptKey, String(attempt + 1));
          sessionStorage.setItem(key, String(Date.now()));
        } catch { button.textContent = '修复重进'; return; }
        const url = new URL(location.href); url.searchParams.set('repair', String(Date.now())); location.replace(url.href);
      }, 1000);
    }
    button.addEventListener('click', async () => {
      if (working) return;
      const config = window.MahjongGameConfig;
      const wallet = config ? window[config.wallet] : dir.includes('sdmg') ? window.sdmg641Wallet : window.ougonWallet;
      const state = wallet?.state?.();
      if (state?.busy || window.MahjongSave?.restoring) { alert('正在处理游戏记录，请稍后再点修复。'); return; }
      if (state?.ready && state.invested > 0 && !window.MahjongSave?.paused) {
        alert('当前牌局仍可继续，请先保存暂停或完成退币，再修复重进。'); return;
      }
      clearInterval(retryTimer);
      working = true; button.disabled = true; button.textContent = '正在修复…';
      try {
        if ((dir === '/arcade-ougonhai/' || dir === '/arcade-sdmg2641c/') && state?.ready && window.__arcadeGame?.loaded) {
          if (window.MahjongSave?.paused) {
            document.getElementById('challenge-resume').click();
            working = false; button.disabled = false; button.textContent = '修复重进';
          } else location.reload();
          return;
        }
        const reuseMachine = dir === '/arcade-mjelctrb/' || dir === '/arcade-tenkaibb/';
        if (reuseMachine && state?.ready && window.__arcadeGame?.loaded) {
          if (window.MahjongSave?.paused) {
            document.getElementById('challenge-resume').click();
            working = false; button.disabled = false; button.textContent = '修复重进';
            return;
          }
          const machine = window[config.native];
          const firstFrame = machine.frameCount;
          try {
            window.pulseKey('F3', 'F3');
            await new Promise((resolve, reject) => {
              const started = performance.now();
              function check() {
                if (machine.frameCount >= firstFrame + 90 && machine.read()) return resolve();
                if (performance.now() - started >= 8000) return reject(Error('游戏未响应'));
                setTimeout(check, 50);
              }
              check();
            });
            working = false; button.disabled = false; button.textContent = '修复重进';
            document.getElementById('canvas')?.focus();
            return;
          } catch { /* Fall back to reloading assets if the running machine cannot restart. */ }
        }
        // Refresh only executable/style resources; never erase wallet or saved-game databases.
        const urls = new Set([...document.querySelectorAll('script[src],script[data-member-src],link[rel="stylesheet"]')].map(el => el.getAttribute('src') || el.getAttribute('data-member-src') || el.getAttribute('href')).filter(Boolean));
        await Promise.all([...urls].map(async value => {
          const url = new URL(value, location.href);
          if (url.origin !== location.origin) return;
          const response = await fetch(url, { cache: 'reload', signal: AbortSignal.timeout(15000) });
          if (!response.ok) throw Error('资源暂时无法下载');
          await response.arrayBuffer();
        }));
        sessionStorage.setItem(attemptKey, '1');
        sessionStorage.setItem(key, String(Date.now()));
        const url = new URL(location.href); url.searchParams.set('repair', String(Date.now()));
        location.replace(url.href);
      } catch {
        working = false; button.disabled = false; button.textContent = '修复重进';
        alert('网络暂时不可用，未清除任何游戏数据。请联网后再次点击修复。');
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true }); else mount();
})();
