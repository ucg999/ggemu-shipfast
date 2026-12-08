// Static arcade players share the React task center's durable progress record.
// Awards stay in the task center; this bridge only records native gameplay.
const match = location.pathname.match(/^\/arcade-online\/([^/]+)\//);
const md = location.pathname.startsWith('/md-web-player/story-of-thor/');
const id = md ? 'md-story-of-thor-v1' : location.pathname.startsWith('/raiden-online/') ? 'raiden' : match?.[1];
const allowed = new Set(['raiden', 'fireshrk', 'karatblz', 'dino', 'dinodw', 'ffight', 'captcomm', 'wof', 'knights', 'sf2cemtbd', 'md-story-of-thor-v1']);
const key = 'ucg-mini-game-tasks-v1';
let recordedDay = '', activeTicks = 0, writing = false;
const dayKey = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());

function record(day) {
  const raw = localStorage.getItem(key);
  const journal = raw ? JSON.parse(raw) : { state: { day, played: [], favorites: [], favoriteToday: false, claims: {}, earned: 0, streak: 0, lastCheckin: '' } };
  // Never replace or finalize an outstanding wallet transaction in a player.
  if (journal.pending) return;
  let state = journal.state;
  if (!state || !Array.isArray(state.played) || !Array.isArray(state.favorites) || !state.claims) return;
  if (state.day !== day) state = { day, played: [], favorites: state.favorites, favoriteToday: false, claims: {}, earned: 0, streak: state.streak, lastCheckin: state.lastCheckin };
  if (!state.played.includes(id)) {
    state.played.push(id);
    localStorage.setItem(key, JSON.stringify({ state }));
    window.dispatchEvent(new Event('ucg-mini-tasks-changed'));
  }
  recordedDay = day;
}

if (allowed.has(id)) {
  const timer = setInterval(async () => {
    const day = dayKey();
    if (recordedDay === day || writing) return;
    const game = window.__arcadeGame;
    const active = !document.hidden && (md
      ? window.GENESIS_GAME_BOOTED && !window.GENESIS_GAME_PAUSED && window.MD_NATIVE_STATS?.read()?.active
      : game?.loaded && !game.paused && game.getLeaderboardSnapshot?.().playing);
    activeTicks = active ? activeTicks + 1 : 0;
    if (activeTicks < 2) return;
    writing = true;
    try {
      if (navigator.locks) await navigator.locks.request('ggemu-browser-coins', () => record(day));
      else record(day);
    } catch { /* Keep the game running and retry after a storage failure. */ }
    finally { writing = false; }
  }, 1000);
  window.addEventListener('pagehide', event => { if (!event.persisted) clearInterval(timer); });
}
