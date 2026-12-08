(() => {
  'use strict';
  const button = document.getElementById('golden-deal');
  const status = document.getElementById('account-status');
  let armed = false;

  function available() {
    const game = window.__arcadeGame;
    const wallet = window.ougonWallet;
    const value = window.ougonNative?.read();
    return !!(game?.loaded && !game.paused && !document.hidden &&
      !window.ougonSessionClosing && wallet?.canPlay() &&
      !wallet.state().busy && value && !value.bet &&
      window.Module?.ramPtr && Module.ramLength === 8192 &&
      !document.querySelector('dialog[open]'));
  }

  button.onclick = async () => {
    if (!available() || armed) return;
    button.disabled = true;
    await window.ougonWallet.golden();
    armed = !!window.ougonGoldenArmed;
    render();
  };

  function render() {
    if (armed && window.Module?.ramPtr &&
      HEAPU8[Module.ramPtr + 0xa6f] === 1) {armed = false; window.ougonGoldenArmed=false;}
    button.disabled = armed || !available();
    button.textContent = armed ? '黄金牌已准备' : '黄金牌 · 10币/次';
  }

  setInterval(render, 250);
  render();
})();
