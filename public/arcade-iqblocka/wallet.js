import { rate, balance, valid, locked, empty, sessionLock, storeState, commitBalance, refundOnExit } from './settlement.js?v=3';

(() => {
  'use strict';
  const game = 'coin-iqblocka';
  const el = id => document.getElementById(id);
  const frame = el('game');
  const buttons = document.querySelectorAll('.controls [data-code]');
  const message = text => { el('notice').textContent = text; };
  const refusedKey = '牌局已更新，本次按键未执行，请重新操作';
  const memberId = () => UcgMemberAccess.member?.id || '';
  let state = empty(), live, source, retired, serial = 0, waiting;
  let ready = false, busy = false, moving = false, stopped = false;
  const idle = s => s && !s.bet && !s.win && (s.phase === 1 || s.phase === 7 || (!s.phase && !s.score));
  const stable = s => idle(s) && s.age >= 6;
  const collectable = s => s?.phase === 7 && s.win > 0;
  const usable = () => ready && !busy && !stopped && live && live.score === live.mirror;

  const canPlay = () => usable() && live.age >= 6 && live.phase !== 2 && live.phase !== 5 &&
    !!(state.score || live.bet || live.win);

  // Keep the emulated display fixed while the outer panel resizes or rotates.
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    frame.style.transform = 'scale(' + width / 960 + ',' + height / 720 + ')';
  }).observe(frame.parentElement);

  function paint() {
    const enabled = usable();
    const canSettle = stable(live);
    el('browser-coins').textContent = balance();
    el('identity').textContent = UcgMemberAccess.member
      ? UcgMemberAccess.member.displayName || UcgMemberAccess.member.username || '已登录'
      : '游客 · 剩余 ' + UcgCoinTrial.remaining(game) + ' 局';
    el('login').hidden = !!UcgMemberAccess.member;
    el('score').textContent = ready && !stopped ? state.score : '—';
    el('return-info').textContent = !ready || stopped ? '可退 — 币'
      : moving ? '正在核对分数' : collectable(live) ? '待收 ' + live.win + ' 分'
      : !idle(live) ? '本局进行中' : state.carry ? '已留 ' + state.carry + ' 分'
      : '可退 ' + Math.floor(state.score / rate) + ' 币';
    el('paid-coin').disabled = !enabled || !canSettle;
    el('cashout').disabled = !enabled || !(collectable(live) || (canSettle && state.score >= rate));
    buttons.forEach(button => {
      button.disabled = !canPlay();
    });
  }

  function save(next) {
    state = storeState(next);
  }

  function commit(before, after, next) {
    if (stopped || live.score !== next.score || live.mirror !== next.score) throw Error('游戏余分校验失败');
    state = commitBalance(state, before, after, next);
  }

  function stop(error) {
    stopped = true;
    ready = false;
    message(error.message + '，已暂停操作，请刷新');
    paint();
  }

  function boot() {
    ready = false;
    retired = frame.contentDocument;
    source = live = null;
    frame.src = 'player.html?game=iqblocka&autostart=1&v=4';
    paint();
  }

  function command(op, target, { done = s => s.age >= 6, inputOnly = false } = {}) {
    const id = ++serial;
    return new Promise((resolve, reject) => {
      let timer, previousScore = live.score;
      function restartTimeout() {
        clearTimeout(timer);
        timer = setTimeout(() => {
          waiting = null;
          reject(Error('游戏分数确认超时'));
        }, 15000);
      }
      restartTimeout();
      waiting = s => {
        if (s.score !== previousScore) {
          previousScore = s.score;
          restartTimeout();
        }
        if (s.ack !== -id && !(s.ack === id && s.score === s.mirror && done(s))) return;
        clearTimeout(timer);
        waiting = null;
        // A refused key was never pressed. Don't replay it on a different hand.
        // Credit and clear still require positive confirmation before settlement.
        if (s.ack < 0 && !inputOnly) reject(Error('游戏状态已改变'));
        else resolve(s.ack === id);
      };
      frame.contentWindow.sendIq([id, op, live.score, target].join(' '));
    });
  }

  const credit = target => command('credit', target, { done: s => stable(s) && s.score === target });

  async function start() {
    if (live.score || live.mirror || !idle(live)) throw Error('游戏启动分数异常');
    if (state.score) await credit(state.score);
    ready = true;
    if (el('notice').textContent.startsWith('正在进入')) {
      message(state.score ? '已恢复 ' + state.score + ' 分' : '请投币后押分、发牌');
    }
    paint();
  }

  window.onIqFrame = (doc, values) => {
    if (stopped || doc === retired || doc !== frame.contentDocument || values.length !== 8 || !values.every(Number.isSafeInteger)) return;
    const [n, score, mirror, phase, bet, win, ack, age] = values;
    const prev = live;
    if (source && (source !== doc || n <= prev.n)) return;
    retired = null;
    source = doc;
    live = { n, score, mirror, phase, bet, win, ack, age };
    if (!prev) return void start().catch(stop);
    try {
      if (ready && !moving && score === mirror) {
        // Follow actual SCORE even when the player wins or loses. WIN is
        // pending until the game has transferred it, sometimes over many frames.
        if (score !== state.score) {
          if (!state.invested) throw Error('未投币时分数发生变化');
          save({ ...state, score });
        }
        if (!score && state.invested && stable(live)) {
          const lost = state;
          save(empty());
          window.CoinNetRank?.record(lost.member, lost.id, lost.invested, 0);
        }
        if (phase === 2 && prev.phase !== 2 && !UcgCoinTrial.consume(game)) throw Error('游客试玩次数已用完');
        if (phase === 7 && prev.phase !== 7) message(win ? '可收分、比倍或直接退币' : '本局结束');
        if (phase === 2 && prev.phase !== 2) message('');
      }
      waiting?.(live);
      if (ready && (prev.age < 6 || age === 0 || prev.score !== score || prev.mirror !== mirror)) paint();
    } catch (error) { stop(error); }
  };

  async function transfer(withdraw) {
    if (!usable() || el(withdraw ? 'cashout' : 'paid-coin').disabled) return;
    if (!withdraw && !UcgCoinTrial.check(game)) return;
    busy = true;
    paint();
    try {
      if (withdraw && collectable(live)) {
        message('正在收分…');
        await command('ArrowDown', 0, { done: stable });
      }
      if (!stable(live) || live.score !== state.score) return message('请等本局结束再操作');
      const amount = withdraw ? Math.floor(state.score / rate) : Number(el('coin-amount').value);
      if (withdraw && !amount) return message('不足 10 分，可继续游戏');
      if (!withdraw && ![1, 10, 100, 1000].includes(amount)) return;
      const target = state.score + state.carry + amount * rate;
      if (!withdraw && target > 999999) return message('分数过高，请先退币');
      await locked(async () => {
        const before = balance();
        if (!valid(before) || stopped || !stable(live) || live.score !== state.score || live.score !== live.mirror) {
          throw Error('余额或余分校验失败');
        }
        if (!withdraw && before < amount) return message('浏览币不足');
        const old = state;
        moving = true;
        paint();
        if (withdraw) {
          if (before + amount > (globalThis.UcgMemberAccess?.member?.isVip || globalThis.document?.documentElement?.dataset?.memberVip === "true" ? 9999999 : 999999)) return message('浏览币余额将超过上限，余分已保留');
          const carry = old.score % rate;
          await command('clear', 0, { done: s => !s.score && s.age >= 6 });
          commit(before, before + amount, empty(carry));
          message('已退 ' + amount + ' 浏览币' + (carry ? '，余 ' + carry + ' 分下次投币时接续' : ''));
          boot();

        } else {
          await credit(target);
          commit(before, before - amount, { ...old, score: target, carry: 0,
            invested: old.invested + amount, member: old.invested ? old.member : memberId() });
          message('已投 ' + amount + ' 币，增加 ' + amount * rate + ' 分' + (old.carry ? '，接续 ' + old.carry + ' 分' : ''));
        }
      });
    } catch (error) { stop(error); }
    finally { moving = busy = false; paint(); }
  }

  async function play(code) {
    if (!canPlay()) return;
    if ((code === 'KeyM' || code === 'Digit2') && [0, 1, 7].includes(live.phase) && !live.win && !UcgCoinTrial.check(game)) return;
    busy = true;
    paint();
    try {
      const collecting = code === 'ArrowDown' && collectable(live);
      const { score, win } = live;
      if (el('notice').textContent === refusedKey) message('');
      const accepted = await command(code, live.phase, { inputOnly: true });
      if (!accepted) message(refusedKey);
      else if (collecting && stable(live) && state.score === score + win) message('已收 ' + win + ' 分');
    } catch (error) { stop(error); }
    finally { busy = false; paint(); }
  }

  window.iqPlaying = () => ready && !stopped && !moving && !!live && !idle(live);
  buttons.forEach(button => button.onclick = () => void play(button.dataset.code));
  el('paid-coin').onclick = () => void transfer(false);
  el('cashout').onclick = () => void transfer(true);
  el('login').onclick = () => void UcgMemberAccess.login().then(paint).catch(e => message(e.message));
  window.addEventListener('ucg-member-access-changed', paint);
  window.addEventListener('storage', paint);
  window.addEventListener('beforeunload', event => {
    if (busy || (ready && !idle(live))) { event.preventDefault(); event.returnValue = ''; }
  });
  navigator.locks.request(sessionLock, { ifAvailable: true }, async lock => {
    if (!lock) return message('数字乐园已在另一个页面运行');
    const previous = await refundOnExit();
    if (previous) {
      state = previous.next;
      if (previous.amount) message('上次余分已退回 ' + previous.amount + ' 浏览币');
    } else if (Number(JSON.parse(localStorage.getItem('ucg-iqblocka-wallet-v1') || 'null')?.credit) > 0) {
      message('旧版仅记录投币数，未自动兑换。新投币按实际余分结算');
    }
    el('exit').onclick = async event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !idle(live) && !collectable(live)) return;
      event.preventDefault();
      if (busy) return;
      if (!el('cashout').disabled) await transfer(true);
      if (!stopped) location.assign(el('exit').href);
    };
    window.addEventListener('pagehide', () => {
      stopped = true;
      void refundOnExit().catch(() => {});
    });
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
    await UcgMemberAccess.check();
    boot();
    await new Promise(() => {});
  }).catch(stop);
})();
