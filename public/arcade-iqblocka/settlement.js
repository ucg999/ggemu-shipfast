import { submitReceipt } from '../shared/coin-exit-receipt.js';

export const rate = 10;
export const sessionLock = 'ucg-iqblocka-session';
const balanceKey = 'game-adventure-coin-balance';
const stateKey = 'ucg-iqblocka-wallet-v2';
export const balance = () => Number(localStorage.getItem(balanceKey) || 0);
export const valid = n => Number.isSafeInteger(n) && n >= 0;
export const locked = fn => navigator.locks.request('ggemu-browser-coins', fn);
export const empty = (carry = 0) => ({ score:0, carry, invested:0, id:crypto.randomUUID(), member:'' });

export function storeState(next) {
  const text = JSON.stringify(next);
  localStorage.setItem(stateKey, text);
  if (localStorage.getItem(stateKey) !== text) throw Error('游戏记录保存失败');
  return next;
}

function finish(next) {
  storeState(next);
  if (next.receipt) {
    submitReceipt('coin-iqblocka', next.receipt);
    delete next.receipt;
    storeState(next);
  }
  return next;
}

export function commitBalance(old, before, after, next) {
  if (!valid(after) || after > 9999999 || balance() !== before) throw Error('浏览币余额变动，请刷新核对');
  if (after > before) next.receipt = {
    member:old.member, id:old.id, invested:old.invested, returned:after - before
  };
  storeState({ ...old, transaction:{before, after, next} });
  localStorage.setItem(balanceKey, String(after));
  if (balance() !== after) throw Error('浏览币保存失败');
  finish(next);
  window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change', {detail:after}));
  return next;
}

// Only confirmed SCORE is recoverable once the machine has been unloaded.
// WIN and the previous version's record of deposits are not proof of credit.
export function refundOnExit() {
  return locked(() => {
    const saved = JSON.parse(localStorage.getItem(stateKey) || 'null');
    if (!saved) return null;
    const { transaction, ...previous } = saved;
    const before = balance();
    if (!valid(before) || (transaction && ![transaction.before, transaction.after].includes(before))) {
      throw Error('上次结算未完成，请先核对浏览币余额');
    }
    const next = transaction && before === transaction.after ? transaction.next : previous;
    if (![next.score, next.carry, next.invested].every(valid) || next.carry >= rate ||
        (next.score && (!next.invested || next.carry))) throw Error('余分记录异常，已暂停结算');
    if (transaction || next.receipt) finish(next);
    const amount = Math.floor(next.score / rate);
    if (!amount || before + amount > (globalThis.UcgMemberAccess?.member?.isVip || globalThis.document?.documentElement?.dataset?.memberVip === "true" ? 9999999 : 999999)) return { next, amount:0 };
    return { next:commitBalance(next, before, before + amount, empty(next.score % rate)), amount };
  });
}

export function recoverIq() {
  return navigator.locks.request(sessionLock, { ifAvailable:true }, lock => lock && refundOnExit());
}
