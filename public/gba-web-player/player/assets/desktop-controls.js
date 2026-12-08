const actions = [
  { label: '上', bit: 6, key: 'KeyW', pad: 12 },
  { label: '下', bit: 7, key: 'KeyS', pad: 13 },
  { label: '左', bit: 5, key: 'KeyA', pad: 14 },
  { label: '右', bit: 4, key: 'KeyD', pad: 15 },
  { label: 'A', bit: 0, key: 'KeyK', pad: 1 },
  { label: 'B', bit: 1, key: 'KeyJ', pad: 0 },
  { label: 'L', bit: 9, key: 'KeyU', pad: 4 },
  { label: 'R', bit: 8, key: 'KeyI', pad: 5 },
  { label: 'SELECT', bit: 2, key: 'Digit2', pad: 8 },
  { label: '开始', bit: 3, key: 'Digit1', pad: 9 },
];

const storageKey = 'ucg999-gba-desktop-controls';
const keyName = code => code.replace(/^Key|^Digit/, '').replace(/^Numpad/, '小键盘 ');

export function bindDesktopControls({ canPlay, setButton, openSettings, focusGame }) {
  const dialog = document.getElementById('desktop-controls');
  const status = dialog.querySelector('[role="status"]');
  const keyboard = new Set();
  const active = new Set();
  const mappings = actions.map(({ key, pad }) => ({ key, pad }));
  const desktop = matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)');
  const controls = document.querySelector('.controls');
  const dpad = controls.querySelector('.dpad');
  let capture = null;
  let singleAction = null;
  let entryPoint = null;
  let previousPadButtons = new Set();
  let waitForNeutral = false;
  let canReadGamepads = typeof navigator.getGamepads === 'function';
  let resume = () => {};

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    actions.forEach(({ bit }, index) => {
      const entry = saved?.[bit];
      if (typeof entry?.key === 'string' && /^[A-Za-z0-9]{1,40}$/.test(entry.key)) mappings[index].key = entry.key;
      if (Number.isInteger(entry?.pad) && entry.pad >= 0 && entry.pad < 256) mappings[index].pad = entry.pad;
    });
  } catch {}

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(actions.map(({ bit }, index) => [bit, mappings[index]]))));
      status.textContent = '';
    } catch {
      status.textContent = '键位已应用，本次无法保存到浏览器。';
    }
  }

  const rows = actions.map(({ label }, index) => {
    const row = dialog.querySelector('tbody').insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    row.appendChild(heading);
    return ['key', 'pad'].map(type => {
      const button = document.createElement('button');
      button.type = 'button';
      button.addEventListener('click', () => {
        if (type === 'pad' && !canReadGamepads) {
          status.textContent = '此浏览器暂无法读取手柄。';
          return;
        }
        capture = { index, type };
        status.textContent = '';
        render();
      });
      row.insertCell().appendChild(button);
      return button;
    });
  });

  const keyLabels = actions.map(({ bit }, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gba-desktop-key-label';
    button.dataset.keyLabel = bit;
    button.addEventListener('click', () => showSettings(index, button));
    document.body.appendChild(button);
    return { button, target: controls.querySelector(`[data-key="${bit}"]`) };
  });

  function positionLabels() {
    if (!desktop.matches) return;
    const directionBox = dpad.getBoundingClientRect();
    keyLabels.forEach(({ button, target }, index) => {
      const { bit } = actions[index];
      const directional = bit >= 4 && bit <= 7;
      const box = directional ? directionBox : target.getBoundingClientRect();
      const { width, height } = button.getBoundingClientRect();
      let left = box.left + (box.width - width) / 2;
      let top = box.bottom + 5;
      if (bit === 6 || bit === 8) top = box.top - height - 5;
      if (bit === 4 || bit === 5) {
        left = bit === 4 ? box.right + 5 : box.left - width - 5;
        top = box.top + (box.height - height) / 2;
      }
      button.style.left = `${Math.max(4, Math.min(innerWidth - width - 4, left))}px`;
      button.style.top = `${Math.max(4, Math.min(innerHeight - height - 4, top))}px`;
    });
  }

  let positionPending = false;
  function schedulePosition() {
    if (positionPending || !desktop.matches) return;
    positionPending = true;
    requestAnimationFrame(() => { positionPending = false; positionLabels(); });
  }

  function render() {
    rows.forEach(([keyButton, padButton], index) => {
      const { key, pad } = mappings[index];
      const { label } = actions[index];
      const waitingForKey = capture?.index === index && capture.type === 'key';
      const waitingForPad = capture?.index === index && capture.type === 'pad';
      keyButton.closest('tr').hidden = singleAction !== null && singleAction !== index;
      keyButton.textContent = waitingForKey ? '请按键盘键…' : keyName(key);
      padButton.textContent = waitingForPad ? '请按手柄键…' : `按钮 ${pad}`;
      keyButton.setAttribute('aria-label', `${label} 键盘 ${keyButton.textContent}`);
      padButton.setAttribute('aria-label', `${label} 手柄 ${padButton.textContent}`);
      keyButton.setAttribute('aria-pressed', String(waitingForKey));
      padButton.setAttribute('aria-pressed', String(waitingForPad));
      const labelButton = keyLabels[index].button;
      labelButton.textContent = keyName(key);
      labelButton.title = `${label}：${keyName(key)}，点击改键`;
      labelButton.setAttribute('aria-label', labelButton.title);
    });
    schedulePosition();
  }

  function assign(value) {
    mappings[capture.index][capture.type] = value;
    capture = null;
    save();
    render();
  }

  function sync(buttons, directions) {
    const allowed = canPlay() && !dialog.open;
    actions.forEach(({ bit }, index) => {
      const { key, pad } = mappings[index];
      const down = allowed && (keyboard.has(key) || !waitForNeutral && (buttons.has(pad) || directions.has(bit)));
      if (down === active.has(bit)) return;
      if (down) active.add(bit);
      else active.delete(bit);
      setButton(bit, down);
    });
  }

  function reset() {
    keyboard.clear();
    active.clear();
    waitForNeutral = true;
  }

  let padDirections = new Set();
  window.addEventListener('keydown', event => {
    if (capture && event.code !== 'Tab') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === 'Escape') { capture = null; render(); }
      else if (capture.type === 'key' && !event.repeat && event.code && event.code !== 'Unidentified') assign(event.code);
      return;
    }
    if (!canPlay() || dialog.open || event.ctrlKey || event.metaKey || event.altKey || !mappings.some(entry => entry.key === event.code)) return;
    event.preventDefault();
    if (!event.repeat) keyboard.add(event.code);
    sync(previousPadButtons, padDirections);
  }, true);
  window.addEventListener('keyup', event => {
    if (!keyboard.delete(event.code)) return;
    event.preventDefault();
    sync(previousPadButtons, padDirections);
  }, true);

  function connectedPads() {
    if (!canReadGamepads) return [];
    try {
      return navigator.getGamepads();
    } catch {
      canReadGamepads = false;
      if (capture?.type === 'pad') {
        capture = null;
        render();
        status.textContent = '此浏览器暂无法读取手柄。';
      }
      return [];
    }
  }

  function poll() {
    const buttons = new Set();
    padDirections = new Set();
    if (!document.hidden && (dialog.open || canPlay())) {
      for (const pad of connectedPads()) {
        if (!pad?.connected) continue;
        pad.buttons.forEach((button, index) => { if (button.pressed) buttons.add(index); });
        if (pad.axes[0] < -.35) padDirections.add(5);
        if (pad.axes[0] > .35) padDirections.add(4);
        if (pad.axes[1] < -.35) padDirections.add(6);
        if (pad.axes[1] > .35) padDirections.add(7);
      }
    }
    if (capture?.type === 'pad') {
      const button = [...buttons].find(index => !previousPadButtons.has(index));
      if (button !== undefined) assign(button);
    }
    if (!buttons.size && !padDirections.size && canPlay() && !dialog.open) waitForNeutral = false;
    previousPadButtons = buttons;
    sync(buttons, padDirections);
    requestAnimationFrame(poll);
  }

  function showSettings(index = null, trigger = null) {
    if (dialog.open) return;
    singleAction = index;
    entryPoint = trigger;
    capture = index === null ? null : { index, type: 'key' };
    status.textContent = '';
    resume = openSettings();
    render();
    dialog.showModal();
    if (index !== null) rows[index][0].focus();
  }
  document.querySelector('[data-action="operation-settings"]').addEventListener('click', () => showSettings());
  dialog.querySelector('[data-action="reset-inputs"]').addEventListener('click', () => {
    actions.forEach(({ key, pad }, index) => { mappings[index] = { key, pad }; });
    capture = null;
    save();
    render();
  });
  dialog.addEventListener('close', () => {
    capture = null;
    singleAction = null;
    resume();
    if (entryPoint?.getClientRects().length) entryPoint.focus();
    else focusGame();
    entryPoint = null;
  });
  window.addEventListener('resize', schedulePosition);
  desktop.addEventListener('change', schedulePosition);
  new MutationObserver(schedulePosition).observe(controls, { subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  new MutationObserver(schedulePosition).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  render();
  requestAnimationFrame(poll);
  return reset;
}
