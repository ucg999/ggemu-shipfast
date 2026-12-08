(() => {
  const dialog = document.querySelector('#ranks');
  const status = document.querySelector('#rank-status');
  const rows = document.querySelector('#rank-rows');
  let selected = 'payout';
  let request = 0;
  let cached = null;

  async function show(tab, refresh = true) {
    selected = tab;
    const current = ++request;
    dialog.querySelectorAll('[data-rank]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.rank === selected));
      button.setAttribute('aria-selected', String(button.dataset.rank === selected));
    });
    rows.replaceChildren();
    document.querySelector('#rank-podium').replaceChildren();
    status.textContent = '正在读取…';

    try {
      let data = cached;
      if (refresh || !data) {
        const results = await Promise.all(['payout', 'times'].map(async kind => {
          const response = await fetch('/api/raiden?game=wlcc&' + kind + '=1', {cache:'no-store'});
          if (!response.ok) throw Error('排行榜暂时无法读取');
          return response.json();
        }));
        data = {payouts:results[0].payouts, times:results[1].times};
      }
      if (current !== request) return;
      cached = data;
      const times = tab === 'payout' ? data.payouts : data.times;
      if (current !== request) return;
      renderArcadePodium(document.querySelector('#rank-podium'), times, entry => tab === 'payout' ? entry.value + ' 游戏币' : Math.floor(entry.value / 60000) + ' 分钟');
      times.forEach((entry, index) => {
        if (index < 3) return;
        const item = document.createElement('li');
        item.className = 'rank-player-row';
        for (const [style, value] of [
          ['rank-number', String(index + 1).padStart(2, '0')],
          ['rank-monogram', Array.from(entry.name || '游')[0]],
          ['rank-player-name', entry.name],
          ['rank-player-value', tab === 'payout' ? entry.value + ' 游戏币' : Math.floor(entry.value / 60000) + ' 分钟'],
        ]) {
          const cell = document.createElement('span');
          cell.className = style;
          cell.textContent = value;
          item.append(cell);
        }
        rows.append(item);
      });
      status.textContent = times.length ? '' : '暂无成绩';
    } catch {
      if (current === request) status.textContent = '排行榜暂时无法读取';
    }
  }

  document.querySelector('#refresh-ranks').onclick = () => void show(selected);

  document.querySelector('#open-ranks').onclick = () => {
    dialog.showModal();
    void show(selected);
  };
  dialog.querySelectorAll('[data-rank]').forEach(button => {
    button.onclick = () => void show(button.dataset.rank, false);
  });

  let elapsedMs = 0;
  let last = performance.now();
  function recordTime() {
    const now = performance.now();
    if (window.__arcadeGame?.loaded && !window.__arcadeGame.paused && !document.hidden && !dialog.open) {
      elapsedMs += Math.min(now - last, 1500);
    }
    last = now;
  }
  setInterval(recordTime, 1000);
  function submitTime() {
    if (elapsedMs < 1000) return;
    const guest = localStorage.getItem('raiden-web-guest');
    fetch('/api/raiden?game=wlcc', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'time', guest, device: sessionDevice, elapsedMs: Math.floor(elapsedMs), score: 0 }),
    }).catch(() => {});
  }
  const sessionDevice = crypto.randomUUID();
  setInterval(submitTime, 60000);
  window.addEventListener('pagehide', submitTime);
})();
