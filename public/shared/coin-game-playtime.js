// Upload outstanding batches at the next ten-minute ranking boundary.
export function coinPlaytimeUploadDue(row, now = Date.now()) {
  return Array.isArray(row?.intervals) && row.intervals.length > 0
    && row.intervals[0].start < Math.floor(now / 600_000) * 600_000;
}
// Only newly observed gameplay enters this journal; lifetime/wanted journals stay separate.
const PATHS = {
  '/api/ylwq/': 'coin-ylwq',
  '/api/dcity/': 'coin-dcity',
  '/arcade-xfkddz/': 'coin-xfkddz',
  '/kitchen/': 'coin-kitchen',
  '/arcade-iqblocka/': 'coin-iqblocka',
  '/arcade-shuihu/': 'coin-shuihu',
  '/wild-bounty-showdown/': 'coin-wildbountyshowdown',
  '/mahjong-ways-2/': 'coin-mahjongways2',
  '/arcade-cjbq/': 'coin-cjbq',
  '/arcade-xydn/': 'coin-xydn',
  '/arcade-tenkaibb/': 'coin-tenkaibb',
  '/arcade-mjelctrb/': 'coin-mjelctrb',
  '/arcade-mjelct3b/': 'coin-mjelct3b',
  '/arcade-cjddzsp/': 'coin-cjddzsp',
  '/arcade-qiandd/': 'coin-qiandd',
  '/arcade-meirenxj/': 'coin-meirenxj',
  '/arcade-baowang/': 'coin-baowang',
  '/arcade-jzcf/': 'coin-jzcf',
  '/kof97-boss/': 'coin-kof97boss', '/supermarket-spree/': 'coin-supermarketspree',
  '/arcade-dahuaxy/': 'coin-dahuaxy', '/arcade-lthyp/': 'coin-lthyp',
  '/arcade-mgdh/': 'coin-mgdh', '/wild-bandito/': 'coin-wildbandito',
  '/emoji-riches/': 'coin-emojiriches', '/mahjong-ways/': 'coin-mahjongways',
  '/arcade-jbell/': 'coin-jbell', '/arcade-xypmd/': 'coin-xypmd',
  '/arcade-chessc2/': 'coin-chessc2', '/arcade-tarzanc/': 'coin-tarzanc',
  '/arcade-tswxp/': 'coin-tswxp', '/arcade-klxyj/': 'coin-klxyj104cn',
  '/arcade-sdmg2p/': 'coin-sdmg2p', '/arcade-sdmg2641c/': 'coin-sdmg2p', '/arcade-ougonhai/': 'coin-ougonhai',
  '/arcade-msaiche/': 'coin-fruit',
};
const ROUTES = { 'poker-king': 'coin-poker-king', 'poke-arena': 'coin-poke-arena', 'red-blue-arena': 'coin-red-blue-arena', 'ghost-hunter': 'coin-ghost-hunter' };
const PREFIX = 'ucg999-coin-playtime-v1:';
const UPLOAD_LOCK = 'ucg999-coin-playtime-upload';
const MAX_AGE = 7 * 86_400_000;

export function getCoinPlaytimeGameId(pathname) {
  if (/^\/arcade-mahjong\/wlcc(?:\.html)?\/?$/.test(pathname)) return 'coin-wlcc';
  for (const [path, id] of Object.entries(PATHS)) {
    if (pathname === path || pathname === path + 'index.html') return id;
  }
  const route = /^\/(?:zh-CN|zh-TW|en|ja)\/([^/]+)\/?$/.exec(pathname)?.[1];
  return ROUTES[route] || null;
}

// Gameplay state permits time; only fresh human controls renew the activity window.
export function createCoinPlaytimeActivity() {
  let lastInput = -Infinity, pads = new Map(), baseline = true;
  return {
    input(event, now = Date.now()) {
      if (!event?.isTrusted || !['pointerdown', 'touchstart', 'keydown'].includes(event.type) || event.type === 'keydown' && event.repeat) return false;
      lastInput = now;
      return true;
    },
    sample(gamepads, now = Date.now()) {
      const current = new Map();
      Array.from(gamepads || []).forEach((pad, index) => {
        if (!pad || pad.connected === false) return;
        const key = `${pad.index ?? index}:${pad.id ?? ''}`;
        const buttons = Array.from(pad.buttons || [], button => button.pressed ? 1 : 0);
        const axes = Array.from(pad.axes || [], axis => Math.abs(axis) > .35 ? Math.sign(axis) : 0);
        const signature = buttons.join('') + ':' + axes.join(',');
        const active = buttons.some(Boolean) || axes.some(Boolean);
        if (!baseline && pads.has(key) && pads.get(key) !== signature && active) lastInput = now;
        current.set(key, signature);
      });
      pads = current; baseline = false;
      return now >= lastInput && now - lastInput <= 120_000;
    },
    reset() { lastInput = -Infinity; baseline = true; },
  };
}

