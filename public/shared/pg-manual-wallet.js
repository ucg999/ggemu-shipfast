(() => {
  'use strict';
  if (document.documentElement.dataset.manualWallet !== 'true') return;
  const dialog = document.getElementById('funding-dialog');
  const opener = document.getElementById('open-funding');
  const closer = document.getElementById('close-funding');
  const notice = document.getElementById('notice');
  const status = document.getElementById('funding-status');
  if (!dialog || !opener || !closer) return;
  const amount = document.getElementById('funding-amount');
  const boundAmountNodes = new WeakSet();
  const watchedDocuments = new WeakSet();
  let watchedFrame = null;
  let shown = false;
  let playable = false;
  let walletState;
  let waitTimer;
  opener.disabled = true;

  // The supermarket wallet can finish before the game or its device check.
  // Wait for the native controls once, not for every later menu or spin.
  function syncStartup() {
    const state = walletState;
    if (!state?.owned || !state.ready) return;
    if (!playable) {
      const game = document.getElementById('screen')?.contentWindow;
      if (!game?.__PG_OFFLINE__?.gameReady) {
        if (!waitTimer) waitTimer = setTimeout(() => {
          waitTimer = undefined;
          syncStartup();
        }, 200);
        return;
      }
      playable = true;
      opener.disabled = false;
      bindNativeAmount();
    }
    if (!shown && !state.busy && !state.spinning && !state.active) open();
  }

  function bindNativeAmount() {
    try {
      const frame = document.getElementById('screen');
      if (frame && frame !== watchedFrame) {
        watchedFrame = frame;
        frame.addEventListener('load', bindNativeAmount);
      }
      const nativeDocument = frame?.contentDocument;
      if (nativeDocument && !watchedDocuments.has(nativeDocument)) {
        // Some games replace the frame or build the footer after wallet readiness.
        nativeDocument.addEventListener('pointerdown', bindNativeAmount, true);
        nativeDocument.addEventListener('touchstart', bindNativeAmount, true);
        watchedDocuments.add(nativeDocument);
      }
      const game = frame?.contentWindow;
      const button = game?.__require?.('SettingMenuHelper')?.settingMenuHelper?.settingInfoFooter?.walletButton;
      if (!button?.node) return;
      // Reuse the native balance hit area without opening the original profile/cashier menu.
      button.clickEvents = (button.clickEvents || []).filter(event => !['openUserProfileMenu', 'openWalletMenu'].includes(event.handler));
      if (boundAmountNodes.has(button.node)) return;
      button.node.on('click', open);
      boundAmountNodes.add(button.node);
    } catch { /* The game may still be loading; the visible amount button remains available. */ }
  }
  function open() {
    if (!playable) return;
    shown = true;
    bindNativeAmount();
    if (!dialog.open) dialog.showModal();
  }
  function update(state) {
    if (!state) return;
    const credit = Number.isFinite(Number(state.credit)) ? Number(state.credit) : 0;
    if (amount) amount.textContent = credit.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    opener.setAttribute('aria-label', `游戏余币 ${credit.toFixed(2)}，点击选择投币`);
    bindNativeAmount();
    dialog.setAttribute('aria-busy', state.busy ? 'true' : 'false');
    // Browser coins can be ready while the account is still connecting.
    walletState = state;
    syncStartup();
  }
  function mirrorNotice() {
    if (status && notice) status.textContent = notice.textContent;
  }
  opener.addEventListener('click', open);
  closer.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    shown = true;
    opener.focus({ preventScroll: true });
  });
  document.getElementById('open-bets')?.addEventListener('click', event => {
    if (!event.currentTarget.disabled) dialog.close();
  });
  // Reject repeated activations without interfering with the native amount select.
  dialog.addEventListener('click', event => {
    if (event.detail > 1 && event.target.closest('#paid-coin, #cashout, #exit-game')) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  dialog.addEventListener('keydown', event => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ') && event.target.closest('button')) event.preventDefault();
  });
  window.addEventListener('pg-wallet-state', event => update(event.detail));
  window.addEventListener('resize', bindNativeAmount);
  bindNativeAmount();
  if (notice && status) new MutationObserver(mirrorNotice).observe(notice, { childList: true, characterData: true, subtree: true });
  mirrorNotice();
  // The member gate can load this script before or after the wallet.
  const wallet = window.mahjongWaysWallet || window.wildBanditoWallet || window.emojiRichesWallet || window.supermarketSpreeWallet;
  if (typeof wallet?.state === 'function') update(wallet.state());
})();
