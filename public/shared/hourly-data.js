(() => {
  'use strict';
  if (window.UcgHourlyData) return;
  const HOUR = 3600000, nativeFetch = window.fetch.bind(window);
  const paths = new Set(['/api/kof97-challenge','/api/member','/api/raiden','/api/msaiche','/api/jzcf','/api/wanted','/api/coin-rankings','/api/coin-jackpot','/api/psp-likes','/api/fc-cartridges','/api/gb-cartridges','/api/library-collections','/api/game-wishes','/api/game-comments','/api/coin-challenge-community','/api/home-share-reward']);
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
  const reloadRoutes = {"/api/ylwq/index.html":["arcade","coin-ylwq"],"/api/dcity/index.html":["arcade","coin-dcity"],"/arcade-online/dino-shooting/index.html":["arcade","dino-shooting"],"/arcade-online/kof97ts/index.html":["arcade","kof97ts"],"/raiden-online/index.html":["arcade","raiden"],"/arcade-online/sf2cemtbd/index.html":["arcade","sf2cemtbd"],"/arcade-online/fireshrk/index.html":["arcade","fireshrk"],"/arcade-online/karatblz/index.html":["arcade","karatblz"],"/arcade-online/dino/index.html":["arcade","dino"],"/arcade-online/dinodw/index.html":["arcade","dinodw"],"/arcade-online/ffight/index.html":["arcade","ffight"],"/arcade-online/captcomm/index.html":["arcade","captcomm"],"/arcade-online/wof/index.html":["arcade","wof"],"/arcade-online/knights/index.html":["arcade","knights"],"/md-web-player/story-of-thor/index.html":["arcade","md-story-of-thor-v1"],"/arcade-xfkddz/index.html":["arcade","coin-xfkddz"],"/arcade-iqblocka/index.html":["arcade","coin-iqblocka"],"/arcade-shuihu/index.html":["arcade","coin-shuihu"],"/kitchen/index.html":["arcade","coin-kitchen"],"/arcade-qiandd/index.html":["arcade","coin-qiandd"],"/arcade-meirenxj/index.html":["arcade","coin-meirenxj"],"/arcade-baowang/index.html":["arcade","coin-baowang"],"/wild-bounty-showdown/index.html":["arcade","coin-wildbountyshowdown"],"/mahjong-ways-2/index.html":["arcade","coin-mahjongways2"],"/arcade-cjbq/index.html":["arcade","coin-cjbq"],"/arcade-xydn/index.html":["psp","coin-xydn"],"/arcade-tenkaibb/index.html":["arcade","coin-tenkaibb"],"/arcade-mjelctrb/index.html":["arcade","coin-mjelctrb"],"/arcade-cjddzsp/index.html":["arcade","coin-cjddzsp"],"/arcade-jzcf/index.html":["arcade","coin-jzcf"],"/kof97-boss/index.html":["arcade","coin-kof97boss"],"/supermarket-spree/index.html":["arcade","coin-supermarketspree"],"/arcade-dahuaxy/index.html":["arcade","coin-dahuaxy"],"/arcade-lthyp/index.html":["arcade","coin-lthyp"],"/arcade-mgdh/index.html":["arcade","coin-mgdh"],"/wild-bandito/index.html":["arcade","coin-wildbandito"],"/emoji-riches/index.html":["arcade","coin-emojiriches"],"/mahjong-ways/index.html":["arcade","coin-mahjongways"],"/arcade-jbell/index.html":["arcade","coin-jbell"],"/arcade-xypmd/index.html":["arcade","coin-xypmd"],"/arcade-chessc2/index.html":["arcade","coin-chessc2"],"/arcade-tarzanc/index.html":["arcade","coin-tarzanc"],"/arcade-tswxp/index.html":["arcade","coin-tswxp"],"/arcade-klxyj/index.html":["arcade","coin-klxyj104cn"],"/arcade-sdmg2641c/index.html":["arcade","coin-sdmg2p"],"/arcade-mahjong/wlcc.html":["arcade","coin-wlcc"],"/arcade-ougonhai/index.html":["arcade","coin-ougonhai"],"/poker-king":["arcade","coin-poker-king"],"/poke-arena":["arcade","coin-poke-arena"],"/red-blue-arena":["arcade","coin-red-blue-arena"],"/ghost-hunter":["arcade","coin-ghost-hunter"],"/arcade-msaiche/index.html":["arcade","coin-fruit"],"/games/6aa523cd44df121bb82414d1/play":["psp","wiggie-waggie-arcade-1994"],"/games/6aa523cd44df121bb82414d1":["psp","wiggie-waggie-arcade-1994"],"/games/wiggie-waggie-arcade-1994/play":["psp","wiggie-waggie-arcade-1994"],"/games/wiggie-waggie-arcade-1994":["psp","wiggie-waggie-arcade-1994"],"/games/6a8fd99f407b36a9717cbf69/play":["psp","wow-new-fantasia-arcade-2002"],"/games/6a8fd99f407b36a9717cbf69":["psp","wow-new-fantasia-arcade-2002"],"/games/wow-new-fantasia-arcade-2002/play":["psp","wow-new-fantasia-arcade-2002"],"/games/wow-new-fantasia-arcade-2002":["psp","wow-new-fantasia-arcade-2002"],"/games/6a8fd92d407b36a9717cbf4c/play":["psp","excelsior-arcade-1995"],"/games/6a8fd92d407b36a9717cbf4c":["psp","excelsior-arcade-1995"],"/games/excelsior-arcade-1995/play":["psp","excelsior-arcade-1995"],"/games/excelsior-arcade-1995":["psp","excelsior-arcade-1995"]}; // generated routes
  function recordReload() {
    if (window.top !== window || window.performance?.getEntriesByType('navigation')[0]?.type !== 'reload') return;
    const url = new URL(location.href);
    const path = url.pathname.replace(/^\/(?:zh-CN|zh-TW|en|ja)(?=\/)/, '').replace(/\/$/, '');
    const library = /^\/platform\/(psp|switch|switch2|pc)\/([a-z0-9-]+)$/.exec(path);
    const cartridge = /^\/(fc|gb|gba)$/.exec(path), id = url.searchParams.get('cartridge');
    const target = library ? ['psp',library[2]] : cartridge && id && /^[a-z0-9-]+$/.test(id)
      ? (cartridge[1] === 'gba' ? ['arcade',id] : ['psp',cartridge[1]+'-'+id])
      : reloadRoutes[path] || reloadRoutes[path+'/index.html'];
    if (target) enqueue(target[0],target[1]);
  }
  window.UcgHourlyData = { clear, enqueue, flush, pending: countPending, confirmed, restore };
  recordReload();
  function retryMachineReturns() {
    if (!['ylwq','dcity','xfkddz','baowang','qiandd','meirenxj'].some(game => localStorage.getItem(game+'-wasm-wallet-v1'))) return;
    void import('/shared/machine-return.js?v=dcity1').then(m => m.recoverMachines()).catch(() => {});
  }
  if (!/^\/arcade-(baowang|meirenxj|qiandd)\//.test(location.pathname)) {
    window.addEventListener('pageshow', retryMachineReturns);
    window.addEventListener('focus', retryMachineReturns);
    window.addEventListener('online', retryMachineReturns);
    window.addEventListener('storage', event => {
      if (event.key === 'ucg-machine-exit') setTimeout(retryMachineReturns, 300);
    });
    retryMachineReturns();
  }
  window.addEventListener('pageshow', restore);
  window.addEventListener('storage', event => { if (event.key === 'ucg-member-access-revision') clear(); if (event.key === queueKey) schedule(); });
  window.addEventListener('ucg-member-logout', clear);
  document.addEventListener('click', event => {
    if (event.target?.closest?.('#refresh-account')) { forceUntil = Date.now() + 1000; clear(); }
  }, true);
  window.addEventListener('online', schedule);
  schedule();
})();
