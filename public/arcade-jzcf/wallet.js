import { awardLeft } from '/shared/award-left.js'
const shifts = awardLeft()
import { SESSION_LOCK, BALANCE_KEY, BALANCE_EVENT, ROUND_PRICE, uuid, readBrowser, readJournal, saveJournal, payBrowserDeposit, finishRefund, recoverHeld, postWallet, roundSlot, storeRoundData, changeRound, flushJzcfRanks, retryMachineSessions } from '/shared/jzcf-wallet-journal.js?v=cycle1';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const el = id => document.getElementById(id);
const native = () => window.Module?.jzcfWalletState || {};
let row = null, member = null, ready = false, owned = false, busy = true, closing = false;
let releaseSession, accountPending, currentOperation, sequence = 0, message = '', accountText = '正在登录';
let previousActive = false, awaitingStart = false, lastSnapshot = 0, lastRender = 0;
let lastValidFrame = -Infinity;
const ownerOkay = () => !row || row.source !== 'member' || member?.id === row.memberId;
const allowed = () => !!member?.id || !!window.UcgCoinTrial?.allowed('jzcf');
const show = (id, value) => { const element = el(id); if (element && element.textContent !== String(value)) element.textContent = value; };
const format = n => Number(n || 0).toLocaleString('zh-CN');
const setMemberBalance = (id, balance) => { if (member?.id === id) member.coinBalance = balance; };
const post = body => postWallet(body, closing);
function save() { if (row) saveJournal(row); }
function freeze() { if (window.Module) { Module.jzcfWalletHold = true; Module.jzcfInput = 0; } window.JzcfUI?.releaseInputs(); }
function sessionCanRun(s) {
  return ready && owned && !!row && !busy && !closing && ownerOkay() && !row.deposit && !row.refund && !row.roundChange && (allowed() || s.active || s.collect || s.win > 0);
}
function canPlay() {
  const s = native();
  return s.valid === true && sessionCanRun(s);
}
function updatingCredit(s) {
  // During collection the CPU updates credit, its mirror and their checksums in successive instructions.
  const elapsed = s.frame - lastValidFrame;
  return s.valid === false && s.active && !s.collect && s.fault === 0 && elapsed >= 0 && elapsed <= 30;
}
function render() {
  const s = native(), usable = ready && owned && !busy && !closing && !row?.roundChange;
  show('browser-coins', format(readBrowser())); show('member-coins', member ? format(member.coinBalance) : accountText);
  show('credit-coins', s.valid ? format(s.credit) : '—'); show('invested-coins', format(row?.invested));
  const option = el('coin-source')?.querySelector('option[value="member"]'); if (option) option.disabled = !member?.id;
  for (const id of ['coin-source', 'coin-amount']) if (el(id)) el(id).disabled = !usable;
  if (el('paid-coin')) el('paid-coin').disabled = !usable || !s.idle || !!row?.deposit || !!row?.refund;
  if (el('cashout')) el('cashout').disabled = !usable || !row || !s.idle || !!row?.deposit;
  if (el('exit-game')) el('exit-game').disabled = !usable || !s.idle || !!row?.deposit;
  if (el('save-round')) el('save-round').disabled = !usable || row?.source !== 'browser' || !!row.deposit || !!row.refund;
  if (message) show('status', message); else if (ready) show('status', '');
  if (window.Module && !Module.jzcfBooting) Module.jzcfWalletHold = !(sessionCanRun(s) && (s.valid === true || updatingCredit(s)));
  window.JzcfUI?.refreshControls({ busy: !usable });
}
async function account() {
  return accountPending ||= (async () => {
    try {
      const response = await window.BrowserOnlyCoins.response();
      if (!response.ok) throw Error('账号余额暂时无法读取');
      member = (await response.json()).member; accountText = member ? '' : '未登录'; render(); return member;
    } catch (error) { member = null; accountText = '连接失败'; render(); throw error; }
    finally { accountPending = null; }
  })();
}
async function waitFor(predicate, text, timeout = 10000) {
  const end = performance.now() + timeout;
  while (!predicate()) { if (performance.now() >= end) throw Error(text); await sleep(16); }
}
async function hold() {
  freeze(); await waitFor(() => native().held && native().valid, '原机尚未确认余额，请稍后重试'); return native();
}
async function command(before, delta, id) {
  const seq = ++sequence;
  Module.jzcfWalletCommand = { seq, before, delta, id };
  await waitFor(() => Module.jzcfWalletAck?.seq === seq, '原机转币确认超时，记录已保留');
  const ack = Module.jzcfWalletAck;
  if (!ack.ok || ack.before !== before || ack.after !== before + delta) throw Error('原机未接受转币，请完成本局后重试');
}
function snapshot() {
  const s = native();
  if (ready && owned && row && !row.deposit && !row.refund && !row.roundChange && s.valid && Number.isSafeInteger(s.credit) && s.credit >= 0 && s.credit <= 65535) { row.credit = s.credit; save(); }
}
const roundFields = ['credit', 'bet', 'win', 'pending', 'active', 'collect', 'phase'];
let feedbackTimer;
function saveFeedback(text) {
  clearTimeout(feedbackTimer);
  show('save-feedback', text);
  feedbackTimer = setTimeout(() => show('save-feedback', ''), 3500);
}
async function saveRound() {
  await operation(async () => {
    if (row?.source !== 'browser' || row.deposit || row.refund) return;
    try {
      if (readBrowser() < ROUND_PRICE) throw Error('浏览币不足10，未保存');
      // The synchronous native capture completes between two emulator frames.
      const {data, hash, state} = await window.JzcfPlayer.captureRound();
      const slot = row.round?.slot === 0 ? 1 : 0;
      const fields = Object.fromEntries(roundFields.map(key => [key, state[key]]));
      storeRoundData(slot, data);
      await changeRound(row, {...fields, slot, hash, leftMoves:row.leftMoves || 0, invested:row.invested}, -ROUND_PRICE);
      saveFeedback('已保存');
    } catch (error) {
      if (row.roundChange) throw error;
      saveFeedback(error.name === 'QuotaExceededError' ? '空间不足，未保存' : error.message);
    }
  });
}
async function restoreRound(saved) {
  const round = saved.round;
  await hold();
  await window.JzcfPlayer.restoreRound(localStorage.getItem(roundSlot(round.slot)), round.hash);
  if (!native().valid || roundFields.some(key => native()[key] !== round[key])) throw Error('存档局面校验失败');
  const laterDeposits = saved.invested - round.invested;
  if (laterDeposits > 0) await changeRound(saved, round, laterDeposits);
  else if (saved.credit !== round.credit) { saved.credit = round.credit; saveJournal(saved); }
  saved.leftMoves = Math.max(saved.leftMoves || 0, round.leftMoves || 0);
  shifts.restore(native().win, saved.leftMoves);
  previousActive = native().active;
  saveFeedback('已恢复');
}
async function refund() {
  if (!row) return;
  if (row.deposit) throw Error('上次投币尚未确认，请保留页面重新进入');
  if (!row.refund) {
    const s = await hold(); if (!s.idle) throw Error('请先完成本局并收分，再退币');
    const prepared = { ...row, credit: s.credit, refund: { id: uuid(), amount: s.credit, phase: 'prepared' } };
    saveJournal(prepared); row = prepared;
  }
  const p = row.refund;
  if (p.phase === 'prepared') { if (p.amount) await command(p.amount, -p.amount, p.id); p.phase = 'cleared'; save(); }
  await finishRefund(row, post, setMemberBalance); row = null;
}
async function operation(fn) {
  if (!ready || !owned || busy || closing || row?.roundChange) return;
  busy = true; message = ''; freeze(); render();
  currentOperation = (async () => {
    try { await fn(); }
    catch (error) { message = error.message || '游戏币操作未完成，请重试'; }
    finally { busy = false; render(); }
  })();
  await currentOperation;
}
// Original ROM reads the paired 24-bit meters at XRAM 0100/0104.
// Only seed a fresh machine while held. A confirmed deposit distinguishes live
// XRAM from the boot snapshot. Credit and win bytes are read-only here.
let historyClosed = false;
function seedMachineHistory(credit) {
  if (historyClosed) return;
  historyClosed = true;
  try {
    const {rounds,wagered,awards} = JSON.parse(localStorage.getItem('jzcf-public-totals-v1') || '{}');
    if (![rounds,wagered,awards].every(n=>Number.isSafeInteger(n) && n>=0) || !rounds || rounds>wagered) return;
    const heap = window.HEAPU8;
    if (!heap || !credit) return;
    const lo = credit & 255, hi = credit >>> 8, check = lo ^ hi ^ 85;
    function fresh(i) {
      if (heap[i]!==lo || heap[i+1]!==hi || heap[i+2]!==check ||
          heap[i+3] || heap[i+4] || heap[i+5]!==85) return false;
      for (let j=i-64;j<i;j+=4) {
        if (heap[j] || heap[j+1] || heap[j+2] || heap[j+3]!==85) return false;
      }
      return true;
    }
    let base = -1;
    for (let i=heap.indexOf(check,322)-2;i>=320 && i+261<heap.length;i=heap.indexOf(check,i+3)-2) {
      if (!fresh(i) || !fresh(i+256)) continue;
      if (base!==-1) return;
      base=i-64;
    }
    if (base===-1) return;
    // Leave headroom for local play while preserving the historical ratio.
    const scale = Math.max(1,wagered/0x7fffff,awards/0x7fffff);
    function meter(i,n) {
      const value = Math.round(n/scale);
      heap[i]=value; heap[i+1]=value>>>8; heap[i+2]=value>>>16;
      heap[i+3]=85 ^ heap[i] ^ heap[i+1] ^ heap[i+2];
    }
    for (const i of [base,base+256]) {
      meter(i,wagered);
      meter(i+4,awards);
    }
  } catch { /* Missing cache or incompatible core: keep native startup state. */ }
}

