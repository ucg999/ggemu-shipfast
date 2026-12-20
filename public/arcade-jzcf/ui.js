(() => {
  'use strict';
  const layout = window.JZCF_LAYOUT, artwork = document.getElementById('artwork'), status = document.getElementById('status');
  const digits = new Array(48), leds = new Array(72), lastDigits = new Uint8Array(48), lastLeds = new Uint8Array(72).fill(1);
  const position = (element, bounds) => Object.assign(element.style, { left: bounds.x / layout.width * 100 + '%', top: bounds.y / layout.height * 100 + '%', width: bounds.width / layout.width * 100 + '%', height: bounds.height / layout.height * 100 + '%' });
  const ledClasses = { led: 'led-rect', ledx: 'led-disc', ledy: 'led-yellow', ledb: 'led-blue' };
  for (const item of layout.elements) {
    let element;
    if (item.ref.startsWith('background')) { element = document.createElement('img'); element.className = 'artwork-layer'; element.src = 'assets/artwork/' + item.ref + '.png'; element.alt = ''; element.draggable = false; }
    else if (item.ref === 'digit') { element = window.JzcfSevenSegment.create(); const index = Number(item.name.slice(5)); digits[index] = element; element.dataset.digit = String(index); window.JzcfSevenSegment.update(element, 0); }
    else { element = document.createElement('i'); element.className = 'machine-led ' + ledClasses[item.ref]; const index = Number(item.name.slice(3)); leds[index] = element; element.dataset.led = String(index); }
    position(element, item.bounds); artwork.append(element);
  }
  const bets = ['BAR','蓝色图案','星星','西瓜','铃铛','葡萄','橙子','苹果'];
  // These are web touch targets over the eight painted buttons. The original
  // .lay has no click/port declarations; the driver defines Bet 1..8 separately.
  // Real native presses confirm Bet1 updates digit14/15 (left BAR), while
  // Bet8 updates digit0/1 (right apple); preserve the driver's bit numbering.
  const lefts = [120,293,467,640,812,984,1157,1329];
  for (let bit = 0; bit < 8; bit++) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'bet-hit'; button.dataset.bit = String(bit);
    button.setAttribute('aria-label', bets[bit] + '押注（Bet ' + (bit + 1) + '）'); button.title = bets[bit] + ' · 数字键 ' + (bit + 1);
    position(button, { x: lefts[bit], y: 1543, width: 160, height: 225 }); document.getElementById('bet-controls').append(button);
  }
  const buttons = [...document.querySelectorAll('[data-bit]')], pointers = new Map(), releases = new Map(), keys = new Map(), pulses = new Map();
  let ready = false, frames = 0, actionBusy = false, walletBusy = false;
  const nativeSettling = () => window.Module?.jzcfWalletState?.active === true && window.Module.jzcfWalletState.collect !== true;
  const walletReady = () => {
    const wallet = window.JzcfWallet;
    try { return !!wallet && (typeof wallet.ready === 'function' ? wallet.ready() === true : wallet.ready === true); } catch { return false; }
  };
  const canPlay = () => {
    if (!ready || actionBusy || walletBusy || !walletReady()) return false;
    try { return window.JzcfWallet.canPlay() === true; } catch { return false; }
  };
  const walletActionAllowed = name => {
    const wallet = window.JzcfWallet;
    if (actionBusy || walletBusy || typeof wallet?.[name] !== 'function' || typeof wallet.canAction !== 'function' || (name !== 'exit' && (!ready || !walletReady()))) return false;
    try { return wallet.canAction(name) === true; } catch { return false; }
  };
  const canPress = bit => {
    if (!canPlay() || bit < 0 || bit > 12) return false;
    if (bit >= 8 && bit <= 10 && nativeSettling()) return false;
    if (bit !== 8) return true;
    try { return window.JzcfWallet.canStart() === true; } catch { return false; }
  };
  let previousGuessMask = 0, guessRejected = false;
  const applyInputs = () => {
    let mask = 0;
    if (canPlay()) for (const bit of [...pointers.values()].map(item => item.bit).concat([...keys.values(), ...pulses.keys()])) mask |= 1 << bit;
    if (nativeSettling()) mask &= ~0x700;
    const guess = mask & 0x600;
    if (!guess) guessRejected = false;
    if (guess && !previousGuessMask && window.Module?.jzcfWalletState?.collect) {
      try { window.JzcfFairGuess.prepare(HEAPU8, guess); window.JzcfWallet.markGuess(); }
      catch (error) { status.textContent = error.message; guessRejected = true; }
    }
    if ((mask & 0x1800) && !guess && window.Module?.jzcfWalletState?.collect) window.JzcfFairGuess.restore(HEAPU8);
    if (mask & 0x1100) window.JzcfWallet.cancelGuess();
    if (guessRejected) mask &= ~0x600;
    previousGuessMask = guess;
    // Coin and payout use the wallet's atomic command bridge, never UI bits.
    if (window.Module) window.Module.jzcfInput = mask & 0x1fff;
    for (const button of buttons) button.classList.toggle('held', !!(mask & (1 << Number(button.dataset.bit))));
  };
  function releaseInputs() { pointers.clear(); keys.clear(); for (const timer of [...pulses.values(), ...releases.values()]) clearTimeout(timer); pulses.clear(); releases.clear(); applyInputs(); }
  function resumeAudio() { window.JzcfPlayer?.resumeAudio?.(); }
  function pulse(bit) {
    if (pulses.has(bit) || !canPress(bit)) return;
    if (bit === 11 && !window.JzcfWallet.takeLeftMove()) return;
    resumeAudio(); pulses.set(bit, setTimeout(() => { pulses.delete(bit); applyInputs(); }, 140)); applyInputs();
  }
  for (const button of buttons) {
    const bit = Number(button.dataset.bit); button.disabled = true;
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !canPress(bit)) return;
      if (bit === 11) { event.preventDefault(); pulse(bit); return; }
      event.preventDefault(); resumeAudio();
      clearTimeout(releases.get(event.pointerId)); releases.delete(event.pointerId);
      pointers.set(event.pointerId, { bit, since: performance.now(), releasing: false }); button.setPointerCapture(event.pointerId); applyInputs();
    });
    for (const name of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(name, event => {
      const held = pointers.get(event.pointerId); if (!held || (name === 'lostpointercapture' && held.releasing)) return;
      const remaining = name === 'pointerup' ? Math.max(0, 120 - (performance.now() - held.since)) : 0;
      if (remaining) { held.releasing = true; releases.set(event.pointerId, setTimeout(() => { releases.delete(event.pointerId); if (pointers.get(event.pointerId) === held) pointers.delete(event.pointerId); applyInputs(); }, remaining)); }
      else { clearTimeout(releases.get(event.pointerId)); releases.delete(event.pointerId); pointers.delete(event.pointerId); applyInputs(); }
    });
    button.addEventListener('click', event => { if (event.detail === 0 && canPlay()) pulse(bit); });
    button.addEventListener('contextmenu', event => event.preventDefault());
  }
  function refreshControls(state) {
    if (state && typeof state.busy === 'boolean') walletBusy = state.busy;
    const enabled = canPlay();
    for (const button of buttons) {
      const bit = Number(button.dataset.bit);
      button.disabled = !enabled || (bit >= 8 && bit <= 10 && nativeSettling());
      if (bit === 8) button.textContent = nativeSettling() ? '开奖中' : window.Module?.jzcfWalletState?.collect ? '收分' : '开始 / 收分';
    }
    applyInputs();
    if (!enabled) releaseInputs();
    for (const [id, action] of [['paid-coin','fund'],['cashout','cashout'],['exit-game','exit']]) document.getElementById(id).disabled = !walletActionAllowed(action);
    document.getElementById('coin-amount').disabled = actionBusy || walletBusy;
    document.getElementById('coin-source').disabled = actionBusy || walletBusy;
  }
  async function walletAction(name) {
    if (!walletActionAllowed(name)) return;
    const amount = Number(document.getElementById('coin-amount').value);
    if (name === 'fund' && ![1,10,100,1000].includes(amount)) return;
    releaseInputs(); resumeAudio(); actionBusy = true; refreshControls();
    try { await (name === 'fund' ? window.JzcfWallet.fund(amount) : window.JzcfWallet[name]()); }
    catch (error) { status.textContent = error?.message || '操作暂未完成，请重试'; }
    finally { actionBusy = false; refreshControls(); }
  }
  for (const [id, action] of [['paid-coin','fund'],['cashout','cashout'],['exit-game','exit']]) document.getElementById(id).addEventListener('click', () => { void walletAction(action); });
  window.addEventListener('jzcf-wallet-state', event => refreshControls(event.detail));
  const keyBits = { Enter:8, Space:8, ArrowUp:9, ArrowDown:10, ArrowLeft:11, ArrowRight:12 };
  for (let i = 1; i <= 8; i++) { keyBits['Digit' + i] = i - 1; keyBits['Numpad' + i] = i - 1; }
  window.addEventListener('keydown', event => {
    if (document.getElementById('ranks')?.open) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.('input,select,textarea,summary') || (event.target.closest?.('button') && ['Enter','Space'].includes(event.code))) return;
    if (event.code === 'KeyC' || event.code === 'KeyR') { event.preventDefault(); if (!event.repeat) void walletAction(event.code === 'KeyC' ? 'fund' : 'cashout'); return; }
    const bit = keyBits[event.code]; if (!canPlay() || bit === undefined) return;
    event.preventDefault(); if (event.repeat || !canPress(bit)) return; if (bit === 11) return pulse(bit); resumeAudio(); keys.set(event.code, bit); applyInputs();
  });
  window.addEventListener('keyup', event => { if (keys.delete(event.code)) { event.preventDefault(); applyInputs(); } });
  window.addEventListener('blur', releaseInputs); window.addEventListener('pagehide', releaseInputs);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseInputs(); });
  window.updateJzcfOutputs = (digitValues, ledValues) => {
    if (!digitValues || digitValues.length !== 48 || !ledValues || ledValues.length !== 72) return false;
    lastDigits.set(digitValues); lastLeds.set(ledValues);
    for (let i = 0; i < 48; i++) if (digits[i]) window.JzcfSevenSegment.update(digits[i], lastDigits[i]);
    for (let i = 0; i < 72; i++) if (leds[i]) leds[i].classList.toggle('lit', lastLeds[i] === 0);
    frames++; document.getElementById('machine').dataset.outputFrames = String(frames); return true;
  };
  window.JzcfUI = {
    setReady(value) { ready = !!value; refreshControls(); },
    setStatus(text) { status.textContent = String(text || ''); },
    releaseInputs,
    refreshControls,
    outputs() { return { digits: Array.from(lastDigits), leds: Array.from(lastLeds), frames }; },
    inputMap: { bet1:0,bet2:1,bet3:2,bet4:3,bet5:4,bet6:5,bet7:6,bet8:7,start:8,high:9,low:10,left:11,right:12 },
  };
  refreshControls();
})();