export function createCoinGamePlaytime(gameId, getMemberId, getNow = Date.now) {
  const allowed = new Set([...Object.values(PATHS), ...Object.values(ROUTES), 'coin-wlcc']);
  const activity = createCoinPlaytimeActivity();
  if (gameId !== null && !allowed.has(gameId)) return { activity, record() {}, flush: async () => {}, stop() {} };
  let draft = null, sending = null, stopped = false;
  // The fallback holds unsaved intervals only for this page if storage is unavailable.
  const memory = new Map();
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  function save(row) {
    const key = PREFIX + row.memberId + ':' + row.batchId, raw = JSON.stringify(row);
    memory.set(key, raw);
    try { localStorage.setItem(key, raw); memory.delete(key); } catch { /* Keep the in-memory copy. */ }
  }
  function seal() {
    if (!draft) return;
    draft.sealed = true; save(draft); draft = null;
  }
  function record(interval) {
    const memberId = getMemberId();
    if (stopped || !memberId || gameId === null) return;
    const { start, end } = interval || {};
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start || end - start > 5000) return;
    if (draft && draft.memberId !== memberId) seal();
    if (draft && (draft.intervals.length >= 50 || end - draft.intervals[0].start > 280_000)) seal();
    if (!draft) draft = { memberId, gameId, batchId: crypto.randomUUID(), intervals: [], sealed: false, updatedAt: Date.now() };
    const previous = draft.intervals.at(-1);
    if (previous && start >= previous.start && start <= previous.end) previous.end = Math.max(previous.end, end);
    else draft.intervals.push({ start, end });
    draft.updatedAt = Date.now();
    save(draft);
  }
  async function upload(manual = false) {
    const memberId = getMemberId();
    if (!memberId) return;
    const queue = new Map(memory);
    try { for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX + memberId + ':')) queue.set(key, read(key)); } catch {}
    for (const [key, raw] of queue) {
      if (getMemberId() !== memberId) break;
      let row;
      try { row = JSON.parse(raw); } catch { continue; }
      if (!row || row.memberId !== memberId || !allowed.has(row.gameId) || !row.intervals?.length || !manual && !coinPlaytimeUploadDue(row)) continue;
      if (!row.sealed && Date.now() - row.updatedAt < 65_000) continue;
      // Old intervals cannot pass the server's seven-day replay window.
      if (row.intervals[0].start < Date.now() - MAX_AGE) continue;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      let response;
      try {
        response = await fetch('/api/coin-playtime-rankings', {
          method: 'POST', credentials: 'same-origin', keepalive: true, signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId, gameId: row.gameId, batchId: row.batchId, intervals: row.intervals }),
        });
      } finally { clearTimeout(timeout); }
      if (!response.ok) break;
      // An acknowledgement never removes a journal that another context changed.
      try { if (read(key) === raw) localStorage.removeItem(key); } catch {}
      if (memory.get(key) === raw) memory.delete(key);
    }
  }
  function flush(manual = false) {
    if (!draft || manual || coinPlaytimeUploadDue(draft)) seal();
    if (sending) return manual ? sending.then(() => flush(true)) : sending;
    const send = () => upload(manual);
    sending = (navigator.locks ? navigator.locks.request(UPLOAD_LOCK, send) : send())
      .catch(() => {}).finally(() => { sending = null; });
    return sending;
  }
  // null creates a short-lived uploader for the ranking page, with no sampler/listeners.
  if (gameId === null) return { activity, record, flush, stop() { stopped = true; } };
  // Presence is independent of account/wanted activity. One account owns one local lease.
  // The server also unions overlapping intervals across browsers/devices under a row lock.
  const pageId=crypto.randomUUID(), leasePrefix='ucg999-coin-presence:';
  let leaseMember=null,lastPresence=getNow(),present=true,ticking=false;
  function releaseLease(){
    if(!leaseMember)return;
    const key=leasePrefix+leaseMember;
    try{if(JSON.parse(read(key)||'null')?.pageId===pageId)localStorage.removeItem(key);}catch{}
    leaseMember=null;
  }
  async function presence(){
    if(stopped||!present||ticking)return;
    ticking=true;
    const sample=()=>{
      const now=getNow(),id=getMemberId(),start=lastPresence;lastPresence=now;
      if(id!==leaseMember){releaseLease();seal();}
      if(!id)return;
      const key=leasePrefix+id;
      let lease;try{lease=JSON.parse(read(key)||'null');}catch{}
      if(lease&&lease.pageId!==pageId&&now-lease.at<90_000)return;
      const alreadyOwned=lease?.pageId===pageId;
      try{localStorage.setItem(key,JSON.stringify({pageId,at:now}));}catch{return;}
      leaseMember=id;
      if(!alreadyOwned||now<=start||now-start>90_000)return;
      for(let cursor=start;cursor<now;cursor+=5000)record({start:cursor,end:Math.min(now,cursor+5000)});
    };
    try{await(navigator.locks?navigator.locks.request('ucg999-coin-presence-lease',sample):sample());}
    finally{ticking=false;}
  }
  const presenceTimer=setInterval(()=>void presence(),2000);
  const pageHide=()=>{void presence().finally(()=>{present=false;releaseLease();seal();void flush();});};
  const pageShow=()=>{present=true;lastPresence=getNow();void presence();};
  window.addEventListener('pagehide',pageHide);
  window.addEventListener('pageshow',pageShow);
  void presence();
  const manual = event => { const promise = flush(true); event.detail?.waits?.push(promise); };
  const storage = event => { if (event.key === 'ucg999-coin-playtime-sync-request') void flush(true); };
  const hide = () => { if (document.hidden) seal(); };
  const finish = () => { void flush(); };
  // This checks local journals, not the network. Only due rows are uploaded.
  const timer = setInterval(finish, 60_000);
  window.addEventListener('ucg999-coin-playtime-sync', manual);
  window.addEventListener('storage', storage);
  window.addEventListener('online', finish);
  window.addEventListener('pagehide', finish);
  document.addEventListener('visibilitychange', hide);
  void flush();
  return {
    activity, record, flush,
    stop() {
      if (stopped) return;
      stopped = true; void flush(); clearInterval(timer);
      clearInterval(presenceTimer);releaseLease();
      window.removeEventListener('pagehide',pageHide);
      window.removeEventListener('pageshow',pageShow);
      window.removeEventListener('ucg999-coin-playtime-sync', manual);
      window.removeEventListener('storage', storage);
      window.removeEventListener('online', finish);
      window.removeEventListener('pagehide', finish);
      document.removeEventListener('visibilitychange', hide);
    },
  };
}