async function fund(requested) {
  await operation(async () => {
    if (![1, 10, 100, 1000].includes(requested)) throw Error('请选择投币数量');
    let s = await hold(); if (!s.idle) throw Error('请先完成本局并收分，再投币');
    if (row?.deposit || row?.refund) throw Error('上次转币尚未完成，请先退币或重新进入');
    const source = 'browser';
    if (!['browser', 'member'].includes(source)) throw Error('请选择游戏币来源');
    if (source === 'member') await account();
    if (source === 'member' && !member?.id) throw Error('请先登录账号');
    if (!ownerOkay()) throw Error('请登录本局原会员账号后退币');
    const available = source === 'member' ? member.coinBalance : readBrowser();
    if (!Number.isSafeInteger(available) || available < 1) throw Error(source === 'member' ? '会员游戏币不足' : '浏览游戏币不足');
    if (!allowed()) { window.UcgCoinTrial?.check('jzcf'); throw Error('请登录后继续游玩'); }
    if (row && row.source !== source) { await refund(); s = await hold(); }
    const nativeBefore = s.credit;
    if (nativeBefore + (source === 'member' ? requested : Math.min(requested, available)) > 65535) throw Error('游戏余分空间不足，请选择较小数量');
    if (!row) {
      if (accountPending) await accountPending.catch(() => {});
      const next = { id: uuid(), source, memberId: source === 'member' ? member.id : null, rankMemberId:member?.id || null, credit: nativeBefore, invested: 0, receipts: [] };
      saveJournal(next, true); row = next;
    }
    if (row.receipts.length >= 256) throw Error('请先退币，再继续投币');
    const p = { id: uuid(), requested, amount: 0, phase: 'prepared' }, prepared = { ...row, deposit: p };
    saveJournal(prepared); row = prepared;
    if (source === 'browser') await payBrowserDeposit(row, nativeBefore);
    else {
      const result = await post({ action: 'deposit', requestId: p.id, expectedMember: row.memberId, count: requested });
      if (!Number.isSafeInteger(result.amount) || result.amount < 1 || result.amount > requested) throw Error('会员投币响应需要核对');
      p.amount = result.amount; p.phase = 'paid'; row.receipts.push(p.id); setMemberBalance(row.memberId, result.balance); save();
    }
    if (closing) return;
    await command(nativeBefore, p.amount, p.id);
    const funded = { ...row, credit: nativeBefore + p.amount, invested: row.invested + p.amount, deposit: null };
    saveJournal(funded); row = funded;
    if (!nativeBefore && s.held && s.valid && s.idle) seedMachineHistory(funded.credit);
  });
}
async function cashout() { await operation(refund); }
async function exit() {
  await operation(async () => {
    if (!native().idle) throw Error('请先完成本局并收分，再退币退出');
    await refund(); closing = true; freeze(); owned = false; releaseSession?.(); location.href = '/zh-CN/';
  });
}
const wallet = window.JzcfWallet = {
  ready: () => ready && owned, canPlay, fund, cashout, exit, saveRound,
  canAction(name) {
    if (!ready || !owned || busy || closing || !native().valid || !native().idle || row?.deposit) return false;
    if (name === 'cashout') return !!row;
    if (name === 'fund') return !row?.refund;
    return name === 'exit';
  },
  openFunding() { el('coin-amount')?.focus(); },
  memberId: () => member?.id || null,
  markGuess() { shifts.guess(native().win, native().credit); },
  cancelGuess() { shifts.cancelGuess(); },
  takeLeftMove() {
    if (!canPlay()) return false;
    const reason = shifts.take(native().win, native().collect);
    if (reason) { saveFeedback(reason); return false; }
    row.leftMoves = shifts.used();
    try { save(); return true; }
    catch (error) { row.leftMoves--; shifts.restore(native().win, row.leftMoves); saveFeedback(error.message); return false; }
  },
  canStart() {
    if (!canPlay()) return false;
    const s = native(); if (s.active && !s.collect) return false;
    if (s.collect || s.win > 0) return true;
    if (!allowed()) { window.UcgCoinTrial?.check('jzcf'); return false; }
    awaitingStart = true; return true;
  },
  state: () => ({ ready, owned, busy, closing, source: row?.source || null, memberId: member?.id || null, invested: row?.invested || 0, credit: row?.credit || 0 }),
  frame() {
    if (!ready) { if (message) show('status', message); return; }
    const s = native();
    if (s.valid && Number.isSafeInteger(s.frame)) lastValidFrame = s.frame;
    if (s.valid === false && window.Module && !Module.jzcfBooting) {
      Module.jzcfInput = 0;
      Module.jzcfWalletHold = !(sessionCanRun(s) && updatingCredit(s));
    }
    if (s.active && !previousActive && awaitingStart) {
      shifts.start();
      if (row) {
        const stats = row.stats ||= {rounds:0,wagered:0,awards:0};
        stats.rounds++;
        stats.wagered += Math.max(1,s.bet || 0,s.pending || 0);
        stats.afterBet = s.credit;
      }
      if (!member?.id) window.UcgCoinTrial?.consume('jzcf');
      awaitingStart = false;
    }
    if (row && s.valid && shifts.observe(s.win, s.credit, s.collect)) {
      row.leftMoves = 0;
      if (['本次中奖已左移 2 次','请在中奖后左移'].includes(el('save-feedback')?.textContent)) show('save-feedback', '');
    }
    if (s.valid && s.idle && row?.stats?.afterBet !== undefined && !busy && !closing) {
      row.stats.awards += Math.max(0,s.credit-row.stats.afterBet);
      delete row.stats.afterBet;
      try { snapshot(); } catch (e) { message=e.message; busy=true; freeze(); }
    }
    previousActive = !!s.active;
    try { if (!busy && !closing && performance.now() - lastSnapshot >= 100 && row?.credit !== s.credit) { snapshot(); lastSnapshot = performance.now(); } }
    catch (error) { busy = true; message = error.message; freeze(); }
    if (performance.now() - lastRender > 200) { render(); lastRender = performance.now(); }
  },
};
window.addEventListener(BALANCE_EVENT, render);
window.addEventListener('storage', event => { if (event.key === BALANCE_KEY) render(); });
window.addEventListener('ucg-member-access-changed', () => { void account().catch(() => {}); });
el('member-coins')?.addEventListener('click', () => { if (!member) void window.UcgMemberAccess?.login().then(account).catch(() => {}); });
el('save-round')?.addEventListener('click', saveRound);
window.addEventListener('pagehide', () => {
  if (!owned || closing) return;
  try { if (!busy) snapshot(); } catch { /* The last durable checkpoint remains available. */ }
  closing = true; freeze();
  void (async () => {
    try { await currentOperation; await recoverHeld(post, setMemberBalance); row = null; }
    catch { /* Homepage/reentry retries the same receipts without double-credit. */ }
    finally { owned = false; releaseSession?.(); }
  })();
});
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
(async () => {
  if (!navigator.locks) throw Error('此浏览器暂不支持游戏币保护，请使用新版浏览器');
  void account().catch(() => {}); void window.UcgMemberAccess?.check().catch(() => {});
  await new Promise((resolve, reject) => {
    void navigator.locks.request(SESSION_LOCK, { ifAvailable: true }, async lock => {
      if (!lock) { reject(Error('本游戏已在另一个页面打开')); return; }
      owned = true; resolve(); await new Promise(release => { releaseSession = release; });
    }).catch(reject);
  });
  await recoverHeld(post, setMemberBalance);
  void flushJzcfRanks();
  await waitFor(() => window.Module?.jzcfReady && native().ready && native().valid, '游戏初始化尚未完成，请重试', 30000);
  if (closing) return;
  const saved = readJournal();
  if (saved?.round) { historyClosed = true; await restoreRound(saved); row = saved; }
  if (closing) return;
  ready = true; busy = false; message = ''; freeze(); render();
  retryMachineSessions();
})().catch(error => { busy = true; message = error.message; freeze(); render(); });
