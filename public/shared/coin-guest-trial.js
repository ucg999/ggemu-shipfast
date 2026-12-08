(() => {
  'use strict';
  const LIMIT = 5, PREFIX = 'ucg-coin-guest-rounds-v1:';
  let dialog;
  const member = () => !!window.UcgMemberAccess?.member?.id;
  function count(game) {
    try { const value = Number(localStorage.getItem(PREFIX + game)); return Number.isSafeInteger(value) && value >= 0 ? Math.min(LIMIT, value) : LIMIT; }
    catch { return LIMIT; }
  }
  function prompt() {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.style.cssText = 'max-width:340px;width:85vw;padding:22px;border:1px solid #d5b466;border-radius:12px;background:#25272b;color:white;font:14px system-ui';
      dialog.innerHTML = '<p>本款游戏的 5 局游客试玩已用完，登录账号后可继续玩。当前余币仍可退回。</p><button data-login>登录账号</button> <button data-close>返回游戏</button>';
      dialog.querySelector('[data-close]').onclick = () => dialog.close();
      dialog.querySelector('[data-login]').onclick = () => void window.UcgMemberAccess.login().then(() => dialog.close()).catch(() => {});
      document.body.append(dialog);
    }
    if (!dialog.open) dialog.showModal();
  }
  const api = window.UcgCoinTrial = {
    count, remaining: game => Math.max(0, LIMIT - count(game)),
    allowed(game) { return member() || count(game) < LIMIT; },
    check(game) { if (api.allowed(game)) return true; prompt(); return false; },
    consume(game) {
      if (member()) return true;
      if (!api.check(game)) return false;
      try { localStorage.setItem(PREFIX + game, String(count(game) + 1)); return true; }
      catch { prompt(); return false; }
    },
  };
})();
