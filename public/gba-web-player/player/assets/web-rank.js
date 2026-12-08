function identity(key) {
  let value = localStorage.getItem(key);
  if (!/^[a-f0-9-]{36}$/.test(value || '')) {
    value = crypto.randomUUID();
    localStorage.setItem(key, value);
  }
  return value;
}

export async function recordGbaVisit(gameId) {
  const endpoint = '/api/raiden?game=' + encodeURIComponent(gameId);
  const visitIdentity = key => {
    try { return identity(key); } catch { return crypto.randomUUID(); }
  };
  const body = JSON.stringify({
    action: 'visit', requestId: crypto.randomUUID(),
    guest: visitIdentity('ucg999-gba-rank-guest'), device: visitIdentity('ucg999-gba-rank-device'),
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true,
      });
      if (response.status < 500) return;
    } catch {}
  }
}

export function bindWebRank(game, readSession, pauseGame) {
  const dialog = document.getElementById('web-rank');
  const trigger = document.querySelector('[data-action="rank"]');
  const sync = dialog.querySelector('[data-action="sync-rank"]');
  const status = dialog.querySelector('[role="status"]');
  const progress = dialog.querySelector('[data-rank-progress]');
  const list = dialog.querySelector('ol');
  const tabs = [...dialog.querySelectorAll('[data-board]')];
  const endpoint = '/api/raiden?game=' + encodeURIComponent(game.id) + '&ranking=1';
  const timeKey = 'ucg999-gba-rank-time:' + game.id;
  const defaultBoard = 'players';
  dialog.querySelector('[data-board="dex"]').hidden = !game.dexRanking;
  let elapsedMs = 0;
  try { elapsedMs = Math.min(3_600_000_000, Math.max(0, Number(localStorage.getItem(timeKey)) || 0)); } catch {}
  let previous = null;
  let lastSaved = elapsedMs;
  let board = defaultBoard;
  let caught = null;
  let ranks = null;
  let busy = false;
  let nextAutoSync = performance.now() + 60_000;
  let syncedCaught = 0;
  let syncedTime = 0;
  let resumeGame = () => {};
  let registration;

  function recordPlay() {
    if (registration) return;
    const send = async () => {
      const guest = identity('ucg999-gba-rank-guest');
      const device = identity('ucg999-gba-rank-device');
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({action: 'gba-played', guest, device}),
      });
      if (!response.ok) throw new Error('游玩记录暂时无法保存');
    };
    registration = send().catch(() => send()).catch(() => { registration = undefined; });
  }

  function persist() {
    localStorage.setItem(timeKey, String(Math.floor(elapsedMs)));
    lastSaved = elapsedMs;
  }

  function sample() {
    const now = performance.now();
    const blocked = document.hidden || dialog.open || document.querySelector('.save-dialog-backdrop:not([hidden]), .card-preview-backdrop, .combo-position-toolbar:not([hidden])');
    const frames = blocked ? null : readSession().frames;
    if (frames !== null && previous) {
      const delta = now - previous.now;
      const advanced = frames - previous.frames;
      if (delta > 0 && delta <= 2500 && advanced > 0 && advanced <= delta * .35 + 30) {
        elapsedMs = Math.min(3_600_000_000, elapsedMs + delta);
        if (elapsedMs - lastSaved >= 5000) try { persist(); } catch {}
      }
    }
    previous = frames === null ? null : { frames, now };
  }

  function formatTime(ms) {
    const seconds = Math.floor(ms / 1000);
    return `${Math.floor(seconds / 3600)}小时 ${Math.floor(seconds / 60) % 60}分 ${seconds % 60}秒`;
  }

  function render(message) {
    list.replaceChildren();
    const showingPlayers = board === 'players';
    list.setAttribute('aria-label', showingPlayers ? '游玩名单' : board === 'dex' ? '图鉴收集排名' : '游戏时间排名');
    const rows = ranks?.[board] || [];
    rows.forEach((row, index) => {
      const item = document.createElement('li');
      const name = document.createElement('span');
      const value = document.createElement('strong');
      if (showingPlayers) {
        name.textContent = row;
        item.append(name);
      } else {
        name.textContent = `${index + 1}. ${row.name}`;
        value.textContent = board === 'dex' ? `${row.value} 种` : formatTime(row.value);
        item.append(name, value);
      }
      list.append(item);
    });
    status.textContent = message || (rows.length ? '' : showingPlayers ? '暂无游玩记录' : '暂无上榜记录');
    progress.hidden = false;
    progress.textContent = showingPlayers ? (ranks ? `已记录 ${ranks.playerCount} 位玩家（含游客）${ranks.playerCount > rows.length ? `，显示 ${rows.length} 位` : ''}` : '') : board === 'dex'
      ? caught === null ? '进入存档并解锁图鉴后可同步' : `当前图鉴已收集 ${caught} 种`
      : `本机累计有效游玩 ${formatTime(elapsedMs)}`;
    sync.hidden = showingPlayers;
    sync.textContent = board === 'dex' ? '同步我的图鉴' : '同步我的时间';
    sync.disabled = busy;
  }

  async function request(submission) {
    if (busy) return;
    busy = true;
    if (dialog.open) render(submission ? '正在同步…' : '正在加载…');
    let message = '';
    try {
      await registration;
      const response = await fetch(endpoint, submission ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(submission),
      } : { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.dex) || !Array.isArray(data.time) || !Array.isArray(data.players)) throw new Error(data.error || '排行榜暂时无法读取');
      ranks = data;
      if (submission) {
        syncedCaught = Math.max(syncedCaught, submission.score);
        syncedTime = Math.max(syncedTime, submission.elapsedMs);
        message = '已同步';
      }
    } catch (error) {
      message = error instanceof TypeError ? '网络连接失败，请稍后重试' : error.message;
    } finally {
      busy = false;
      if (dialog.open) render(message);
    }
  }

  function submit(score, elapsed) {
    if (busy) return;
    try {
      if (elapsed) persist();
      void request({
        action: 'gba-rank', guest: identity('ucg999-gba-rank-guest'), device: identity('ucg999-gba-rank-device'),
        score, elapsedMs: elapsed,
      });
    } catch {
      if (dialog.open) {
        render('浏览器存储暂不可用，请稍后重试');
        if (!ranks) void request();
      }
    }
  }

  function syncProgress() {
    const score = caught > syncedCaught ? caught : 0;
    const time = Math.floor(elapsedMs);
    const elapsed = time >= 1000 && time > syncedTime ? time : 0;
    if (score || elapsed) submit(score, elapsed);
    else if (dialog.open) void request();
  }

  tabs.forEach(tab => tab.addEventListener('click', () => {
    board = tab.dataset.board;
    tabs.forEach(button => button.setAttribute('aria-pressed', String(button === tab)));
    render(busy ? '正在加载…' : '');
  }));
  trigger.addEventListener('click', () => {
    sample();
    caught = readSession().caught;
    resumeGame = pauseGame();
    dialog.showModal();
    tabs.find(tab => tab.dataset.board === defaultBoard).click();
    recordPlay();
    syncProgress();
  });
  dialog.addEventListener('close', () => {
    previous = null;
    resumeGame();
    trigger.focus();
  });
  sync.addEventListener('click', () => {
    if (board === 'dex' && !caught) return render('请进入游戏并取得图鉴收集记录后再同步');
    if (board === 'time' && elapsedMs < 1000) return render('进入游戏后即可累计游玩时间');
    submit(board === 'dex' ? caught : 0, board === 'time' ? Math.floor(elapsedMs) : 0);
  });
  window.setInterval(() => {
    sample();
    if (previous === null || performance.now() < nextAutoSync) return;
    nextAutoSync = performance.now() + 60_000;
    recordPlay();
    caught = readSession().caught;
    syncProgress();
  }, 1000);
  document.addEventListener('visibilitychange', () => { previous = null; });
  window.addEventListener('pagehide', () => { if (elapsedMs > lastSaved) try { persist(); } catch {} });
  return recordPlay;
}
