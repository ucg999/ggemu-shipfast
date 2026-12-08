(() => {
  'use strict';
  const names = { 'arcade-tenkaibb':'tenkai', 'arcade-mjelctrb':'mjelct', 'arcade-mjelct3b':'mjelct', 'arcade-lthyp':'lthyp', 'arcade-mgdh':'mgdh', 'arcade-jbell':'jbell', 'arcade-xypmd':'xypmd', 'arcade-chessc2':'chessc2', 'arcade-tswxp':'tswxp', 'arcade-klxyj':'klxyj104cn', 'arcade-sdmg2p':'sdmg2p', 'arcade-ougonhai':'ougon', 'arcade-tarzanc':'tarzanc', 'arcade-mahjong':'wlcc' };
  const game = names[location.pathname.split('/')[1]];
  if (!game) return;
  let previous = false, startUntil = 0, roundUntil = 0, lastCredit = null, wagerCredit = null;
  const read = () => game === 'tarzanc' ? window.tarzanGame : window[game + 'Native']?.read();
  const playing = state => !!state && (game === 'jbell' ? state.spinning : game === 'tswxp' ? state.stage === 5 : !!(state.inHand || state.bet));
  function sample() {
    const state = read();
    if (!state) return;
    const active = playing(state);
    if (active && !previous && performance.now() < roundUntil && wagerCredit !== null && state.credit < wagerCredit) {
      window.UcgCoinTrial.consume(game);roundUntil = 0;
    }
    previous = active;
  }
  // Observe native state, so rejected keys, deposits and repeated key presses are not rounds.
  setInterval(sample, 40);
  function allow(code) {
    sample();
    const starts = game === 'wlcc' ? ['Digit1','AltLeft'] : ['Digit1','Digit3','KeyM'];
    if (!starts.includes(code)) return true;
    const state=read();
    if (playing(state) || state?.win>0 || (game==='jbell'&&state?.bet) || (game==='tswxp'&&state?.wager)) {
      if (window.UcgCoinTrial.allowed(game)) roundUntil=performance.now()+3000;
      return true;
    }
    const allowed = window.UcgCoinTrial.check(game);
    if (allowed) {
      if(performance.now()>=roundUntil)wagerCredit=state?.credit??null;
      roundUntil = performance.now() + 3000;
    }
    if (allowed && game === 'wlcc' && code === 'Digit1') startUntil = performance.now() + 3000;
    return allowed;
  }
  window.addEventListener('keydown', event => {
    if (allow(event.code)) return;
    event.preventDefault();event.stopImmediatePropagation();
    window.tswxpAuto?.stop();
  }, true);
  // Exposed for native adapters which report state directly from the emulation frame.
  window.UcgCoinTrial.nativeSample = sample;
  window.UcgCoinTrial.wlccCredit = credit => {
    if (lastCredit !== null && credit < lastCredit && performance.now() < startUntil) {
      window.UcgCoinTrial.consume(game);startUntil = 0;
    }
    lastCredit = credit;
  };
})();
