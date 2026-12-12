(() => {
  'use strict';
  const names = { 'arcade-cjbq':'cjbq', 'arcade-xydn':'xydn', 'arcade-cjddzsp':'cjddzsp', 'arcade-sdmg2641c':'sdmg2p', 'arcade-tenkaibb':'tenkai', 'arcade-mjelctrb':'mjelct', 'arcade-mjelct3b':'mjelct', 'arcade-lthyp':'lthyp', 'arcade-mgdh':'mgdh', 'arcade-jbell':'jbell', 'arcade-xypmd':'xypmd', 'arcade-chessc2':'chessc2', 'arcade-tswxp':'tswxp', 'arcade-klxyj':'klxyj104cn', 'arcade-sdmg2p':'sdmg2p', 'arcade-ougonhai':'ougon', 'arcade-tarzanc':'tarzanc', 'arcade-mahjong':'wlcc' };
  const game = names[location.pathname.split('/')[1]];
  if (!game) return;
  let confirmed = false, observedIdle = false, startUntil = 0, roundUntil = 0, lastCredit = null, wagerCredit = null;
  const nativeName = (game === 'xydn' || game === 'cjbq') ? 'cjddzsp' : location.pathname.startsWith('/arcade-sdmg2641c/') ? 'sdmg641' : game;
  const read = () => game === 'tarzanc' ? window.tarzanGame : window[nativeName + 'Native']?.read();
  const playing = state => !!state && (
    game === 'cjbq' ? state.bet > 0 && !!window.cjddzspWallet?.rankState?.().active :
    game === 'xydn' || game === 'cjddzsp' ? state.stage === 5 && !!window.cjddzspWallet?.rankState?.().active :
    game === 'tenkai' ? [8,16].includes(state.mode) : game === 'mjelct' ? state.phase === 2 :
    game === 'sdmg2p' && nativeName === 'sdmg641' ? state.phase === 2 :
    game === 'ougon' && window.MahjongChallenge ? !window.MahjongChallenge.isIdle() :
    game === 'jbell' ? state.spinning : game === 'tswxp' ? state.stage === 5 : !!(state.inHand || state.bet));
  function sample() {
    const state = read();
    if (!state) return;
    const active = playing(state);
    if (!active) { confirmed = false; observedIdle = true; }
    else if (!observedIdle && !roundUntil) confirmed = true; // Restoring a hand permits finishing it.
    if (!active && roundUntil && wagerCredit !== null && state.credit > wagerCredit) wagerCredit = state.credit;
    // A pending wager may already set bet>0. Count its actual debit, not its UI edge.
    const dealt = (game === 'cjbq' || game === 'xydn' || game === 'cjddzsp') && active && state.bet > 0;
    if (active && !confirmed && performance.now() < roundUntil && wagerCredit !== null && (dealt || state.credit < wagerCredit)) {
      window.UcgCoinTrial.consume(game);roundUntil = 0;confirmed = true;
    }
  }
  // Observe native state, so rejected keys, deposits and repeated key presses are not rounds.
  setInterval(sample, 40);
  function allow(code) {
    sample();
    const starts = game === 'wlcc' ? ['Digit1','AltLeft'] : ['Digit1','Digit3','KeyM'];
    const state=read();
    if (confirmed && playing(state) || state?.win>0) return true;
    const wagerKeys = game === 'wlcc' ? [] : ['ControlLeft','AltLeft','Space','KeyZ','KeyX','KeyC','KeyQ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
    if (!starts.includes(code) && !wagerKeys.includes(code)) return true;
    // Keep the fifth round playable until native settlement; prevent creating a sixth wager.
    if (!window.UcgCoinTrial.check(game)) return false;
    if (playing(state) && performance.now() >= roundUntil && wagerCredit !== null && state.credit < wagerCredit) {
      return true;
    }
    const allowed = true;
    if (allowed) {
      if(performance.now()>=roundUntil)wagerCredit=state?.credit??null;
      roundUntil = performance.now() + 30000;
    }
    if (allowed && game === 'wlcc' && code === 'Digit1') startUntil = performance.now() + 3000;
    return allowed;
  }
  window.addEventListener('keydown', event => {
    if (event.target?.closest?.('input,select,textarea,[contenteditable="true"]')) return;
    if (allow(event.code)) return;
    event.preventDefault();event.stopImmediatePropagation();
    window.tswxpAuto?.stop();
  }, true);
  window.UcgCoinTrial.allowInput = allow;
  // Exposed for native adapters which report state directly from the emulation frame.
  window.UcgCoinTrial.nativeSample = sample;
  window.UcgCoinTrial.wlccCredit = credit => {
    if (lastCredit !== null && credit < lastCredit && performance.now() < startUntil) {
      window.UcgCoinTrial.consume(game);startUntil = 0;
    }
    lastCredit = credit;
  };
})();
