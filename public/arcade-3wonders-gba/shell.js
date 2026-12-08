(function () {
  'use strict';
  var boot = document.getElementById('offlineBoot');
  var status = document.getElementById('player-status');
  var dpad = document.querySelector('.dpad');
  var directions = ['right', 'left', 'down', 'up'];
  var held = new Map();
  var haptic = true;
  var buttons = { 0: 'p1:4', 1: 'p1:5', 2: 'sys:0', 3: 'sys:4' };

  function feedback() {
    if (haptic && navigator.vibrate) navigator.vibrate(10);
  }
  function bind(element, update) {
    element.addEventListener('pointerdown', function (event) {
      if (!machine || held.has(element)) return;
      event.preventDefault();
      held.set(element, event.pointerId);
      element.setPointerCapture(event.pointerId);
      update(event);
      feedback();
    });
    element.addEventListener('pointermove', function (event) {
      if (held.get(element) === event.pointerId) update(event);
    });
    function release(event) {
      if (held.get(element) !== event.pointerId) return;
      held.delete(element);
      update(null);
    }
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
      element.addEventListener(type, release);
    });
  }
  bind(dpad, function (event) {
    var rect = dpad.getBoundingClientRect();
    var x = event ? (event.clientX - rect.left) / rect.width - .5 : 0;
    var y = event ? (event.clientY - rect.top) / rect.height - .5 : 0;
    var ax = Math.abs(x), ay = Math.abs(y);
    var active = [x > .10 && ax >= ay * .62, x < -.10 && ax >= ay * .62,
      y > .10 && ay >= ax * .62, y < -.10 && ay >= ax * .62];
    directions.forEach(function (name, index) {
      setInputToken('p1:' + index, active[index]);
      dpad.querySelector('.' + name).classList.toggle('pressed', active[index]);
    });
  });
  document.querySelectorAll('.action[data-key],.system-buttons [data-key]').forEach(function (button) {
    bind(button, function (event) {
      setInputToken(buttons[button.dataset.key], Boolean(event));
      button.classList.toggle('pressed', Boolean(event));
    });
  });
  function releaseAll() {
    held.clear();
    heldKeys.clear();
    Object.keys(KEYMAP).forEach(function (code) { setInputToken(KEYMAP[code], false); });
    document.querySelectorAll('.pressed').forEach(function (button) { button.classList.remove('pressed'); });
  }
  window.addEventListener('blur', releaseAll);
  window.addEventListener('orientationchange', releaseAll);
  document.addEventListener('visibilitychange', function () { if (document.hidden) releaseAll(); });
  ['contextmenu', 'dblclick', 'gesturestart', 'gesturechange', 'gestureend', 'touchmove'].forEach(function (type) {
    document.addEventListener(type, function (event) { if (event.cancelable) event.preventDefault(); }, { passive: false });
  });
  boot.onclick = async function () {
    boot.disabled = true;
    boot.textContent = '正在加载…';
    ensureAudio();
    await loadSet({ name: '3wonders.zip' });
    if (machine) {
      if (!running) toggleRun();
      document.getElementById('welcome').hidden = true;
    } else {
      boot.textContent = '加载失败，重试';
      boot.disabled = false;
    }
  };
  var palette = [['#dddde0', '#b8b8bd'], ['#d6f6e9', '#9ed9cf'], ['#efe1fb', '#c5b0e8'], ['#ffe4ea', '#ebb2c4'], ['#686871', '#3d3d44']];
  var theme = 0;
  var speed = 0;
  var speeds = [1, 2, 5];
  document.querySelectorAll('[data-action]').forEach(function (button) {
    button.onclick = async function () {
      switch (button.dataset.action) {
        case 'orientation':
          releaseAll();
          button.textContent = document.body.classList.toggle('manual-landscape') ? '竖屏' : '横屏';
          break;
        case 'haptic':
          haptic = !haptic;
          button.textContent = haptic ? '振动开' : '振动关';
          button.setAttribute('aria-pressed', String(haptic));
          feedback();
          break;
        case 'sound':
          await toggleAudio();
          button.textContent = audioWanted ? '声音开' : '声音关';
          button.setAttribute('aria-pressed', String(audioWanted));
          break;
        case 'shell-color':
          theme = (theme + 1) % palette.length;
          document.querySelector('.console-shell').style.background = 'linear-gradient(145deg,' + palette[theme].join(',') + ')';
          document.body.style.background = palette[theme][1];
          break;
        case 'speed':
          if (!machine) return;
          speed = (speed + 1) % speeds.length;
          runtimeSpeed = speeds[speed];
          button.textContent = speed === 1 ? '加速x5' : speed === 2 ? '恢复原速' : '加速x2';
          break;
        case 'screenshot':
          if (!machine) return;
          document.getElementById('screen').toBlob(function (blob) {
            if (!blob) return;
            var link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = '3-wonders.png';
            link.click();
            setTimeout(function () { URL.revokeObjectURL(link.href); }, 10000);
          });
          break;
      }
    };
  });
  status.textContent = '离线测试版 · 存档和录制暂未启用';
})();
