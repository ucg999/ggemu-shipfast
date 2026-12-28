import { balance, canCollect, saveRecord, sessionLock, transfer } from './settlement.js?v=wallet2';

(() => {
  'use strict';
  const game = 'coin-shuihu';
  const byId = id => document.getElementById(id);
  let record, owned = false, busy = false, ready = false;
  let hiding = false, noticeTimer;
  function message(text, timeout = 0) {
    clearTimeout(noticeTimer);
    byId('notice').textContent = text;
    if (timeout) noticeTimer = setTimeout(() => message(''), timeout);
  }
  function capture() {
    return structuredClone({ board, credit, bet, score, state, outcome, dice, history, bonus, mute,
      elapsed: (menuStart || now()) - since, remaining: due ? Math.max(1, due - (menuStart || now())) : 0 });
  }
  function restore(value) {
    ({ board, credit, bet, score, state, outcome, dice, history, bonus } = structuredClone(value));
    mute = !!value.mute;
    since = now() - value.elapsed;
    due = value.remaining ? now() + value.remaining : 0;
    auto = false;
  }

  function paint() {
    byId('browser-coins').textContent = balance();
    byId('identity').textContent = UcgMemberAccess.member
      ? (UcgMemberAccess.member.displayName || UcgMemberAccess.member.username || '已登录')
      : '游客 · 剩余 ' + UcgCoinTrial.remaining(game) + ' 局';
    byId('login').hidden = !!UcgMemberAccess.member;
    const disabled = !ready || !owned || busy || hiding;
    byId('coin-amount').disabled = byId('paid-coin').disabled = disabled || state !== 'idle';
    byId('cashout').disabled = disabled || !canCollect(state) || !record?.invested;
    byId('cashout').title = '1 分退 1 浏览币，当前可退 ' + (canCollect(state) ? credit + score : 0) + ' 币';
    byId('balance-info').title = '浏览币 · 1 币 = 1 分 · ' + byId('identity').textContent;
  }
  function run(action) {
    if (!ready || !owned || busy || hiding || document.querySelector('dialog[open]')) return;
    const previous = capture();
    const trialKey = 'ucg-coin-guest-rounds-v1:' + game;
    const previousTrials = localStorage.getItem(trialKey);
    try {
      action();
      record.snapshot = capture();
      saveRecord(record);
    } catch (error) {
      restore(previous);
      record.snapshot = previous;
      try {
        if (previousTrials === null) localStorage.removeItem(trialKey);
        else localStorage.setItem(trialKey, previousTrials);
      } catch {}
      ready = false;
      message(error.message + '，重新进入可恢复已保存进度');
    }
    paint();
  }
  async function operate(withdraw) {
    if (!ready || !owned || busy || hiding) return;
    if (withdraw ? !canCollect(state) : state !== 'idle' || !UcgCoinTrial.check(game)) return;
    const count = withdraw ? 0 : Number(byId('coin-amount').value);
    if (!withdraw && ![1,10,100,1000].includes(count)) return;
    auto = false;
    busy = true;
    paint();
    try {
      const result = await transfer(count, UcgMemberAccess.member?.id || '');
      record = result.record;
      restore(record.snapshot);
      const amount = result.amount;
      message(result.notice || (withdraw
        ? '已退回 ' + amount + ' 浏览币' + (credit ? '，剩余 ' + credit + ' 分' : '')
        : '已投 ' + amount + ' 币，增加 ' + amount + ' 分'), 2400);
      if (amount > 0) sound(withdraw ? 'refund' : 'shangfen');
    } catch (error) {
      ready = false;
      message(error.message + '，请刷新核对');
    } finally {
      busy = false;
      paint();
      canvas.focus({ preventScroll:true });
    }
  }
  window.ShuihuWallet = {
    run,
    tick(time) { if (due && time >= due) run(() => tick(time)); },
    canStart() {
      if (!ready || !owned || busy) return false;
      return UcgCoinTrial.consume(game);
    },
    playing: () => ready && owned && !busy && !menuStart && !document.hidden && state !== 'idle',
  };
  byId('paid-coin').onclick = () => void operate(false);
  byId('cashout').onclick = () => void operate(true);
  byId('login').onclick = () => void UcgMemberAccess.login().then(paint).catch(error => message(error.message));
  window.addEventListener('ucg-member-access-changed', paint);
  window.addEventListener('storage', paint);
  // Queue behind any manual transaction. If the page is destroyed before
  // this lock runs, the lobby or next launch replays the same saved journal.
  let closing;
  function closeMachine() {
    if (!owned) return Promise.resolve();
    if (closing) return closing;
    hiding = true;
    auto = false;
    paint();
    closing = transfer();
    return closing;
  }
  byId('exit').onclick = async event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    try { await closeMachine(); location.assign(byId('exit').href); }
    catch (error) { message(error.message + '，请刷新核对'); }
  };
  window.addEventListener('pagehide', () => { void closeMachine().catch(() => {}); });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  navigator.locks.request(sessionLock, { ifAvailable:true }, async lock => {
    if (!lock) { message('水浒传已在另一个页面运行，请关闭该页面后重试'); return; }
    owned = true;
    try {
      const result = await transfer(0, '', {
        id:crypto.randomUUID(), invested:0, member:'', snapshot:capture()
      });
      record = result.record;
      restore(record.snapshot);
      await UcgMemberAccess.check();
      ready = true;
      message(result.notice || (result.amount ? '已退回上次余分 ' + result.amount + ' 浏览币' : ''), 2400);
      paint();
    } catch (error) { message(error.message + '，请重新进入重试'); }
    await new Promise(() => {});
  }).catch(error => message(error.message));
})();
