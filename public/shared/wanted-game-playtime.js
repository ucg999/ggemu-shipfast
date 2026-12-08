import { getCoinPlaytimeGameId } from './coin-game-playtime.js?v=presence-1';
import { ensureWantedSession } from './wanted-session.js?v=1';
const GUEST_KEY = 'ucg999-wanted-guest-key';
const ACTIVE_TAB = 'ucg999-wanted-active-game-tab';
const PENDING = 'ucg999-wanted-pending-submissions';
const INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart'];

function readStorage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}

function updateQueue(payload, keep) {
  try {
    const queue = readStorage(PENDING, []).filter(item => typeof item === 'string' && item !== payload);
    localStorage.setItem(PENDING, JSON.stringify((keep ? [...queue, payload] : queue).slice(-512)));
  } catch { /* The live request still runs if browser storage is unavailable. */ }
}

function post(payload) {
  return fetch('/api/wanted', {
    method: 'POST', credentials: 'same-origin', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body: payload,
  });
}

export function startWantedGameplayClock(isPlaying, memberId) {
  if (!memberId || getCoinPlaytimeGameId(location.pathname)) return () => {};
  const id = crypto.randomUUID();
  let guestKey = 'guest:' + id.replaceAll('-', '');
  try {
    const stored = localStorage.getItem(GUEST_KEY);
    if (/^guest:[a-zA-Z0-9_-]{12,72}$/.test(stored || '')) guestKey = stored;
    else localStorage.setItem(GUEST_KEY, guestKey);
  } catch { /* No shared tab lock is available without storage. */ }
  const identity = { sessionType: 'game', guestKey, expectedMember: memberId };
  let previous = performance.now(), lastInput = -Infinity, focusedPlaying = false, elapsed = 0;
  let lastSync = performance.now();
  let submitted = 0, index = 0, verified = false, starting = null;
  let retryVerificationAt = 0, flushing = null;
  const documents = new Set();
  const sending = new Set();

  function onInput(event) {
    if (event.isTrusted && !document.hidden) lastInput = performance.now();
  }
  function attach() {
    const current = new Set([document]);
    for (const frame of document.querySelectorAll('iframe')) {
      try { if (frame.contentDocument) current.add(frame.contentDocument); } catch { /* Same-origin frames only. */ }
    }
    for (const doc of documents) {
      if (current.has(doc)) continue;
      for (const event of INPUT_EVENTS) doc.removeEventListener(event, onInput, true);
      documents.delete(doc);
    }
    for (const doc of current) {
      if (documents.has(doc)) continue;
      documents.add(doc);
      for (const event of INPUT_EVENTS) doc.addEventListener(event, onInput, { capture: true, passive: true });
    }
  }

  async function send(payload) {
    if (sending.has(payload)) return;
    sending.add(payload);
    try { if ((await post(payload)).ok) updateQueue(payload, false); }
    catch { /* Retry the same submission key on the next check. */ }
    finally { sending.delete(payload); }
  }
  function submit(final, sendNow = true) {
    const seconds = Math.floor(elapsed / 1000) - submitted;
    if (!verified || seconds < (final ? 1 : 300)) return;
    submitted += seconds;
    const payload = JSON.stringify({ ...identity, action: 'session', seconds, submissionKey: 'wanted-game-v3:' + id + ':' + ++index });
    updateQueue(payload, true);
    if(sendNow || !readStorage(PENDING, []).includes(payload))return send(payload);
  }
  function verify() {
    if (verified || starting || performance.now() < retryVerificationAt) return starting;
    return starting = ensureWantedSession(identity).then(ok => {
      verified = ok;
      if (!verified) retryVerificationAt = performance.now() + 60000;
    }).catch(() => { retryVerificationAt = performance.now() + 60000; }).finally(() => { starting = null; });
  }

  function claimTab() {
    const now = Date.now(), lock = readStorage(ACTIVE_TAB, null);
    if (lock && lock.tabId !== id && now - lock.at <= 5000) return false;
    try {
      localStorage.setItem(ACTIVE_TAB, JSON.stringify({ tabId: id, at: now }));
      return true;
    } catch { return false; }
  }
  function releaseTab() {
    try { if (readStorage(ACTIVE_TAB, null)?.tabId === id) localStorage.removeItem(ACTIVE_TAB); } catch {}
  }
  function sample() {
    attach();
    const now = performance.now(), delta = now - previous;
    previous = now;
    const playing = !document.hidden && document.hasFocus()
      && !document.querySelector('dialog[open], [data-wanted-playtime-pause], .cloud-rank-overlay, .utility-menu:not([hidden]), .save-dialog-backdrop:not([hidden]), .web-settings-overlay, .combo-position-toolbar:not([hidden])')
      && isPlaying();
    if (playing && Array.from(navigator.getGamepads?.() ?? []).some(pad => pad && (pad.buttons.some(button => button.pressed) || pad.axes.some(axis => Math.abs(axis) > .2)))) lastInput = now;
    const active = playing && now - lastInput <= 180000 && claimTab();
    if (active) {
      verify();
      if (focusedPlaying && delta > 0 && delta <= 5000) elapsed += delta;
    } else if (focusedPlaying) {
      releaseTab();
    }
    focusedPlaying = active;
    submit(false,false);
    if(now-lastSync>=3600000){submit(true,false);void retry();lastSync=now;}
  }
  const retry = () => {
    if (flushing) return flushing;
    flushing = (async () => {
      const queue = readStorage(PENDING, []);
      if (!Array.isArray(queue)) return;
      const entries = queue.filter(item => typeof item === 'string' && item.includes('"submissionKey":"wanted-game-v3:') && !sending.has(item));
      for (let index = 0; index < entries.length; index += 16) {
        const chunk = entries.slice(index, index + 16);
        const submissions = chunk.map(item => JSON.parse(item)).filter(item => !item.expectedMember || item.expectedMember === memberId);
        if (!submissions.length) continue;
        const response = await post(JSON.stringify({ action: 'session-batch', submissions }));
        if (!response.ok) break;
        const completed = new Set((await response.json()).completed);
        chunk.forEach(item => { if (completed.has(JSON.parse(item).submissionKey)) updateQueue(item, false); });
      }
    })().catch(() => {}).finally(() => { flushing = null; });
    return flushing;
  };
  const stopActiveInterval = () => {
    const now = performance.now();
    const lock = readStorage(ACTIVE_TAB, null);
    if (focusedPlaying && lock?.tabId === id && now > previous && now - previous <= 2000) elapsed += now - previous;
    submit(true,false);void retry();
    releaseTab();
    focusedPlaying = false;
    previous = now;
  };
  const visibility = () => { if (document.hidden){sample();submit(true,false);releaseTab();focusedPlaying=false;} };
  const frameLoaded = event => { if (event.target?.tagName === 'IFRAME') attach(); };
  const manual=async()=>{sample();if(elapsed>submitted*1000)await verify();submit(true,false);lastSync=performance.now();await retry();};
  const onManual=event=>{event.detail?.waits?.push(manual());};
  const onStorage=event=>{if(event.key==='ucg999-playtime-sync-request')void manual();};
  window.addEventListener('ucg999-playtime-sync',onManual);window.addEventListener('storage',onStorage);
  attach();
  retry();
  const timer = setInterval(sample, 2000);
  window.addEventListener('pagehide', stopActiveInterval);
  const onBlur=()=>{submit(true,false);releaseTab();focusedPlaying=false;};
  window.addEventListener('blur',onBlur);
  window.addEventListener('online', retry);
  document.addEventListener('visibilitychange', visibility);
  document.addEventListener('load', frameLoaded, true);
  return () => {
    stopActiveInterval();
    clearInterval(timer);
    window.removeEventListener('ucg999-playtime-sync',onManual);window.removeEventListener('storage',onStorage);
    window.removeEventListener('pagehide', stopActiveInterval);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('online', retry);
    document.removeEventListener('visibilitychange', visibility);
    document.removeEventListener('load', frameLoaded, true);
    for (const doc of documents) for (const event of INPUT_EVENTS) doc.removeEventListener(event, onInput, true);
  };
}
