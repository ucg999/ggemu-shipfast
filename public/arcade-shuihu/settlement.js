import { submitReceipt } from '../shared/coin-exit-receipt.js';

// All callers must own the machine lock before acquiring the browser wallet.
export const sessionLock = 'ucg-shuihu-session';
const key = 'ucg-shuihu-wallet-v1';
const coins = 'game-adventure-coin-balance';
const limit = () => (globalThis.UcgMemberAccess?.member?.isVip || globalThis.document?.documentElement?.dataset?.memberVip === "true" ? 9999999 : 999999);
const valid = n => Number.isSafeInteger(n) && n >= 0;
export const balance = () => Number(localStorage.getItem(coins) || 0);
export const canCollect = mode => ['idle', 'win', 'choose', 'revealed'].includes(mode);

export function saveRecord(record) {
  const value = JSON.stringify(record);
  localStorage.setItem(key, value);
  if (localStorage.getItem(key) !== value) throw Error('游戏记录保存失败');
}

function finish(record) {
  if (!record.pending) return record;
  const { before, after, next } = record.pending;
  if (!valid(before) || !valid(after) || after > 9999999) throw Error('投退币金额异常');
  if (balance() === before) localStorage.setItem(coins, String(after));
  if (balance() !== after) throw Error('上次投退币余额需要核对，请保留记录');
  saveRecord(next);
  window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change', { detail: after }));
  return next;
}

function receipt(record) {
  const r = record.receipt;
  if (!r) return;
  submitReceipt('coin-shuihu', r);
  delete record.receipt;
  saveRecord(record);
}

// Positive count = deposit. Zero = return available points at 1:1.
// An unfinished spin/dice/bonus keeps its stake, generated result and timer.
// Only the uncommitted bank is returned until that result is confirmed.
export function transfer(count = 0, member = '', initial = null) {
  return navigator.locks.request('ggemu-browser-coins', () => {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (!saved) {
      if (initial) saveRecord(initial);
      return { record: initial, amount: 0 };
    }
    const record = finish(saved);
    receipt(record);
    const before = balance(), next = structuredClone(record), s = next.snapshot;
    if (!valid(before) || before > 9999999 || !valid(s?.credit) || !valid(s.score) ||
        !valid(next.invested) || !valid(next.returned ?? 0)) throw Error('余额记录异常，请核对');
    let amount = count;
    if (count) {
      if (s.state !== 'idle' || ![1,10,100,1000].includes(count)) throw Error('请在空闲时选择投币数量');
      if (before < count) return { record, amount:0, notice:'浏览币不足' };
      if (!next.invested) next.member = member;
      next.invested += count;
      s.credit += count;
    } else {
      if (!next.invested) return { record, amount:0 };
      if (canCollect(s.state) && s.state !== 'idle') {
        s.credit += s.score;
        Object.assign(s, { score:0, state:'idle', dice:null, outcome:{win:0, bonus:0, hits:[]}, elapsed:0, remaining:0 });
      }
      amount = Math.min(s.credit, Math.max(0, limit() - before));
      if (!amount && (s.credit || s.state !== 'idle')) {
        return { record, amount:0, notice:s.credit ? '浏览币已满，余分已保留' : '' };
      }
      s.credit -= amount;
      next.returned = (next.returned || 0) + amount;
      if (!s.credit && s.state === 'idle') {
        next.receipt = { id:next.id, member:next.member, invested:next.invested, returned:next.returned };
        Object.assign(next, { id:crypto.randomUUID(), invested:0, returned:0, member:'' });
      }
    }
    const after = before + (count ? -amount : amount);
    record.pending = { before, after, next };
    saveRecord(record);
    finish(record);
    receipt(next);
    return { record:next, amount };
  });
}

export async function recoverShuihu() {
  await navigator.locks.request(sessionLock, { ifAvailable:true }, lock => lock && transfer());
}
