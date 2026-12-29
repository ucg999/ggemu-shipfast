// The game page and homepage use the same recovery path under one session lock.
export const KEY = 'ucg-jzcf-wallet-v1';
export const SESSION_LOCK = 'ucg-jzcf-session';
export const BALANCE_KEY = 'game-adventure-coin-balance';
export const BALANCE_EVENT = 'game-adventure-coin-balance-change';
export const ROUND_PRICE = 10;
const rankPrefix = 'ucg-jzcf-net-result:';
let sendingRanks;
export function flushJzcfRanks() {
  if (sendingRanks) return sendingRanks;
  const keys = Array.from({length:localStorage.length}, (_, index) => localStorage.key(index)).filter(key => key?.startsWith(rankPrefix));
  if (!keys.length) return Promise.resolve();
  sendingRanks = (async () => {
    for (const key of keys) {
      const body = localStorage.getItem(key);
      if (!body) continue;
      const response = await fetch('/api/jzcf-rankings', { method:'POST', credentials:'same-origin', keepalive:true,
        headers:{'Content-Type':'application/json'}, body, signal:AbortSignal.timeout(8000) });
      if (response.ok) localStorage.removeItem(key);
      else if (response.status !== 409) break;
    }
  })().catch(() => {}).finally(() => { sendingRanks = null; });
  return sendingRanks;
}
export const roundSlot = slot => 'ucg-jzcf-round-v1:' + slot;
export const uuid = () => crypto.randomUUID();
export const browserLock = fn => navigator.locks.request('ggemu-browser-coins', fn);
const walletLimit = () => (globalThis.UcgMemberAccess?.member?.isVip || globalThis.document?.documentElement?.dataset?.memberVip === "true" ? 9999999 : 999999);
export const readBrowser = () => Math.max(0, Math.min(9999999, Math.floor(Number(localStorage.getItem(BALANCE_KEY)) || 0)));
export function writeBrowser(amount, useReserve = false) {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > 9999999) throw Error('浏览币余额需要核对');
  if (useReserve) writeCritical(BALANCE_KEY, String(amount));
  else localStorage.setItem(BALANCE_KEY, String(amount));
  if (readBrowser() !== amount) throw Error('浏览币保存失败，请保留页面');
  window.dispatchEvent(new CustomEvent(BALANCE_EVENT, { detail: amount }));
}
function validRound(round, invested) {
  return round && [0, 1].includes(round.slot) && /^[a-f0-9]{64}$/.test(round.hash)
    && ['credit', 'win', 'bet', 'pending'].every(key => Number.isSafeInteger(round[key]) && round[key] >= 0 && round[key] <= 65535)
    && Number.isSafeInteger(round.invested) && round.invested >= 0 && round.invested <= invested
    && typeof round.active === 'boolean' && typeof round.collect === 'boolean' && ['idle', 'active', 'attract'].includes(round.phase);
}
function validateJournal(row) {
  if (!row || typeof row.id !== 'string' || !row.id || !['browser', 'member'].includes(row.source) || !Number.isSafeInteger(row.credit) || row.credit < 0 || row.credit > 65535 || !Number.isSafeInteger(row.invested) || row.invested < 0 || !Array.isArray(row.receipts) || row.receipts.length > 256 || new Set(row.receipts).size !== row.receipts.length || row.receipts.some(id => typeof id !== 'string' || !id) || (row.source === 'member' && !row.memberId) || (row.revision !== undefined && (!Number.isSafeInteger(row.revision) || row.revision < 0))) throw Error('上次游戏币记录需要核对，请勿清除数据');
  if (row.deposit && (row.refund || !row.deposit.id || ![1, 10, 100, 1000].includes(row.deposit.requested) || !['prepared', 'paid'].includes(row.deposit.phase) || !Number.isSafeInteger(row.deposit.amount) || row.deposit.amount < 0 || row.deposit.amount > row.deposit.requested)) throw Error('上次投币记录需要核对，请勿清除数据');
  if (row.refund && (!row.refund.id || !['prepared', 'cleared', 'credited'].includes(row.refund.phase) || !Number.isSafeInteger(row.refund.amount) || row.refund.amount < 0 || row.refund.amount > 65535)) throw Error('上次退币记录需要核对，请勿清除数据');
  if (row.round && (row.source !== 'browser' || !validRound(row.round, row.invested))) throw Error('金猪存档记录需要核对');
  const change = row.roundChange;
  if (change && (row.source !== 'browser' || row.deposit || row.refund || !validRound(change.round, row.invested)
    || ![change.before, change.after].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 9999999)
    || typeof change.applied !== 'boolean')) throw Error('金猪存档扣款记录需要核对');
}
export function readJournal() {
  const row = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (!row) return null;
  validateJournal(row);
  return row;
}
export function saveJournal(row, create = false) {
  validateJournal(row);
  const previous = readJournal();
  if (previous ? previous.id !== row.id || (previous.revision || 0) !== (row.revision || 0) : !create) throw Error('游戏币记录已变化，请重新进入');
  delete row.stats;
  const revision = (row.revision || 0) + 1, encoded = JSON.stringify({ ...row, revision });
  try { writeCritical(KEY, encoded); }
  catch (error) {
    if (localStorage.getItem(KEY) !== encoded) throw error;
  }
  if (localStorage.getItem(KEY) !== encoded) throw Error('游戏币记录保存失败');
  row.revision = revision;
}
export function clearJournal(row) {
  const current = readJournal();
  if (current?.id !== row.id || (current.revision || 0) !== (row.revision || 0)) throw Error('游戏币记录已变化，请重新进入');
  localStorage.setItem(KEY, 'null');
  localStorage.removeItem(reserveKey);
  if (localStorage.getItem(KEY) !== 'null') throw Error('游戏币记录清理失败，请保留页面');
  if (row.round) localStorage.removeItem(roundSlot(row.round.slot));
}
// Write the new snapshot before charging. Alternate slots so an interrupted
// replacement cannot damage the last paid save.
const reserveKey = 'ucg-jzcf-wallet-reserve-v1';
export function reserveWalletSpace() {
  if (localStorage.getItem(reserveKey)) return;
  try { localStorage.setItem(reserveKey, '0'.repeat(8192)); }
  catch (error) {
    if (error.name !== 'QuotaExceededError') throw error;
    localStorage.setItem(reserveKey, '0'.repeat(2048));
  }
}
function writeCritical(key, value) {
  try { localStorage.setItem(key, value); }
  catch (error) {
    if (error.name !== 'QuotaExceededError' || !localStorage.getItem(reserveKey)) throw error;
    localStorage.removeItem(reserveKey);
    localStorage.setItem(key, value);
  }
}
async function roundRequest(slot, data) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('ucg-jzcf-saves', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('rounds');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('rounds', data === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('rounds');
      const req = data === undefined ? store.get(slot) : store.put(data, slot);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || Error('存档写入中断'));
    });
  } finally { db.close(); }
}
export async function storeRoundData(slot, data) {
  if (!globalThis.indexedDB) throw Error('浏览器未开放存档空间，未保存');
  if (!data || data.length > 2*1024*1024) throw Error('存档大小异常');
  await roundRequest(slot, data);
  const stored = await roundRequest(slot);
  if (stored === data) return;
  if (!(stored instanceof Uint8Array) || stored.length !== data.length) throw Error('存档写入校验失败');
  for (let i=0; i<data.length; i++) {
    if (stored[i] !== data[i]) throw Error('存档写入校验失败');
  }
}
export async function loadRoundData(round) {
  const legacy = localStorage.getItem(roundSlot(round.slot));
  if (!round.idb && legacy) return legacy;
  return roundRequest(round.slot);
}
// Called only after the emulator has validated the old hash and state.
export async function migrateRound(round, data, bytes) {
  const key = roundSlot(round.slot);
  if (round.idb || localStorage.getItem(key) !== data) return;
  await storeRoundData(round.slot, bytes);
  if (localStorage.getItem(key) === data) localStorage.removeItem(key);
}
function commitRoundChange(row) {
  const {round} = row.roundChange;
  const next = {...row, round, credit:round.credit, invested:round.invested, roundChange:null};
  saveJournal(next);
  Object.assign(row, next);
}
// Both charging for a save and returning later deposits on rewind affect the
// browser wallet. Record their outcome under the same lock as ordinary funding.
export async function changeRound(row, round, delta) {
  return browserLock(() => {
    if (row.source !== 'browser' || row.deposit || row.refund || row.roundChange) throw Error('游戏币操作尚未完成');
    const before = readBrowser(), after = before + delta;
    if (after < 0) throw Error('保存需要10浏览币，余额不足');
    if (!Number.isSafeInteger(after) || after > Math.max(walletLimit(), readBrowser())) throw Error('浏览币余额空间不足');
    const previous = row.round;
    const prepared = {...row, roundChange:{round, before, after, applied:false}};
    saveJournal(prepared);
    Object.assign(row, prepared);
    try {
      if (delta) writeBrowser(after, true);
      row.roundChange.applied = true;
      commitRoundChange(row);
    } catch (error) {
      if (readBrowser() === after) {
        row.roundChange.applied = true;
        saveJournal(row);
        commitRoundChange(row);
      } else {
        const reverted = {...row, roundChange:null};
        saveJournal(reverted);
        Object.assign(row, reverted);
        throw error;
      }
    }
    if (previous && previous.slot !== round.slot) localStorage.removeItem(roundSlot(previous.slot));
  });
}
export async function payBrowserDeposit(row, nativeBefore) {
  return browserLock(() => {
    const p = row.deposit;
    p.before = readBrowser(); p.amount = Math.min(p.requested, p.before);
    if (p.amount < 1) throw Error('浏览游戏币不足');
    if (nativeBefore + p.amount > 65535) throw Error('游戏余分空间不足，请选择较小数量');
    saveJournal(row);
    try { writeBrowser(p.before - p.amount, true); p.phase = 'paid'; saveJournal(row); }
    catch (error) {
      // Only this lock can identify whether this attempted write happened.
      // Persist that evidence before other tabs are allowed to change coins.
      try {
        if (readBrowser() === p.before - p.amount) { p.phase = 'paid'; saveJournal(row); }
        else if (readBrowser() === p.before) { row.deposit = null; saveJournal(row); }
      } catch { /* An uncertain write keeps the prepared record for reconciliation. */ }
      throw error;
    }
  });
}
export async function postWallet(body, keepalive = false) {
  const response = await fetch('/api/jzcf', { method: 'POST', credentials: 'same-origin', keepalive,
    signal: keepalive ? undefined : AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) { const error = Error(data.error || '游戏币结算暂未完成'); error.definitive = response.status >= 400 && response.status < 500; throw error; }
  return data;
}
export async function finishRefund(row, post = postWallet, onMember = () => {}) {
  const p = row.refund;
  if (!p || !Number.isSafeInteger(p.amount) || p.amount < 0 || p.amount > 65535) throw Error('退币记录需要核对');
  if (row.source === 'browser') await browserLock(() => {
    const current = readJournal();
    if (current?.id !== row.id || (current.revision || 0) !== (row.revision || 0)) throw Error('游戏币记录已变化');
    if (p.phase === 'credited') return;
    const balance = readBrowser();
    if (p.before !== undefined) throw Error('上次退币余额需要核对，记录已保留');
    if (balance + p.amount > walletLimit()) throw Error('浏览币余额空间不足，退币记录已保留');
    p.before = balance; saveJournal(row);
    try { writeBrowser(balance + p.amount, true); p.phase = 'credited'; saveJournal(row); }
    catch (error) {
      try {
        if (readBrowser() === balance + p.amount) { p.phase = 'credited'; saveJournal(row); }
        else if (readBrowser() === balance) { delete p.before; saveJournal(row); }
      } catch { /* Never infer this outcome from a later, unrelated balance. */ }
      throw error;
    }
  });
  else if (row.receipts.length) {
    const data = await post({ action: 'cashout', requestId: p.id, expectedMember: row.memberId, tickets: row.receipts, count: p.amount });
    onMember(row.memberId, data.balance);
  } else if (p.amount) throw Error('缺少会员投币凭据，退币记录已保留');
  if (row.rankMemberId && row.invested > 0 && p.amount !== row.invested) {
    writeCritical(rankPrefix + row.id, JSON.stringify({ season:"jzcf-net-20261210", sessionId:row.id, expectedMember:row.rankMemberId, invested:row.invested, returned:p.amount }));
    void flushJzcfRanks();
  }

  clearJournal(row);
}
// The old emulator no longer exists during recovery. Return its last confirmed
// credit and any paid transfer that never reached a playable native frame.
export async function recoverHeld(post = postWallet, onMember = () => {}) {
  const row = readJournal();
  // Only retire obsolete public counters. Keep score receipts and game saves.
  localStorage.removeItem('jzcf-public-totals-v1');
  for (let i=localStorage.length-1; i>=0; --i) {
    const key=localStorage.key(i);
    if (key?.startsWith('jzcf-stat-v1:')) localStorage.removeItem(key);
  }
  // Under SESSION_LOCK, only the committed slot and an interrupted switch can be live.
  for (const slot of [0, 1]) {
    if (row?.round?.slot !== slot && row?.roundChange?.round?.slot !== slot) {
      localStorage.removeItem(roundSlot(slot));
    }
  }
  if (!row) return;
  if (row.roundChange) {
    if (!row.roundChange.applied) throw Error('上次存档扣款需要核对，记录已保留');
    commitRoundChange(row);
  }
  if (row.deposit) {
    const p = row.deposit;
    if (row.source === 'browser') await browserLock(() => {
      if (p.phase === 'prepared') {
        if (p.before === undefined) { row.deposit = null; saveJournal(row); return; }
        throw Error('上次浏览币转入需要核对，记录已保留');
      }
      if (!Number.isSafeInteger(p.amount) || p.amount < 1) throw Error('上次投币金额需要核对');
      if (row.credit + p.amount > 65535) throw Error('上次投币超过游戏余额空间，记录已保留');
      row.credit += p.amount; row.invested += p.amount; row.deposit = null; saveJournal(row);
    });
    else {
      let data;
      try { data = await post({ action: 'deposit', requestId: p.id, expectedMember: row.memberId, count: p.requested }); }
      catch (error) {
        // A rejected, never-confirmed request has not funded the emulator.
        // Authentication/conflict errors may hide a previously paid request.
        if (error.definitive && /游戏币不足|投币档位无效/.test(error.message) && p.phase === 'prepared') { row.deposit = null; saveJournal(row); }
        else throw error;
      }
      if (data) {
        if (!Number.isSafeInteger(data.amount) || data.amount < 1 || data.amount > p.requested || row.credit + data.amount > 65535) throw Error('会员投币响应需要核对');
        if (!row.receipts.includes(p.id)) row.receipts.push(p.id);
        row.credit += data.amount; row.invested += data.amount; row.deposit = null; saveJournal(row);
        onMember(row.memberId, data.balance);
      }
    }
  }
  if (row.round && !row.refund) return;
  if (!row.refund) { row.refund = { id: uuid(), amount: row.credit, phase: 'prepared' }; saveJournal(row); }
  await finishRefund(row, post, onMember);
}
let recovering;
export function recoverAbandoned(onMember = () => {}) {
  void flushJzcfRanks();
  if (!navigator.locks || !localStorage.getItem(KEY)) return Promise.resolve();
  return recovering ||= navigator.locks.request(SESSION_LOCK, { ifAvailable: true }, async lock => {
    if (lock) await recoverHeld(postWallet, onMember);
  }).catch(() => { /* Keep unresolved money and receipts for the next attempt. */ }).finally(() => { recovering = null; });
}
