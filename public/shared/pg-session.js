(() => {
  'use strict';
  const name = 'ggemu-automatic-coin-game';
  // Queue behind the current wallet. Never steal the browser lock during a debit.
  window.requestPgSession = (start, finish) => {
    const notice = document.getElementById('notice');
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : null;
    let leaving = false;
    let pending;
    window.addEventListener('pagehide', () => {
      leaving = true;
      pending?.abort();
      channel?.close();
    });

    async function acquired(lock) {
      if (leaving) return;
      if (!lock) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '强制进入（旧页余币作废）';
        button.style.pointerEvents = 'auto';
        notice.replaceChildren(button);
        button.onclick = async () => {
          if (pending || leaving) return;
          pending = new AbortController();
          button.disabled = true;
          button.textContent = '正在关闭旧页面…';
          const timer = setTimeout(() => pending?.abort(), 30000);
          const retry = setInterval(() => {
            if (!pending || leaving) { clearInterval(retry); return; }
            channel?.postMessage('finish');
          }, 750);
          try {
            const queued = navigator.locks.request(name, { signal: pending.signal }, acquired);
            channel?.postMessage('finish');
            await queued;
          } catch (error) {
            if (!leaving) {
              button.disabled = false;
              button.textContent = '旧页未响应，点此重试';
            }
          } finally {
            clearInterval(retry);
            clearTimeout(timer);
            pending = null;
          }
        };
        return;
      }
      pending = null;
      notice.textContent = '';
      let switching = false;
      if (channel) channel.onmessage = async event => {
        if (event.data !== 'finish' || switching || leaving) return;
        switching = true;
        try {
          if (!await finish()) { switching = false; return; }
          if (!leaving) location.replace('/zh-CN/mahjong');
        } catch (error) {
          notice.textContent = error.message;
          switching = false;
        }
      };
      try { await start(lock); }
      finally { channel?.close(); }
    }
    return navigator.locks.request(name, { ifAvailable: true }, acquired);
  };
})();
