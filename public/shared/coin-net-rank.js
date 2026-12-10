(() => {
  'use strict';
  const game = document.currentScript.dataset.game;
  const single = game === 'coin-ougonhai' || game === 'coin-sdmg2p';
  const prefix = 'coin-net-receipt:' + game + ':';
  let uploading;

  function flush() {
    if (uploading) return uploading;
    uploading = (async () => {
      for (const key of Object.keys(localStorage).filter(key => key.startsWith(prefix))) {
        const body = localStorage.getItem(key);
        if (!body) continue;
        const response = await fetch('/api/coin-net-rankings', {
          method: 'POST', credentials: 'same-origin', keepalive: true,
          headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(8000),
        });
        if (response.ok) localStorage.removeItem(key);
        else if (response.status !== 409) break;
      }
    })().catch(() => {}).finally(() => { uploading = null; });
    return uploading;
  }
  window.CoinNetRank = {
    record(expectedMember, sessionId, invested, returned, settledProfit=false) {
      if (!expectedMember || !sessionId || !Number.isSafeInteger(invested) || invested < 0 || !Number.isSafeInteger(returned) || returned < 0 || (single ? returned === 0 : invested === returned)) return;
      try {
        localStorage.setItem(prefix + sessionId, JSON.stringify({ game, expectedMember, sessionId, invested, returned, settledProfit }));
        void flush();
      } catch { /* Wallet settlement must still finish when browser storage is full. */ }
    },
  };
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'coin-net-title');
  dialog.style.cssText = 'width:min(90vw,24rem);max-height:75vh;padding:1rem;border-radius:12px';
  dialog.innerHTML = '<h2 id="coin-net-title">排行榜</h2><p role="status"></p><ol></ol><form method="dialog"><button>关闭</button></form>';
  if (single) dialog.querySelector('h2').textContent = '单次最高退币前十';
  document.body.append(dialog);
  const status = dialog.querySelector('p'), list = dialog.querySelector('ol');
  let generation = 0;
  document.getElementById('coin-net-open').addEventListener('click', async () => {
    const current = ++generation;
    dialog.showModal();
    list.replaceChildren();
    status.textContent = '正在读取…';
    try {
      await flush();
      const response = await fetch('/api/coin-net-rankings?game=' + game, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error();
      const { rankings } = await response.json();
      if (current !== generation) return;
      status.textContent = rankings.length ? '' : single ? '暂无退币记录' : '暂无排行记录';
      for (const row of rankings) {
        const item = document.createElement('li');
        item.textContent = row.name + ' · ' + row.net.toLocaleString('zh-CN') + ' 币';
        list.append(item);
      }
    } catch { if (current === generation) status.textContent = '排行榜暂时无法读取'; }
  });
  window.addEventListener('online', flush);
  void flush();
})();
