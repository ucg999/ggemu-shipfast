(() => {
  'use strict';
  if (window.UcgHourlyData) return;
  const HOUR = 3600000, nativeFetch = window.fetch.bind(window);
  const paths = new Set(['/api/kof97-challenge','/api/member','/api/raiden','/api/msaiche','/api/jzcf','/api/wanted','/api/coin-rankings','/api/coin-jackpot','/api/psp-likes','/api/fc-cartridges','/api/gb-cartridges','/api/library-collections','/api/game-wishes','/api/game-comments','/api/coin-challenge-community','/api/home-share-reward','/api/owner-site-stats']);
  const pending = new Map(), memory = new Map();
  const cacheKey = 'ucg-hourly-reads-v1', queueKey = 'ucg-hourly-hearts-v1', totalsKey = 'ucg-hourly-heart-totals-v1';
  let flushRequest, timer, revision = 0, forceUntil = 0;
  function read(store, key, fallback) { try { return JSON.parse(store.getItem(key) || 'null') || fallback; } catch { return fallback; } }
  function persist() { try { sessionStorage.setItem(cacheKey, JSON.stringify([...memory])); } catch { /* Storage is optional for reads. */ } }
  for (const [key, value] of read(sessionStorage, cacheKey, [])) if (value.expires > Date.now()) memory.set(key, value);
  function clear() { revision++; memory.clear(); pending.clear(); persist(); window.dispatchEvent(new Event('ucg-hourly-data-invalidated')); }
  const snapshotResponse = value => {
    if (value.direct) return value.direct.clone();
    const data = JSON.parse(value.body);
    if (typeof data?.serverNow === 'number') data.serverNow = Date.now();
    return new Response(JSON.stringify(data), { status: value.status, headers: value.headers });
  };
  window.fetch = async function hourlyFetch(input, init) {
    const request = new Request(input, init), url = new URL(request.url);
    const ranking = ['/api/poke-arena','/api/poker-king'].includes(url.pathname) && ['rankings','rewardsOnly'].some(key => url.searchParams.get(key) === '1');
    if (url.origin !== location.origin || (!paths.has(url.pathname) && !ranking && url.pathname !== '/api/local-coin-settlement' && !(url.pathname === '/api/poke-arena' && request.method !== 'GET'))) return nativeFetch(request);
    if (request.method !== 'GET') {
      const body = await request.clone().json().catch(() => null);
      if (url.pathname === '/api/raiden' && ['visit','heart'].includes(body?.action) && Number.isSafeInteger(body.count ?? 1) && (body.count ?? 1) > 0 && (body.count ?? 1) <= 1000) {
        const game = url.searchParams.get('game') || 'raiden';
        try { enqueue('arcade', game, body.count ?? 1); return Response.json({ ok: true, visits: confirmed('arcade', game) + countPending('arcade', game) }); } catch { /* Fall back to the original counter endpoint if storage is unavailable. */ }
      }
      const result = await nativeFetch(request);
      if (result.ok && url.pathname !== '/api/psp-likes' && !['visit','heart','time','game-playtime','presence','activity'].includes(body?.action)) {
        const previous = [...memory]; clear();
        const data = await result.clone().json().catch(() => null);
        const owner = body?.expectedMember || body?.batch?.expectedMember || data?.member?.id;
        const balance = data?.accountBalance ?? (['/api/kof97-challenge','/api/local-coin-settlement','/api/poke-arena','/api/raiden','/api/msaiche','/api/jzcf'].includes(url.pathname) ? data?.balance : data?.member?.coinBalance);
        if (owner && Number.isSafeInteger(balance) && balance >= 0) for (const [key, value] of previous) {
          try {
            const snapshot = JSON.parse(value.body);
            if (snapshot.member?.id === owner) { snapshot.member = { ...snapshot.member, ...(data?.member || {}), coinBalance: balance }; memory.set(key, { ...value, body: JSON.stringify(snapshot) }); }
          } catch { /* Unrelated read snapshots do not need a balance update. */ }
        }
        persist();
      }
      return result;
    }
    const force = url.searchParams.get('refresh') === '1' || request.headers.get('X-Data-Refresh') === '1' || Date.now() < forceUntil;
    if (force) request.headers.set('X-Data-Refresh', '1');
    url.searchParams.delete('refresh'); url.searchParams.sort();
    const identity = localStorage.getItem('ucg-member-access-revision') || 'guest';
    const key = identity + ':' + request.credentials + ':' + url.href;
    if (!force && url.pathname === '/api/raiden' && url.searchParams.get('account') === '1' && url.searchParams.get('visits') !== '1') {
      const accountKey = identity + ':' + request.credentials + ':' + location.origin + '/api/member';
      const account = memory.get(accountKey);
      if (account?.expires > Date.now()) return snapshotResponse(account);
      const loading = pending.get(accountKey);
      if (loading) return snapshotResponse(await loading);
    }
    const cached = memory.get(key);
    if (!force && cached?.expires > Date.now()) return snapshotResponse(cached);
    if (!force && pending.has(key)) return snapshotResponse(await pending.get(key));
    if (force) revision++;
    const startedRevision = revision;
    const task = (async () => {
      const result = await nativeFetch(request);
      if (!result.ok || !result.headers.get('Content-Type')?.includes('application/json')) return { direct: result };
      const updatedAt = Number(result.headers.get('X-Data-Updated-At')) || Date.now();
      const headers = new Headers(result.headers); headers.set('X-Data-Updated-At', String(updatedAt));
      const value = { body: await result.text(), status: result.status, headers: [...headers], expires: Math.min(Date.now() + HOUR, updatedAt + HOUR) };
      if (memory.size >= 80) memory.delete(memory.keys().next().value);
      if (revision === startedRevision) { memory.set(key, value); persist(); } return value;
    })().finally(() => { if (pending.get(key) === task) pending.delete(key); });
    pending.set(key, task);
    const value = await task;
    return value.direct || snapshotResponse(value);
  };
  function queue() { return read(localStorage, queueKey, []); }
  function saveQueue(value) { localStorage.setItem(queueKey, JSON.stringify(value)); }
  function schedule() {
    clearTimeout(timer);
    const rows = queue();
    if (rows.length) timer = setTimeout(() => void flush().catch(() => {}), Math.max(1000, rows[0].created + HOUR - Date.now()));
  }
  function enqueue(kind, game, amount = 1) {
    const rows = queue(), previous = rows[rows.length - 1];
    // Never alter an in-flight batch, including one owned by another tab.
    if (previous && !previous.sent && previous.kind === kind && previous.game === game && previous.count + amount <= 1000) previous.count += amount;
    else rows.push({ id: crypto.randomUUID(), kind, game, count: amount, created: Date.now(), sent: false });
    saveQueue(rows); schedule();
    window.dispatchEvent(new CustomEvent('ucg-heart-queued', { detail: { kind, game } }));
  }
  async function sendQueue() {
    for (const entry of queue()) {
      const current = queue(); const row = current.find(value => value.id === entry.id);
      if (!row) continue;
      row.sent = true; saveQueue(current);
      const psp = row.kind === 'psp';
      const result = await nativeFetch(psp ? '/api/psp-likes' : '/api/raiden?game=' + encodeURIComponent(row.game), {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(psp ? { gameId: row.game, count: row.count, batchId: row.id } : { action: 'visit', count: row.count, requestId: row.id, guest: row.id, device: row.id }),
      });
      if (!result.ok) throw Error('爱心同步暂未完成，已保留本地记录');
      const data = await result.json();
      saveQueue(queue().filter(value => value.id !== row.id));
      const totals = read(localStorage, totalsKey, {}), count = psp ? data.likeCount : data.visits;
      if (Number.isSafeInteger(count)) { totals[row.kind + ':' + row.game] = Math.max(totals[row.kind + ':' + row.game] || 0, count); localStorage.setItem(totalsKey, JSON.stringify(totals)); }
      window.dispatchEvent(new CustomEvent('ucg-hearts-synced', { detail: { kind: row.kind, game: row.game, count } }));
    }
  }
  function flush() {
    if (!flushRequest) flushRequest = (navigator.locks ? navigator.locks.request('ucg-hourly-hearts', sendQueue) : sendQueue())
      .finally(() => { flushRequest = null; clearTimeout(timer); if (queue().length) timer = setTimeout(() => void flush().catch(() => {}), HOUR); });
    return flushRequest;
  }
  function countPending(kind, game) { return queue().filter(row => row.kind === kind && row.game === game).reduce((sum, row) => sum + row.count, 0); }
  function confirmed(kind, game) { return Number(read(localStorage, totalsKey, {})[kind + ':' + game]) || 0; }
  function restore() {
    for (const [key, value] of read(sessionStorage, cacheKey, [])) if (value.expires > Date.now()) memory.set(key, value);
    for (const [key, value] of memory) if (key.endsWith('/api/member') && value.expires > Date.now()) {
      try { const member = JSON.parse(value.body).member; if (member) window.dispatchEvent(new CustomEvent('ucg-member-balance-settled', { detail: member })); } catch { /* Ignore malformed optional snapshots. */ }
    }
  }
  window.UcgHourlyData = { clear, enqueue, flush, pending: countPending, confirmed, restore };
  window.addEventListener('pageshow', restore);
  window.addEventListener('storage', event => { if (event.key === 'ucg-member-access-revision') clear(); if (event.key === queueKey) schedule(); });
  window.addEventListener('ucg-member-logout', clear);
  document.addEventListener('click', event => {
    if (event.target?.closest?.('#refresh-account')) { forceUntil = Date.now() + 1000; clear(); }
  }, true);
  window.addEventListener('online', schedule);
  schedule();
})();
