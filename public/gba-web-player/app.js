(function () {
  "use strict";

  // Emulator core: gbajs2, GPL-2.0.

  function updateVisibleViewport() {
    var viewport = window.visualViewport;
    var width = viewport ? viewport.width : window.innerWidth;
    var height = viewport ? viewport.height : window.innerHeight;
    var style = document.documentElement.style;
    style.setProperty('--gba-visible-width', width + 'px');
    style.setProperty('--gba-visible-height', height + 'px');
    style.setProperty('--gba-visible-left', (viewport ? viewport.offsetLeft : 0) + 'px');
    style.setProperty('--gba-visible-top', (viewport ? viewport.offsetTop : 0) + 'px');
    document.body.classList.toggle('gba-landscape', width > height);
    window.dispatchEvent(new Event('gba-visible-viewport-change'));
  }
  updateVisibleViewport();
  window.addEventListener('resize', updateVisibleViewport);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateVisibleViewport);
    window.visualViewport.addEventListener('scroll', updateVisibleViewport);
  }

  var gba = null;
  window.GGEMU_GAME_RUNNING = function () { return !!gba && !!gba.rom && !gba.paused; };
  var soundEnabled = true;
  var stateSlots = [null, null, null];
  var pendingSnapshots = [null, null];
  var loadingStoredSlots = false;
  var speedMultiplier = 1;
  var statusTimer = 0;
  var keyPressCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var mediaRecorder = null;
  var recordCountdownTimer = 0;
  var pausedForVisibility = false;
  var minimumTapDuration = 55;
  var buttonSoundEnabled = true;
  var hapticsEnabled = true;
  var lastHapticTime = 0;
  var rapidFireLevel = 0;
  var rapidTimer = 0;
  var rapidPhase = true;
  var controlResetters = [];
  var lowFpsSamples = 0;
  var preferences = {};
  try { preferences = JSON.parse(localStorage.getItem('ucg999-gba-preferences') || '{}') || {}; } catch (error) {}
  if (typeof preferences !== 'object' || Array.isArray(preferences)) preferences = {};
  soundEnabled = preferences.sound !== false;
  hapticsEnabled = preferences.haptics !== false;
  buttonSoundEnabled = preferences.buttonSound !== false;
  rapidFireLevel = [0, 1, 2, 3].includes(preferences.rapid) ? preferences.rapid : 0;
  speedMultiplier = [1, 2, 5].includes(preferences.speed) ? preferences.speed : 1;

  function savePreferences() {
    preferences.sound = soundEnabled;
    preferences.haptics = hapticsEnabled;
    preferences.buttonSound = buttonSoundEnabled;
    preferences.rapid = rapidFireLevel;
    preferences.speed = speedMultiplier;
    preferences.rotated = document.body.classList.contains('manual-landscape');
    try { localStorage.setItem('ucg999-gba-preferences', JSON.stringify(preferences)); } catch (error) {}
  }

  function restorePreferences() {
    function label(action, text, pressed) {
      var button = document.querySelector('[data-action="' + action + '"]');
      button.textContent = text;
      if (typeof pressed === 'boolean') button.setAttribute('aria-pressed', String(pressed));
    }
    document.body.classList.toggle('manual-landscape', preferences.rotated === true);
    label('orientation', preferences.rotated ? '竖屏' : '横屏');
    label('sound', soundEnabled ? '声音开' : '声音关', soundEnabled);
    label('haptic', hapticsEnabled ? '振动开' : '振动关', hapticsEnabled);
    label('click-sound', '按键音效（' + (buttonSoundEnabled ? '开' : '关') + '）', buttonSoundEnabled);
    label('rapid', '连发强度（' + ['关', '低', '中', '高'][rapidFireLevel] + '）');
    var filter = preferences.filter;
    applyPictureFilter(['original', 'gb', 'crt'].includes(filter) ? filter : filter === false ? 'original' : 'gb');
    label('speed', speedMultiplier === 1 ? '加速（正常）' : '加速（' + speedMultiplier + '倍）');
    document.querySelector('[data-action="speed"]').classList.toggle('active', speedMultiplier !== 1);
    gba.audio.masterEnable = soundEnabled;
    gba.speedMultiplier = speedMultiplier;
  }

  function applyPictureFilter(filter) {
    preferences.filter = filter;
    document.getElementById('picture-filter').value = filter;
    document.querySelector('.gb-video-mask').hidden = filter !== 'gb';
    document.getElementById('crt-video-mask').hidden = filter !== 'crt';
    if (filter === 'crt') prepareCrtMask();
  }

  var drawCrtMask;

  function prepareCrtMask() {
    var canvas = document.getElementById('crt-video-mask');
    if (canvas.hidden) return;
    var screen = document.getElementById('screen');
    var width = screen.clientWidth, height = screen.clientHeight;
    if (!width || !height) return;
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    var context = canvas.getContext('2d');
    if (!drawCrtMask) drawCrtMask = window.createGgemuCrt(context);
    drawCrtMask(0, 0, width, height);
  }

  function showStatus(message) {
    var status = document.getElementById("status");
    status.textContent = message;
    status.style.display = "block";
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(function () {
      status.style.display = "none";
    }, 1200);
  }

  function playButtonSound() {
    if (hapticsEnabled && typeof navigator.vibrate === "function" && Date.now() - lastHapticTime >= 80) {
      lastHapticTime = Date.now();
      navigator.vibrate(15);
    }
    if (buttonSoundEnabled && window.UCG_CONTROLLER_SOUND) {
      window.UCG_CONTROLLER_SOUND.unlock();
      window.UCG_CONTROLLER_SOUND.click();
    }
  }

  function refreshRapidFire() {
    window.clearInterval(rapidTimer);
    rapidTimer = 0;
    rapidPhase = true;
    if (!gba) return;
    [0, 1].forEach(function (key) {
      if (keyPressCounts[key] > 0) gba.keypad.currentDown &= ~(1 << key);
    });
    if (!rapidFireLevel || !(keyPressCounts[0] || keyPressCounts[1])) return;
    rapidTimer = window.setInterval(function () {
      rapidPhase = !rapidPhase;
      [0, 1].forEach(function (key) {
        if (keyPressCounts[key] > 0) {
          if (rapidPhase) gba.keypad.currentDown &= ~(1 << key);
          else gba.keypad.currentDown |= 1 << key;
        }
      });
    }, [0, 120, 85, 55][rapidFireLevel]);
  }

  function unlockAudio() {
    if (!gba || !gba.audio) return;
    gba.audio.masterEnable = soundEnabled;
    var context = gba.audio.context;
    if (context && context.state === "suspended" && typeof context.resume === "function") {
      try {
        var result = context.resume();
        if (result && typeof result.catch === "function") result.catch(function () {});
      } catch (error) {}
    }
  }

  var cartridge = window.GBA_CARTRIDGES.active;
  var isDarkPhantom = cartridge.id === 'pokemon-dark-phantom-5.0ex-plus-bw';
  function fixUnderwaterConnections(rom) {
    // This ROM's dive/emerge lookup dereferences a null map connections pointer.
    // Match the original function before installing the null-safe Thumb routine.
    var bytes = new Uint8Array(rom);
    var offset = 0x84fc0;
    var original = '10b50006040e0348c06803684168002904d10de018730302081c0ae000229a4206da0878a042f7d001320c319a42f8db002010bc02bc0847';
    var replacement = '10b50006040e0b48c06800280cd003684168002908d0002b06dd0878a04204d00c31013bf9d1c0460021081c10bc02bc0847c04618730302';
    for(var i=0;i<original.length;i+=2){
      if(bytes[offset+i/2]!==parseInt(original.slice(i,i+2),16))return;
    }
    for(var i=0;i<replacement.length;i+=2){
      bytes[offset+i/2]=parseInt(replacement.slice(i,i+2),16);
    }
  }

  function fixDarkPhantomMapEvents(rom) {
    var emptyEvents = 0x08353574;
    var emptyEventsOffset = emptyEvents - 0x08000000;
    var data = new DataView(rom);
    if (data.byteLength < emptyEventsOffset + 20) return;

    // Reuse an empty MapEvents table from the same ROM
    // so the game does not copy object templates from the BIOS into SaveBlock1.
    for (var offset = 0; offset < 20; offset += 4) {
      if (data.getUint32(emptyEventsOffset + offset, true) !== 0) return;
    }

    var maps = [
      // Map 35,46 (Flowing Sea).
      { header: 0xe770c4, words: [0x08e783a8, 0, 0x089c0c20, 0x08e6638c, 0x02100191, 0x0a0200a3, 0x000d0000] },
      // Map 36,59.
      { header: 0xe6c608, words: [0x08e6c94c, 0, 0, 0, 0x02720000, 0, 0] }
    ];
    maps.forEach(function (map) {
      if (data.byteLength < map.header + map.words.length * 4) return;
      if (!map.words.every(function (word, i) { return data.getUint32(map.header + i * 4, true) === word; })) return;
      data.setUint32(map.header + 4, emptyEvents, true);
    });
  }

  function decodeRom(signal) {
    if (cartridge.rom) {
      return fetch(cartridge.rom, { signal: signal }).then(function (response) {
        if (!response.ok) throw new Error('卡带读取失败');
        return response.arrayBuffer();
      });
    }
    return new Promise(function(resolve,reject){
      var image=new Image();
      signal.addEventListener('abort', function () {
        image.onload = image.onerror = null;
        image.removeAttribute('src');
        reject(new Error('卡带加载超时，请重试'));
      }, { once: true });
      image.onload = function () {
        try {
          var width = image.naturalWidth, height = image.naturalHeight;
          var rom = new Uint8Array(cartridge.romBytes || 8705280);
          if (width * height * 3 < rom.length) throw new Error('卡带数据不完整');
          // Decode in strips so tall ROM images fit mobile canvas limits.
          var canvas = document.createElement('canvas');
          var stripHeight = Math.min(256, height);
          canvas.width = width;
          canvas.height = stripHeight;
          var context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) throw new Error('当前浏览器无法解码卡带');
          var offset = 0;
          for (var top = 0; top < height && offset < rom.length; top += stripHeight) {
            var rows = Math.min(stripHeight, height - top);
            context.clearRect(0, 0, width, rows);
            context.drawImage(image, 0, top, width, rows, 0, 0, width, rows);
            var pixels = context.getImageData(0, 0, width, rows).data;
            for (var i = 0; i < pixels.length && offset < rom.length; i += 4) {
              rom[offset++] = pixels[i];
              if (offset < rom.length) rom[offset++] = pixels[i + 1];
              if (offset < rom.length) rom[offset++] = pixels[i + 2];
            }
          }
          resolve(rom.buffer);
        } catch (error) { reject(error); }
      };
      image.onerror=function(){reject(new Error('游戏数据读取失败'));};image.src=cartridge.romImage || '/gba-minitool-ace-attorney/assets/game-data.png';
    });
  }

  function pressKeys(keys) {
    if (!gba) return;
    for (var i = 0; i < keys.length; i += 1) {
      keyPressCounts[keys[i]] += 1;
      gba.keypad.currentDown &= ~(1 << keys[i]);
    }
    refreshRapidFire();
  }

  function releaseKeyState(keys) {
    if (!gba) return;
    for (var i = 0; i < keys.length; i += 1) {
      keyPressCounts[keys[i]] = Math.max(0, keyPressCounts[keys[i]] - 1);
      if (keyPressCounts[keys[i]] === 0) {
        gba.keypad.currentDown |= 1 << keys[i];
      } else {
        gba.keypad.currentDown &= ~(1 << keys[i]);
      }
    }
    refreshRapidFire();
  }

  function releaseKeys(keys, button) {
    releaseKeyState(keys);
    button.classList.remove("pressed");
  }

  function releaseAllKeys() {
    for (var resetIndex = 0; resetIndex < controlResetters.length; resetIndex += 1) {
      controlResetters[resetIndex]();
    }
    for (var i = 0; i < keyPressCounts.length; i += 1) keyPressCounts[i] = 0;
    if (gba) gba.keypad.currentDown = 0x03ff;
    refreshRapidFire();
    Array.prototype.forEach.call(document.querySelectorAll(".controls .pressed"), function (button) {
      button.classList.remove("pressed");
    });
  }

  function bindDpad() {
    var dpad = document.querySelector(".dpad");
    var directions = {
      up: { key: 6, button: dpad.querySelector(".up") },
      down: { key: 7, button: dpad.querySelector(".down") },
      left: { key: 5, button: dpad.querySelector(".left") },
      right: { key: 4, button: dpad.querySelector(".right") }
    };
    var activePointer = null;
    var activeDirections = {};
    var dpadPressedAt = 0;
    var dpadReleaseTimer = 0;
    var dpadBounds = null;

    function setDirection(name, pressed) {
      var direction = directions[name];
      if (pressed === Boolean(activeDirections[name])) return;
      activeDirections[name] = pressed;
      if (pressed) {
        pressKeys([direction.key]);
        direction.button.classList.add("pressed");
      } else {
        releaseKeys([direction.key], direction.button);
      }
    }

    function updateDirection(event) {
      var bounds = dpadBounds || dpad.getBoundingClientRect();
      var x;
      var y;
      if (document.body.classList.contains("manual-landscape")) {
        x = (event.clientY - bounds.top) / bounds.height * 2 - 1;
        y = 1 - (event.clientX - bounds.left) / bounds.width * 2;
      } else {
        x = (event.clientX - bounds.left) / bounds.width * 2 - 1;
        y = (event.clientY - bounds.top) / bounds.height * 2 - 1;
      }
      var deadZone = 0.18;
      var ax = Math.abs(x), ay = Math.abs(y);
      // Reserve diagonals for a narrow area around each corner.
      var horizontal = ax > deadZone && ax >= ay * 0.75;
      var vertical = ay > deadZone && ay >= ax * 0.75;
      setDirection("left", horizontal && x < 0);
      setDirection("right", horizontal && x > 0);
      setDirection("up", vertical && y < 0);
      setDirection("down", vertical && y > 0);
    }

    function releaseDpad() {
      setDirection("up", false);
      setDirection("down", false);
      setDirection("left", false);
      setDirection("right", false);
      activePointer = null;
      dpadBounds = null;
    }

    function scheduleDpadRelease() {
      var wait = Math.max(0, minimumTapDuration - (Date.now() - dpadPressedAt));
      window.clearTimeout(dpadReleaseTimer);
      dpadReleaseTimer = window.setTimeout(function () {
        dpadReleaseTimer = 0;
        releaseDpad();
      }, wait);
    }

    function handleDpadEnd(event) {
      if (activePointer === null || event.pointerId === activePointer) scheduleDpadRelease();
    }

    dpad.addEventListener("pointerdown", function (event) {
      if (activePointer !== null) {
        if (!dpadReleaseTimer) return;
        window.clearTimeout(dpadReleaseTimer);
        dpadReleaseTimer = 0;
        releaseDpad();
      }
      event.preventDefault();
      unlockAudio();
      window.clearTimeout(dpadReleaseTimer);
      activePointer = event.pointerId;
      dpadPressedAt = Date.now();
      dpadBounds = dpad.getBoundingClientRect();
      dpad.setPointerCapture(event.pointerId);
      updateDirection(event);
      playButtonSound();
    });
    dpad.addEventListener("pointermove", function (event) {
      if (event.pointerId === activePointer) updateDirection(event);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (name) {
      dpad.addEventListener(name, handleDpadEnd);
    });
    window.addEventListener("pointerup", handleDpadEnd, true);
    window.addEventListener("pointercancel", handleDpadEnd, true);
    controlResetters.push(function () {
      window.clearTimeout(dpadReleaseTimer);
      releaseDpad();
    });
    window.addEventListener("blur", releaseDpad);
  }

  function bindControls() {
    var buttons = document.querySelectorAll("[data-key], [data-keys]");
    Array.prototype.forEach.call(buttons, function (button) {
      if (button.classList.contains("direction")) return;
      var keyList = button.getAttribute("data-keys") || button.getAttribute("data-key");
      var keys = keyList.split(",").map(function (key) { return Number(key); });
      var comboTargets = button.hasAttribute("data-keys")
        ? keys.map(function (key) {
          return document.querySelector('[data-key="' + key + '"]');
        }).filter(Boolean)
        : [];
      var activePointers = {};
      var releaseTimers = {};

      function releasePointer(event) {
        if (!activePointers[event.pointerId]) return;
        var pointerId = event.pointerId;
        var wait = Math.max(0, minimumTapDuration - (Date.now() - activePointers[pointerId]));
        delete activePointers[pointerId];
        releaseTimers[pointerId] = window.setTimeout(function () {
          delete releaseTimers[pointerId];
          releaseKeys(keys, button);
          comboTargets.forEach(function (target) { target.classList.remove("pressed"); });
        }, wait);
      }

      button.addEventListener("pointerdown", function (event) {
        if (activePointers[event.pointerId]) return;
        event.preventDefault();
        if (button.hasAttribute('data-keys')) {
          keys = button.getAttribute('data-keys').split(',').map(Number);
          comboTargets = keys.map(function (key) { return document.querySelector('[data-key="' + key + '"]'); }).filter(Boolean);
        }
        unlockAudio();
        if (releaseTimers[event.pointerId]) {
          window.clearTimeout(releaseTimers[event.pointerId]);
          delete releaseTimers[event.pointerId];
          releaseKeyState(keys);
        }
        activePointers[event.pointerId] = Date.now();
        button.setPointerCapture(event.pointerId);
        pressKeys(keys);
        button.classList.add("pressed");
        comboTargets.forEach(function (target) { target.classList.add("pressed"); });
        playButtonSound();
      });
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (name) {
        button.addEventListener(name, releasePointer);
      });
      window.addEventListener("pointerup", releasePointer, true);
      window.addEventListener("pointercancel", releasePointer, true);
      controlResetters.push(function () {
        var pointerId;
        for (pointerId in activePointers) {
          if (Object.prototype.hasOwnProperty.call(activePointers, pointerId)) releaseKeyState(keys);
        }
        for (pointerId in releaseTimers) {
          if (!Object.prototype.hasOwnProperty.call(releaseTimers, pointerId)) continue;
          window.clearTimeout(releaseTimers[pointerId]);
          releaseKeyState(keys);
        }
        activePointers = {};
        releaseTimers = {};
        button.classList.remove("pressed");
        comboTargets.forEach(function (target) { target.classList.remove("pressed"); });
      });
    });
    bindDpad();
  }

  function bindKeyboard() {
    var keyMap = {
      ArrowRight: 4,
      ArrowLeft: 5,
      ArrowUp: 6,
      ArrowDown: 7,
      KeyZ: 0,
      KeyX: 1,
      KeyA: 9,
      KeyS: 8,
      Enter: 3,
      Backslash: 2
    };
    var held = {};

    function targetFor(key) {
      return document.querySelector('[data-key="' + key + '"]');
    }

    window.addEventListener("keydown", function (event) {
      var key = keyMap[event.code];
      if (document.querySelector(".controls.is-positioning")) return;
      if (document.querySelector('.utility-backdrop:not([hidden]), #save-dialog:not([hidden])')) return;
      if (typeof key === "undefined" || held[event.code]) return;
      event.preventDefault();
      held[event.code] = true;
      pressKeys([key]);
      var target = targetFor(key);
      if (target) target.classList.add("pressed");
    }, true);

    window.addEventListener("keyup", function (event) {
      var key = keyMap[event.code];
      if (typeof key === "undefined" || !held[event.code]) return;
      event.preventDefault();
      delete held[event.code];
      releaseKeyState([key]);
      var target = targetFor(key);
      if (target) target.classList.remove("pressed");
    }, true);

    window.addEventListener("blur", function () {
      held = {};
      Array.prototype.forEach.call(document.querySelectorAll(".controls .pressed"), function (button) {
        button.classList.remove("pressed");
      });
    });
  }

  function lockPageGestures() {
    ["touchmove", "gesturestart", "gesturechange", "gestureend"].forEach(function (name) {
      document.addEventListener(name, function (event) {
        if (event.target.closest && event.target.closest(".utility-panel, .save-dialog")) return;
        event.preventDefault();
      }, { passive: false });
    });
    ["contextmenu", "selectstart", "dragstart"].forEach(function (name) {
      document.addEventListener(name, function (event) {
        if (event.target instanceof HTMLTextAreaElement) return;
        event.preventDefault();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll(".controls, .screen-ratio"), function (zone) {
      ["touchstart", "touchend", "dblclick"].forEach(function (name) {
        zone.addEventListener(name, function (event) {
          // Allow native clicks from taps on the cartridge dialog.
          event.preventDefault();
        }, { passive: false });
      });
    });
  }

  function bindFunctions() {
    if (location.search.indexOf('record-preview=1') >= 0) {
      var preview=window.createConsoleRecording(null),overlay=document.createElement('div'),close=document.createElement('button');
      overlay.style.cssText='position:fixed;inset:0;z-index:200;background:#171719;display:flex;align-items:center;justify-content:center;flex-direction:column;padding:12px';
      preview.canvas.style.cssText='max-width:100%;max-height:85vh;width:auto;height:auto;object-fit:contain';
      close.textContent='关闭预览';close.style.cssText='margin-top:10px;padding:8px 24px';
      close.addEventListener('click',function(){preview.stop();overlay.remove();});overlay.appendChild(preview.canvas);overlay.appendChild(close);document.body.appendChild(overlay);
    }

    var shellColors = [
      ['奶白', '#fffaf0', '#e6e2d9'],
      ['薄荷', '#d5fff0', '#9ae4d2'],
      ['香芋', '#eee2ff', '#ceb5ed'],
      ['蜜桃', '#ffe6ed', '#f4baca'],
      ['晴空', '#e1f6ff', '#aedcf5'],
      ['奶黄', '#fff7cf', '#f2db91'],
      ['深灰', '#686b73', '#34373f'],
      ['浅灰', '#dddde0', '#b8b8bd']
    ];
    var shellColorIndex = 0;
    try { shellColorIndex = Number(localStorage.getItem('gba-minitool-ace-attorney-shell-color')) || 0; } catch (error) {}
    if (shellColorIndex < 0 || shellColorIndex >= shellColors.length || shellColorIndex % 1) shellColorIndex = 0;
    var colorButton = document.querySelector('[data-action="shell-color"]');
    function renderShellColor() {
      var color = shellColors[shellColorIndex];
      document.querySelector('.console-shell').style.background = 'linear-gradient(145deg,' + color[1] + ',' + color[2] + ')';
      document.body.style.background = color[2];
      var palettes = [
        ['#f49cb2','#f6d76f','#94d9b2','#91c9ee'],
        ['#7dcdbf','#f2dc87','#a4deab','#9bc9ef'],
        ['#bea1e0','#f3c0df','#a9d8cd','#a8bfee'],
        ['#ed9fb6','#f5d39b','#b7dfbd','#cbb4eb'],
        ['#98c7eb','#f4df96','#a2ded2','#b6b2eb'],
        ['#edbc94','#f2d37b','#b9d99d','#a6d4e8'],
        ['#9d5366','#b79e57','#597f72','#597898'],
        ['#c73551','#f0bf2a','#3aa352','#2d80ba']
      ];
      ['l','b','a','r'].forEach(function (key, index) {
        var button = document.querySelector('.action.' + key);
        button.style.background = palettes[shellColorIndex][index];
        var actionLabel = button.querySelector('span');
        if (actionLabel) actionLabel.style.color = shellColorIndex >= 6 ? '#ffffff' : '#354252';
        var hex = palettes[shellColorIndex][index].slice(1);
        var rgb = [0, 2, 4].map(function (offset) { return parseInt(hex.slice(offset, offset + 2), 16); });
        var base = rgb.map(function (channel) { return Math.round(channel * .68); });
        var shade = 'rgb(' + base.join(',') + ')';
        button.style.boxShadow = '0 5px 0 ' + shade + ',0 7px 9px rgba(' + base.join(',') + ',.22),inset 0 1px 2px rgba(255,255,255,.32)';
      });
      var dark = shellColorIndex === 6;
      document.querySelectorAll('.system-buttons button,.function-bar button').forEach(function (button) {
        button.style.background = dark ? 'rgba(255,255,255,.12)' : 'rgba(45,45,55,.16)';
        button.style.color = dark ? '#f0f0f2' : '#333338';
        var label = button.querySelector('span');
        if (label) label.style.color = dark ? '#f0f0f2' : '#333338';
      });
      document.querySelectorAll('.dpad button,.dpad i').forEach(function (part) {
        part.style.background = part.tagName === 'I' ? '#202025' : '#17171a';
      });
      colorButton.textContent = '变色';
    }
    renderShellColor();
    colorButton.addEventListener('click', function () {
      shellColorIndex = (shellColorIndex + 1) % shellColors.length;
      renderShellColor();
      try { localStorage.setItem('gba-minitool-ace-attorney-shell-color', String(shellColorIndex)); } catch (error) {}
    });
    [0,1].forEach(function(index){
      var row=document.querySelector('[data-slot="'+index+'"]');
      var actions=document.createElement('div');actions.className='save-card-actions';
      var exportButton=document.createElement('button');exportButton.textContent='导出存档卡';
      var importButton=document.createElement('button');importButton.textContent='导入存档卡';
      var picker=document.createElement('input');picker.type='file';picker.accept='image/png';picker.hidden=true;
      exportButton.addEventListener('click',function(){exportButton.disabled=true;window.gbaSaveCard.exportCard(pendingSnapshots[index] || stateSlots[index],index).then(function(){showStatus('存档卡已下载');}).catch(function(error){showStatus(error.message||error.errMsg||'导出失败');}).then(function(){exportButton.disabled=false;});});
      importButton.addEventListener('click',function(){picker.click();});
      picker.addEventListener('change',function(){var file=picker.files[0];if(!file)return;importButton.disabled=true;window.gbaSaveCard.importCard(file).then(function(slot){if (!window.confirm('将存档卡写入存档 ' + (index + 1) + '？')) return; return writeInstantSlot(index, slot).then(function(){updateSaveDialog();showStatus('导入成功，点击读档继续');});}).catch(function(error){alert('存档卡导入失败：'+(error.message||error.errMsg||'未知错误')+'。请选择下载的PNG原图，勿使用截图或聊天压缩图。');}).then(function(){importButton.disabled=false;picker.value='';});});
      actions.appendChild(exportButton);actions.appendChild(importButton);actions.appendChild(picker);row.appendChild(actions);
    });

    document.querySelector('[data-action="orientation"]').addEventListener("click", function () {
      var enabled = document.body.classList.toggle("manual-landscape");
      this.textContent = enabled ? "竖屏" : "横屏";
      releaseAllKeys();
      savePreferences();
    });
    document.querySelector('[data-action="save"]').addEventListener("click", function () {
      openSaveDialog();
    });
    document.querySelector('[data-action="speed"]').addEventListener("click", function () {
      speedMultiplier = speedMultiplier === 1 ? 2 : speedMultiplier === 2 ? 5 : 1;
      gba.speedMultiplier = speedMultiplier;
      this.textContent = speedMultiplier === 1 ? "加速（正常）" : "加速（" + speedMultiplier + "倍）";
      this.classList.toggle("active", speedMultiplier !== 1);
      showStatus(speedMultiplier === 1 ? "已恢复正常速度" : "已开启" + speedMultiplier + "倍速");
      savePreferences();
    });
    document.querySelector('[data-action="close-save-dialog"]').addEventListener("click", closeSaveDialog);
    document.getElementById("save-dialog").addEventListener("click", function (event) {
      if (event.target === this) closeSaveDialog();
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-save-slot]"), function (button) {
      button.addEventListener("click", function () { saveToSlot(Number(this.getAttribute("data-save-slot"))); });
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-load-slot]"), function (button) {
      button.addEventListener("click", function () { loadFromSlot(Number(this.getAttribute("data-load-slot"))); });
    });
    bindWebsiteMenu();
    document.querySelector('[data-action="screenshot"]').addEventListener("click", function () {
      var canvas = document.getElementById("screen");
      var capture = document.createElement('canvas');
      capture.width = canvas.width; capture.height = canvas.height;
      var context = capture.getContext('2d');
      context.drawImage(canvas, 0, 0);
      var mask = document.querySelector('.gb-video-mask');
      if (!mask.hidden && mask.complete && mask.naturalWidth) context.drawImage(mask, 0, 0, capture.width, capture.height);
      var crtMask = document.getElementById('crt-video-mask');
      if (!crtMask.hidden) context.drawImage(crtMask, 0, 0, capture.width, capture.height);
      window.gbaDownload(capture.toDataURL("image/png"), cartridge.name + "-截图.png");
      setWebsiteDialog("utility-menu", false);
      showStatus("截图已下载");
    });
    document.querySelector('[data-action="record"]').addEventListener("click", function () {
      if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        return;
      }
      setWebsiteDialog("utility-menu", false);
      startRecording();
    });
  }

  function setWebsiteDialog(id, open) {
    releaseAllKeys();
    var dialog = document.getElementById(id);
    dialog.hidden = !open;
    if (open) dialog.querySelector('section').focus();
    else document.querySelector('[data-action="' + ({ 'utility-menu': 'menu', 'cheats-dialog': 'cheats', 'combo-dialog': 'combo' }[id]) + '"]').focus();
  }

  function bindWebsiteMenu() {
    function on(action, handler) { document.querySelector('[data-action="' + action + '"]').addEventListener('click', handler); }
    on('menu', function () { setWebsiteDialog('utility-menu', true); });
    on('close-menu', function () { setWebsiteDialog('utility-menu', false); });
    on('cheats', function () { setWebsiteDialog('cheats-dialog', true); });
    on('close-cheats', function () { setWebsiteDialog('cheats-dialog', false); });
    ['utility-menu', 'cheats-dialog', 'combo-dialog'].forEach(function (id) {
      document.getElementById(id).addEventListener('click', function (event) { if (event.target === this) setWebsiteDialog(id, false); });
      document.getElementById(id).addEventListener('keydown', function (event) {
        if (event.key === 'Escape') setWebsiteDialog(id, false);
        if (event.key !== 'Tab') return;
        var buttons = this.querySelectorAll('button:not(:disabled), textarea, input:not(:disabled), select:not(:disabled)');
        if (event.shiftKey && (document.activeElement === buttons[0] || document.activeElement === this.querySelector('section'))) { event.preventDefault(); buttons[buttons.length - 1].focus(); }
        else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) { event.preventDefault(); buttons[0].focus(); }
      });
    });
    on('sound', function () {
      soundEnabled = !soundEnabled;
      this.textContent = soundEnabled ? '声音开' : '声音关';
      this.setAttribute('aria-pressed', String(soundEnabled));
      unlockAudio();
      if (soundEnabled && gba.audio.context && gba.audio.jsAudio && !gba.paused) {
        try { gba.audio.jsAudio.disconnect(gba.audio.context.destination); } catch (error) {}
        try { gba.audio.jsAudio.connect(gba.audio.context.destination); } catch (error) { showStatus('声音开启失败，请重试'); }
      }
      savePreferences();
    });
    on('haptic', function () {
      hapticsEnabled = !hapticsEnabled;
      this.textContent = hapticsEnabled ? '振动开' : '振动关';
      this.setAttribute('aria-pressed', String(hapticsEnabled));
      if (typeof navigator.vibrate === 'function') navigator.vibrate(hapticsEnabled ? 15 : 0);
      savePreferences();
    });
    on('click-sound', function () {
      buttonSoundEnabled = !buttonSoundEnabled;
      this.textContent = '按键音效（' + (buttonSoundEnabled ? '开' : '关') + '）';
      this.setAttribute('aria-pressed', String(buttonSoundEnabled));
      playButtonSound();
      savePreferences();
    });
    var comboButtons = Array.prototype.slice.call(document.querySelectorAll('.combo-key'));
    var comboSlot = document.getElementById('combo-slot');
    var comboButton = comboButtons[0];
    var comboStorageKey = 'ucg999-gba-combo-keys:ace-attorney-cn';
    var allowedKeys = [0, 1, 4, 5, 6, 7, 8, 9];
    try {
      var savedCombos = JSON.parse(localStorage.getItem(comboStorageKey) || '[]');
      comboButtons.forEach(function (button, index) {
        var saved = savedCombos[index];
        if (!saved || !Array.isArray(saved.keys) || !saved.keys.length || saved.keys.length > 4 || new Set(saved.keys).size !== saved.keys.length || saved.keys.some(function (key) { return !allowedKeys.includes(key); })) return;
        button.setAttribute('data-keys', saved.keys.join(','));
        button.hidden = !saved.enabled;
      });
    } catch (error) {}
    var comboPositioner = window.GBA_COMBO_POSITION.attach(document.querySelector('.controls'), comboButtons, releaseAllKeys);
    function saveCombos() {
      try { localStorage.setItem(comboStorageKey, JSON.stringify(comboButtons.map(function (button) { return { keys: button.getAttribute('data-keys').split(',').map(Number), enabled: !button.hidden }; }))); } catch (error) {}
    }
    var comboMenuButton = document.querySelector('[data-action="combo"]');
    var comboInputs = Array.prototype.slice.call(document.querySelectorAll('.combo-options input'));
    var comboStatus = document.getElementById('combo-status');
    var applyCombo = document.querySelector('[data-action="apply-combo"]');
    function updateComboLabels() {
      comboButtons.forEach(function (button, index) {
        var labels = button.getAttribute('data-keys').split(',').map(function (key) {
          var input = comboInputs.find(function (candidate) { return candidate.value === key; });
          return input ? input.parentElement.textContent : '';
        }).join('+');
        button.querySelector('span').textContent = labels;
        button.setAttribute('aria-label', '组合键' + (index + 1) + '：' + labels);
      });
      var count = comboButtons.filter(function (button) { return !button.hidden; }).length;
      comboMenuButton.textContent = count ? '组键（' + count + '个）' : '组键（关）';
    }
    function selectComboSlot() {
      comboButton = comboButtons[Number(comboSlot.value)];
      var selected = comboButton.getAttribute('data-keys').split(',');
      comboInputs.forEach(function (input) { input.checked = selected.includes(input.value); });
      renderComboSelection();
    }
    comboSlot.addEventListener('change', selectComboSlot);
    updateComboLabels();
    function renderComboSelection() {
      var selected = comboInputs.filter(function (input) { return input.checked; });
      comboStatus.textContent = '已选择' + selected.length + '/4：' + selected.map(function (input) { return input.parentElement.textContent; }).join('+');
      comboInputs.forEach(function (input) { input.disabled = selected.length >= 4 && !input.checked; });
      applyCombo.disabled = !selected.length;
    }
    on('combo', function () {
      setWebsiteDialog('utility-menu', false);
      selectComboSlot();
      setWebsiteDialog('combo-dialog', true);
    });
    comboInputs.forEach(function (input) { input.addEventListener('change', renderComboSelection); });
    function returnToMenu() {
      setWebsiteDialog('combo-dialog', false);
      setWebsiteDialog('utility-menu', true);
    }
    on('apply-combo', function () {
      var selected = comboInputs.filter(function (input) { return input.checked; });
      if (!selected.length || selected.length > 4) return;
      releaseAllKeys();
      comboButton.setAttribute('data-keys', selected.map(function (input) { return input.value; }).join(','));
      comboButton.hidden = false;
      updateComboLabels();
      saveCombos();
      comboPositioner.refresh();
      returnToMenu();
    });
    on('disable-combo', function () {
      releaseAllKeys();
      comboButton.hidden = true;
      updateComboLabels();
      saveCombos();
      returnToMenu();
    });
    on('disable-all-combos', function () {
      releaseAllKeys();
      comboButtons.forEach(function (button) { button.hidden = true; });
      updateComboLabels();
      saveCombos();
      returnToMenu();
    });
    on('position-controls', function () {
      setWebsiteDialog('utility-menu', false);
      comboPositioner.start();
    });
    on('close-combo', returnToMenu);
    on('rapid', function () {
      rapidFireLevel = (rapidFireLevel + 1) % 4;
      this.textContent = '连发强度（' + ['关', '低', '中', '高'][rapidFireLevel] + '）';
      refreshRapidFire();
      savePreferences();
    });
    new ResizeObserver(prepareCrtMask).observe(document.getElementById('screen'));
    document.getElementById('picture-filter').addEventListener('change', function () {
      applyPictureFilter(this.value);
      savePreferences();
    });
    on('share', async function () {
      var url = location.origin + '/gba';
      try {
        if (navigator.share) await navigator.share({ title: 'GBA游戏机 · 逆转裁判1', url: url });
        else { await navigator.clipboard.writeText(url); showStatus('游戏链接已复制'); }
        setWebsiteDialog('utility-menu', false);
      } catch (error) { if (error.name !== 'AbortError') showStatus('请复制浏览器地址分享'); }
    });
  }

  function bindCheatEditor() {
    var cheats = window.GBA_CHEATS.attach(gba);
    var input = document.getElementById('cheat-codes');
    var status = document.getElementById('cheat-status');
    var toggle = document.querySelector('[data-action="toggle-cheats"]');
    var storageKey = 'ucg999-gba-cheats:' + cartridge.id;
    try { input.value = localStorage.getItem(storageKey) || ''; } catch (error) {}
    function enableCodes() {
      try {
        var count = cheats.apply(input.value);
        toggle.disabled = false;
        toggle.textContent = '停用代码';
        toggle.setAttribute('aria-pressed', 'true');
        status.textContent = '已启用' + count + '条代码';
        try { localStorage.setItem(storageKey, input.value); } catch (error) { status.textContent += '（未能保存到浏览器）'; }
        if (!isDarkPhantom) preferences.cheatsEnabled = true;
        savePreferences();
      } catch (error) { status.textContent = error.message + '；当前启用状态未改变'; }
    }
    document.querySelector('[data-action="apply-cheats"]').addEventListener('click', enableCodes);
    if (isDarkPhantom) {
      var presets = window.GBA_DARK_PRESETS.mount(gba, document.getElementById('cheats-dialog'), showStatus);
      function disableCheats(reason) {
        cheats.disable();
        presets.reset();
        toggle.textContent = '启用已保存代码';
        toggle.setAttribute('aria-pressed', 'false');
        status.textContent = reason;
      }
      // Validate restored text only when the player opts in again.
      window.GBA_DARK_SAFETY.attach(gba, disableCheats, showStatus);
    } else if (preferences.cheatsEnabled && input.value) enableCodes();
    toggle.addEventListener('click', function () {
      var enabled;
      try { enabled = cheats.toggle(); }
      catch (error) { status.textContent = error.message; return; }
      toggle.textContent = enabled ? '停用代码' : '启用已保存代码';
      toggle.setAttribute('aria-pressed', String(enabled));
      status.textContent = enabled ? '代码已启用' : '代码已停用，已修改的游戏数值不会自动恢复';
      if (!isDarkPhantom) preferences.cheatsEnabled = enabled;
      savePreferences();
    });
    document.querySelector('[data-action="clear-cheats"]').addEventListener('click', function () {
      cheats.clear();
      input.value = '';
      toggle.disabled = true;
      toggle.textContent = '停用代码';
      toggle.setAttribute('aria-pressed', 'false');
      status.textContent = '代码已清除，已修改的游戏数值不会自动恢复';
      try { localStorage.removeItem(storageKey); } catch (error) {}
      if (!isDarkPhantom) preferences.cheatsEnabled = false;
      savePreferences();
    });
  }

  function openSaveDialog() {
    if(!loadingStoredSlots){
      loadingStoredSlots=true;
      Promise.all([0,1,2].map(function(index){return window.gbaSaveStore.load(index).then(function(slot){if(slot&&!stateSlots[index])stateSlots[index]=slot;});})).then(updateSaveDialog).catch(function(){document.getElementById('save-feedback').textContent='读取本地存档失败，请重试或导入存档卡';loadingStoredSlots=false;});
    }
    updateSaveDialog();
    document.getElementById("save-dialog").hidden = false;
  }

  function bindBatterySave() {
    var picker = document.getElementById('sav-file');
    var importButton = document.querySelector('[data-action="import-sav"]');
    var exportButton = document.querySelector('[data-action="export-sav"]');
    var feedback = document.getElementById('save-feedback');

    importButton.addEventListener('click', function () { picker.click(); });
    exportButton.addEventListener('click', function () {
      var save = gba.mmu.save;
      if (!save || !save.view) {
        feedback.textContent = '当前卡带没有游戏内存档区';
        return;
      }
      var bytes = new Uint8Array(save.view.buffer, save.view.byteOffset, save.view.byteLength);
      window.gbaDownload(new Blob([bytes], { type: 'application/octet-stream' }), cartridge.name + '.sav');
      feedback.textContent = '已导出游戏内存档';
    });

    picker.addEventListener('change', async function () {
      var file = picker.files[0];
      picker.value = '';
      if (!file) return;
      importButton.disabled = true;
      try {
        var save = gba.mmu.save;
        if (!save || !save.view) throw new Error('当前卡带没有游戏内存档区');
        var header = await file.slice(0, 4).arrayBuffer();
        if (header.byteLength === 4 && new DataView(header).getUint32(0) === 0x55434731) {
          throw new Error('这是小工具即时存档文件，请使用 PNG 原图通过「导入存档卡」导入');
        }
        if (file.size !== save.view.byteLength) {
          throw new Error('文件大小与当前卡带不符，应为 ' + save.view.byteLength + ' 字节');
        }
        var buffer = await file.arrayBuffer();
        if (!window.confirm('导入会替换「' + cartridge.name + '」的游戏内记录并重启。继续导入？')) return;
        // Write the same format used when the core boots this cartridge.
        var key = gba.SYS_ID + '.' + gba.mmu.cart.code;
        localStorage.setItem(key, gba.encodeBase64(new DataView(buffer)));
        gba.pause();
        location.reload();
      } catch (error) {
        feedback.textContent = '导入失败：' + (error.message || '请检查存档文件');
      } finally {
        importButton.disabled = false;
      }
    });
  }

  function closeSaveDialog() {
    document.getElementById("save-dialog").hidden = true;
  }

  function updateSaveDialog() {
    stateSlots.forEach(function (slot, index) {
      var row = document.querySelector('[data-slot="' + index + '"]');
      row.querySelector("span").textContent = slot ? slot.savedAt : "空存档";
      row.querySelector("[data-load-slot]").hidden = !slot;
      row.classList.toggle("has-save", !!slot);
    });
  }

  async function writeInstantSlot(index, snapshot) {
    var previous = await window.gbaSaveStore.save(index, snapshot);
    if (index === 0 && previous) stateSlots[2] = previous;
    stateSlots[index] = snapshot;
    pendingSnapshots[index] = null;
    return previous;
  }

  var savingSlot = false;
  async function saveToSlot(index) {
    if (savingSlot) return;
    if (!window.confirm("将当前进度保存到存档 " + (index + 1) + "？该槽位已有的进度将被覆盖。")) return;
    savingSlot = true;
    var buttons = document.querySelectorAll('#save-dialog button:not([data-action="close-save-dialog"])');
    buttons.forEach(function (button) { button.disabled = true; });
    var feedback = document.getElementById('save-feedback');
    feedback.textContent = '正在写入存档，请稍候…';
    var shouldResume = !gba.paused;
    var snapshot;
    try {
      gba.pause();
      try {
        snapshot = { state: gba.freeze(), savedAt: '已保存 ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) };
      } finally { if (shouldResume) gba.runStable(); }
      var previous = await writeInstantSlot(index, snapshot);
      updateSaveDialog();
      feedback.textContent = '已保存到存档 ' + (index + 1) + (previous ? '，上一份已自动备份' : '');
      showStatus(feedback.textContent);
    } catch (error) {
      if (snapshot) pendingSnapshots[index] = snapshot;
      feedback.textContent = '保存失败：' + (error.name === 'QuotaExceededError' ? '浏览器存储空间不足，请导出存档卡备份后再试' : (error.message || '存储不可用，请重试')) + (snapshot ? '。可点击导出存档卡备份本次进度。' : '');
    } finally {
      savingSlot = false;
      buttons.forEach(function (button) { button.disabled = false; });
    }
  }

  function loadFromSlot(index) {
    var slot = stateSlots[index];
    if (!slot) return;
    var label = index === 2 ? "自动备份" : "存档 " + (index + 1);
    if (!window.confirm("读取「" + label + "」？当前未保存的进度将丢失。")) return;
    var shouldResume = !gba.paused;
    gba.pause();
    gba.defrost(slot.state);
    if (shouldResume) gba.runStable();
    unlockAudio();
    if(shouldResume && soundEnabled && gba.audio.context && gba.audio.jsAudio){
      try{gba.audio.jsAudio.disconnect(gba.audio.context.destination);}catch(error){}
      try{gba.audio.jsAudio.connect(gba.audio.context.destination);}catch(error){}
    }
    closeSaveDialog();
    showStatus("已读取" + label);
  }

  function startRecording() {
    var canvas = document.getElementById("screen");
    var recordButton = document.querySelector('[data-action="record"]');
    if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
      return showStatus("当前环境不支持录制");
    }

    unlockAudio();
    var composition;
    try { composition = window.createConsoleRecording(soundEnabled ? gba.audio : null); }
    catch (error) { return showStatus("录制启动失败"); }
    canvas = composition.canvas;
    var stream = canvas.captureStream(30);
    composition.audioTracks.forEach(function (track) { stream.addTrack(track); });
    var chunks = [];
    var options = { videoBitsPerSecond: 1500000 };
    var types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    for (var i = 0; i < types.length; i += 1) {
      if (MediaRecorder.isTypeSupported(types[i])) {
        options.mimeType = types[i];
        break;
      }
    }

    if (!options.mimeType) { composition.stop(); stream.getTracks().forEach(function(track){track.stop();}); return showStatus("当前浏览器不支持录像"); }
    try {
      mediaRecorder = new MediaRecorder(stream, options);
    } catch (error) {
      composition.stop();
      stream.getTracks().forEach(function (track) { track.stop(); });
      return showStatus("录制启动失败");
    }

    mediaRecorder.addEventListener("dataavailable", function (event) {
      if (event.data && event.data.size) chunks.push(event.data);
    });
    mediaRecorder.addEventListener("stop", function () {
      window.clearInterval(recordCountdownTimer);
      composition.stop();
      stream.getTracks().forEach(function (track) { track.stop(); });
      recordButton.textContent = "开始录制";
      recordButton.classList.remove("active");
      if (chunks.length) {
        publishRecording(
          new Blob(chunks, { type: (mediaRecorder.mimeType || options.mimeType || "video/mp4").split(";")[0] }),
          canvas.toDataURL("image/png")
        );
      } else {
        showStatus("录像失败");
      }
      mediaRecorder = null;
    });

    var startedAt = Date.now();
    recordButton.textContent = "停止录制 00:00";
    recordButton.classList.add("active");
    mediaRecorder.start(500);
    recordCountdownTimer = window.setInterval(function () {
      var seconds = Math.floor((Date.now() - startedAt) / 1000);
      recordButton.textContent = "停止录制 " + String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
    }, 1000);
  }

  function publishRecording(videoBlob, coverDataUrl) {
    window.gbaDownload(videoBlob, cartridge.name + "-录像." + (videoBlob.type.includes("mp4") ? "mp4" : "webm"));
    showStatus("录像已下载");
  }

  async function initialize() {
    var tip = document.getElementById("loading-tip");
    var controller = new AbortController();
    var timeout = window.setTimeout(function () { controller.abort(); }, 45000);
    try {
      gba = new GameBoyAdvance();
      gba.keypad.eatInput = true;
      gba.keypad.pollGamepads = function () {};
      gba.logLevel = gba.LOG_ERROR;
      gba.reportFPS = function (fps) {
        if (fps < 48) {
          lowFpsSamples += 1;
          if (lowFpsSamples >= 3) gba.video.skipEvery = 2;
        } else {
          lowFpsSamples = 0;
        }
      };
      gba.setLogger(function (level, error) {
        tip.textContent = "模拟器运行失败：" + String(error);
        if (gba.darkMenuSafety) gba.darkMenuSafety.stop('游戏出错，所有金手指已关闭');
        gba.pause();
      });
      // CSS handles visual scaling, so draw directly to the native 240x160 canvas.
      gba.setCanvasDirect(document.getElementById("screen"));
      gba.setBios(biosBin);
      gba.audio.masterEnable = true;
      tip.textContent = '正在加载「' + cartridge.name + '」卡带…';
      var rom = await decodeRom(controller.signal);
      window.clearTimeout(timeout);
      tip.textContent = '正在启动「' + cartridge.name + '」…';
      if (isDarkPhantom) {
        fixUnderwaterConnections(rom);
        fixDarkPhantomMapEvents(rom);
      }
      if (!gba.setRom(rom)) throw new Error("ROM 无法识别");
      bindControls();
      bindKeyboard();
      lockPageGestures();
      bindFunctions();
      bindBatterySave();
      restorePreferences();
      bindCheatEditor();
      gba.runStable();
      tip.parentNode.removeChild(tip);
    } catch (error) {
      tip.textContent = controller.signal.aborted
        ? '卡带加载超时，请重试'
        : '加载失败：' + String(error && error.message ? error.message : error);
      var retry = document.createElement('button');
      retry.textContent = '重新加载';
      retry.addEventListener('click', function () {
        var url = new URL(location.href);
        url.searchParams.set('boot', '1');
        location.replace(url.href);
      });
      tip.appendChild(retry);
    } finally {
      window.clearTimeout(timeout);
    }
  }

  window.addEventListener("blur", function () {
    releaseAllKeys();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && gba && !gba.paused) {
      gba.pause();
      pausedForVisibility = true;
    } else if (!document.hidden && gba && pausedForVisibility) {
      pausedForVisibility = false;
      gba.runStable();
    }
  });
  document.addEventListener("DOMContentLoaded", function () {
    var url = new URL(location.href);
    if (url.searchParams.get('boot') === '1') {
      url.searchParams.delete('boot');
      history.replaceState(history.state, '', url.href);
      initialize();
      return;
    }
    var welcome = document.createElement('div');
    welcome.className = 'welcome-screen';
    var heading = document.createElement('h1');
    heading.textContent = '欢迎来到经典游戏时光';
    var subtitle = document.createElement('p');
    subtitle.textContent = cartridge.name + ' · 中文试玩';
    var start = document.createElement('button');
    start.textContent = '确定，开始游戏';
    welcome.appendChild(heading); welcome.appendChild(subtitle); welcome.appendChild(start);
    document.querySelector('.screen-ratio').appendChild(welcome);
    start.focus();
    start.addEventListener('click', function () {
      start.disabled = true;
      welcome.remove();
      initialize();
    }, { once: true });
  });
})();
