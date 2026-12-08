import { bindDesktopControls } from './desktop-controls.js?v=3';

(function () {
  "use strict";

  // Emulator core: gbajs2, GPL-2.0.

  var game = window.GBA_GAME;
  var isDarkPhantom = game.id === 'pokemon-dark-phantom-5.0ex-plus-bw';
  var gba = null;
  var dreamTools = null;
  window.GGEMU_GAME_RUNNING = function () {
    return !!gba && !!gba.rom && !gba.paused && firstPicture;
  };
  window.GGEMU_WANTED_GAME_RUNNING = function () {
    return gameplayStarted && window.GGEMU_GAME_RUNNING() && (!game.dreamTools || dreamTools && dreamTools.caughtSpecies() !== null) &&
      !document.querySelector('dialog[open], .save-dialog-backdrop:not([hidden]), .combo-position-toolbar:not([hidden])');
  };
  var closeAllCheats = function () {};
  var soundEnabled = true;
  var stateSlots = [null, null, null, null];
  var slotLabels = ['存档 1', '存档 2', '自动备份', '离开备份'];
  var pendingSnapshots = [null, null];
  var loadingStoredSlots = false;
  var statusTimer = 0;
  var keyPressCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var pausedForVisibility = false;
  var minimumTapDuration = game.minimumTapDuration ?? 55;
  var lastHapticTime = 0;
  var hapticEnabled = true;
  try { hapticEnabled = localStorage.getItem('dark-phantom-haptic') !== 'off'; } catch (error) {}
  var rapidLevel = 0;
  var rapidTimer = 0;
  var holdTargets = [];
  var heldKeys = [];
  var joystickMode = false;
  var utilityMenu = document.getElementById('utility-menu');
  var holdDialog = document.getElementById('hold-dialog');
  var controlResetters = [];
  var lowFpsSamples = 0;
  var recoveredFpsSamples = 0;
  var recovery = document.getElementById('game-recovery');
  var firstPicture = false;
  var gameplayStarted = false;
  var gameplayFrames = 0;
  var lastFrameAt = 0;
  var probeStartedAt = 0;
  var pendingLoad = null;
  var restoreInProgress = false;

  function openRecovery(message, canWait) {
    closeAllCheats("恢复游戏前所有金手指已关闭");
    pendingLoad = null;
    if(gba){
      releaseAllKeys();
      gba.pause();
    }
    pausedForVisibility = false;
    document.getElementById('loading-tip').hidden = true;
    document.getElementById('recovery-message').textContent = message;
    recovery.querySelector('[data-action="continue-game"]').hidden = !canWait;
    recovery.hidden = false;
    recovery.querySelector('[data-action="retry-game"]').focus();
  }

  function restorePreviousGame(load) {
    if(!load.rollback)return false;
    try {
      gba.defrost(load.rollback);
      lastFrameAt = Date.now();
      if(load.resume&&!document.hidden)gba.runStable();
      if(load.resume&&document.hidden)pausedForVisibility=true;
      unlockAudio();
      return true;
    }catch(error){return false;}
  }

  function handleGameFault(message, canWait) {
    if(!recovery.hidden||restoreInProgress)return;
    if(pendingLoad){
      var load=pendingLoad;
      pendingLoad=null;
      restoreInProgress=true;
      gba.pause();
      window.setTimeout(function(){
        restoreInProgress=false;
        if(restorePreviousGame(load)){
          showStatus('读档后运行异常，已回到读档前');
          saveFeedback('读档未完成，可以尝试另一个槽位或自动备份。');
          openSaveDialog();
        }else{
          openRecovery('读档后游戏停止，原存档仍可在重启后选择。',false);
        }
      },0);
      return;
    }
    openRecovery(message,canWait);
  }

  function hasVisiblePicture() {
    var pixels=gba.context.getImageData(0,0,240,160).data;
    for(var y=8;y<160;y+=16){
      for(var x=8;x<240;x+=16){
        var offset=(y*240+x)*4;
        if(pixels[offset]+pixels[offset+1]+pixels[offset+2]>24)return true;
      }
    }
    return false;
  }

  function monitorGame() {
    if(document.hidden||!gba||gba.paused||!recovery.hidden||restoreInProgress)return;
    var now=Date.now();
    if(now-lastFrameAt>5000){
      handleGameFault('模拟器已超过 5 秒没有完成一帧。可重新进入游戏，再手动读档。',false);
      return;
    }
    if(!firstPicture||pendingLoad){
      var hasPicture=hasVisiblePicture();
      if(hasPicture&&!firstPicture){
        firstPicture=true;

        document.getElementById('loading-tip').hidden=true;
      }
      if(pendingLoad){
        if(hasPicture&&pendingLoad.drawn&&pendingLoad.frames>=30){
          gameplayStarted=true;
          showStatus('已读取'+pendingLoad.label);
          pendingLoad=null;
        }else if(now-pendingLoad.startedAt>12000){
          handleGameFault('读档后未恢复画面。',false);
        }
      }else if(!firstPicture&&now-probeStartedAt>12000){
        handleGameFault('启动后暂未检测到画面，可以继续等待或重新进入游戏。',true);
      }
    }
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

  function canRepeatKey(key) {
    return keyPressCounts[key] && !heldKeys[key];
  }

  function refreshRapidFire() {
    window.clearInterval(rapidTimer);
    rapidTimer = 0;
    if(!gba)return;
    for(var key=0;key<2;key++){
      if(keyPressCounts[key])gba.keypad.currentDown &= ~(1<<key);
    }
    if(!rapidLevel||!(canRepeatKey(0)||canRepeatKey(1)))return;
    rapidTimer=window.setInterval(function(){
      for(var key=0;key<2;key++){
        if(canRepeatKey(key))gba.keypad.currentDown ^= 1<<key;
      }
    },[0,120,85,55][rapidLevel]);
  }

  function shortHaptic() {
    if (!hapticEnabled) return;
    var now = Date.now();
    if (now - lastHapticTime < 80) return;
    lastHapticTime = now;
    if (typeof navigator.vibrate === 'function') navigator.vibrate(15);
  }

  function unlockAudio() {
    if (!gba || !gba.audio) return;
    gba.audio.masterEnable = soundEnabled;
    var context = gba.audio.context;
    if (soundEnabled && context && context.state !== "running" && context.state !== "closed" && typeof context.resume === "function") {
      try {
        var result = context.resume();
        if (result && typeof result.catch === "function") result.catch(function () {});
      } catch (error) {}
    }
  }

  function restoreGameAudio() {
    if (!gba || gba.paused || document.hidden || !soundEnabled) return;
    unlockAudio();
    var audio = gba.audio;
    if (!audio.context || !audio.jsAudio || !audio.enabled) return;
    try { audio.jsAudio.disconnect(audio.context.destination); } catch (error) {}
    try { audio.jsAudio.connect(audio.context.destination); } catch (error) {}
  }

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

  function decodeRom() {
    return new Promise(function(resolve,reject){
      var image=new Image();
      image.onload=function(){
        var canvas=document.getElementById('main-canvas');
        var width=canvas.width,height=canvas.height;
        window.consoleRomDecoding=true;
        try{
          // Reuse the attached visible canvas; never create a hidden decode canvas.
          if(!canvas.isConnected||!canvas.getBoundingClientRect().width)throw new Error('显示画布未就绪');
          canvas.width=image.width;canvas.height=image.height;
          var ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
          if (image.width * image.height * 3 < game.romBytes) throw new Error('游戏数据不完整');
          var data=ctx.getImageData(0,0,image.width,image.height).data,rom=new Uint8Array(game.romBytes);
          for(var i=0,j=0;j<rom.length;i+=4){rom[j++]=data[i];if(j<rom.length)rom[j++]=data[i+1];if(j<rom.length)rom[j++]=data[i+2];}
          resolve(rom.buffer);
        }catch(error){reject(error);}
        finally{canvas.width=width;canvas.height=height;window.consoleRomDecoding=false;if(window.paintWholeConsole)window.paintWholeConsole(true);}
      };
      image.onerror=function(){reject(new Error('游戏数据读取失败'));};image.src='../cartridges/'+game.rom;
    });
  }

  function pressKeys(keys) {
    if (!gba) return;
    if (firstPicture && !gba.paused && (keys.includes(0) || keys.includes(3))) gameplayStarted = true;
    for (var i = 0; i < keys.length; i += 1) {
      keyPressCounts[keys[i]] += 1;
      gba.keypad.currentDown &= ~(1 << keys[i]);
    }
    if(keys.indexOf(0)>=0||keys.indexOf(1)>=0)refreshRapidFire();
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
    if(keys.indexOf(0)>=0||keys.indexOf(1)>=0)refreshRapidFire();
  }

  function releaseKeys(keys, button) {
    releaseKeyState(keys);
    button.classList.remove("pressed");
  }

  function toggleHold(key) {
    var target = holdTargets[key];
    if (!gba || !target) return false;
    var enabled = !heldKeys[key];
    heldKeys[key] = enabled;
    if (enabled) pressKeys([key]);
    else releaseKeyState([key]);
    target.classList.toggle("hold-active", enabled);
    target.setAttribute("aria-pressed", String(enabled));
    return true;
  }

  function releaseAllKeys() {
    heldKeys = [];
    holdTargets.forEach(function (target) {
      target.classList.remove("hold-active");
      target.setAttribute("aria-pressed", "false");
    });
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
    var thumb = dpad.querySelector(".joystick-thumb");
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

    function updateDirection(event, isPointerStart) {
      var bounds = dpadBounds || dpad.getBoundingClientRect();
      var rotated = document.body.classList.contains("manual-landscape");
      var dx = event.clientX - (bounds.left + bounds.width / 2);
      var dy = event.clientY - (bounds.top + bounds.height / 2);
      var x = rotated ? dy : dx;
      var y = rotated ? -dx : dy;
      var horizontal;
      var vertical;
      if (joystickMode) {
        var radius = Math.min(bounds.width, bounds.height) / 2;
        var distance = Math.hypot(x, y);
        if (isPointerStart && distance > radius) return false;
        var travel = 54 / Math.max(radius, distance);
        thumb.style.transform = "translate(-50%, -50%) translate(" + (x * travel) + "%, " + (y * travel) + "%)";
        // Sector zero points right. The remaining sectors advance clockwise in 45° steps.
        var sector = (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8;
        var outsideDeadZone = distance > radius * 0.20;
        horizontal = outsideDeadZone && sector !== 2 && sector !== 6;
        vertical = outsideDeadZone && sector !== 0 && sector !== 4;
      } else {
        // Reserve diagonals for a narrow area around each corner on the D-pad.
        var ax = Math.abs(x) * 2 / (rotated ? bounds.height : bounds.width);
        var ay = Math.abs(y) * 2 / (rotated ? bounds.width : bounds.height);
        horizontal = ax > 0.18 && ax >= ay * 0.75;
        vertical = ay > 0.18 && ay >= ax * 0.75;
      }
      setDirection("left", horizontal && x < 0);
      setDirection("right", horizontal && x > 0);
      setDirection("up", vertical && y < 0);
      setDirection("down", vertical && y > 0);
      return true;
    }

    function releaseDpad() {
      window.clearTimeout(dpadReleaseTimer);
      dpadReleaseTimer = 0;
      setDirection("up", false);
      setDirection("down", false);
      setDirection("left", false);
      setDirection("right", false);
      activePointer = null;
      dpadBounds = null;
      thumb.style.transform = "";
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
      if (event.pointerId !== activePointer || dpadReleaseTimer) return;
      if (!joystickMode && event.type === "pointerup") scheduleDpadRelease();
      else releaseDpad();
    }

    dpad.addEventListener("pointerdown", function (event) {
      if (activePointer !== null) {
        if (!dpadReleaseTimer) return;
        releaseDpad();
      }
      event.preventDefault();
      unlockAudio();
      window.clearTimeout(dpadReleaseTimer);
      activePointer = event.pointerId;
      dpadPressedAt = Date.now();
      dpadBounds = dpad.getBoundingClientRect();
      if (!updateDirection(event, true)) {
        releaseDpad();
        return;
      }
      dpad.setPointerCapture(event.pointerId);
      shortHaptic();
    });
    dpad.addEventListener("pointermove", function (event) {
      if (event.pointerId === activePointer && !dpadReleaseTimer) updateDirection(event);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (name) {
      dpad.addEventListener(name, handleDpadEnd);
    });
    window.addEventListener("pointerup", handleDpadEnd, true);
    window.addEventListener("pointercancel", handleDpadEnd, true);
    controlResetters.push(releaseDpad);
  }

  function bindControls() {
    var buttons = document.querySelectorAll("[data-key], [data-keys]");
    Array.prototype.forEach.call(buttons, function (button) {
      if (button.classList.contains("direction")) return;
      var keys;
      var comboTargets = [];
      function readButtonKeys(){
        var keyList = button.getAttribute("data-keys") || button.getAttribute("data-key");
        keys = keyList.split(",").map(Number);
        comboTargets = button.hasAttribute("data-keys") ? keys.map(function(key){
          return document.querySelector('.action[data-key="'+key+'"]');
        }).filter(Boolean) : [];
      }
      readButtonKeys();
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
        unlockAudio();
        if (releaseTimers[event.pointerId]) {
          window.clearTimeout(releaseTimers[event.pointerId]);
          delete releaseTimers[event.pointerId];
          releaseKeyState(keys);
        }
        readButtonKeys();
        if (button.classList.contains("action") && toggleHold(keys[0])) {
          shortHaptic();
          return;
        }
        activePointers[event.pointerId] = Date.now();
        button.setPointerCapture(event.pointerId);
        pressKeys(keys);
        button.classList.add("pressed");
        comboTargets.forEach(function (target) { target.classList.add("pressed"); });
        shortHaptic();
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

  function bindPlayerInput() {
    var buttons = Array.from({ length: 10 }, function (_, key) {
      return document.querySelector('[data-key="' + key + '"]');
    });
    controlResetters.push(bindDesktopControls({
      canPlay: function () {
        return !!gba.rom && !gba.paused && !document.hidden && document.hasFocus() &&
          !document.querySelector('.save-dialog-backdrop:not([hidden]), .web-rank[open], .card-preview-backdrop, .combo-position-toolbar:not([hidden])');
      },
      setButton: function (key, down) {
        if (down) {
          unlockAudio();
          pressKeys([key]);
        } else {
          releaseKeyState([key]);
        }
        if (buttons[key]) buttons[key].classList.toggle('pressed', keyPressCounts[key] > 0);
      },
      openSettings: function () {
        utilityMenu.hidden = true;
        return pauseForPanel();
      },
      focusGame: function () { document.querySelector('[data-action="menu"]').focus(); }
    }));
  }

  function lockPageGestures() {
    ["touchmove", "gesturestart", "gesturechange", "gestureend"].forEach(function (name) {
      document.addEventListener(name, function (event) {
        if(name==="touchmove" && event.target.closest && event.target.closest(".utility-panel, .save-dialog, .web-rank, .desktop-controls, .card-preview-panel"))return;
        event.preventDefault();
      }, { passive: false });
    });
    ["contextmenu", "selectstart", "dragstart"].forEach(function (name) {
      document.addEventListener(name, function (event) {
        if(event.target.id==="cheat-codes" || event.target.id==="cheat-description")return;
        event.preventDefault();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll(".controls, .screen-ratio"), function (zone) {
      ["touchstart", "touchend", "dblclick"].forEach(function (name) {
        zone.addEventListener(name, function (event) {
          event.preventDefault();
        }, { passive: false });
      });
    });
  }

  function bindFunctions() {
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
    try { shellColorIndex = Number(localStorage.getItem('dark-phantom-shell-color')) || 0; } catch (error) {}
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
        button.style.setProperty('--action-shadow-color', shade);
        button.style.setProperty('--action-shadow-ambient', 'rgba(' + base.join(',') + ',.22)');
      });
      var dark = shellColorIndex === 6;
      document.querySelectorAll('.system-buttons button,.function-bar button').forEach(function (button) {
        button.style.background = dark ? 'rgba(255,255,255,.12)' : 'rgba(45,45,55,.16)';
        button.style.color = dark ? '#f0f0f2' : '#333338';
        var label = button.querySelector('span');
        if (label) label.style.color = dark ? '#f0f0f2' : '#333338';
      });
      colorButton.textContent = '变色';
    }
    renderShellColor();
    colorButton.addEventListener('click', function () {
      shellColorIndex = (shellColorIndex + 1) % shellColors.length;
      renderShellColor();
      try { localStorage.setItem('dark-phantom-shell-color', String(shellColorIndex)); } catch (error) {}
    });
    var hapticButton = document.querySelector('[data-action="haptic"]');
    function renderHaptic() {
      hapticButton.textContent = hapticEnabled ? '振动开' : '振动关';
      hapticButton.setAttribute('aria-pressed', String(hapticEnabled));
    }
    renderHaptic();
    hapticButton.addEventListener('click', function () {
      hapticEnabled = !hapticEnabled;
      try { localStorage.setItem('dark-phantom-haptic', hapticEnabled ? 'on' : 'off'); } catch (error) {}
      renderHaptic();
      if (hapticEnabled) shortHaptic();
    });
    document.querySelector('[data-action="sound"]').addEventListener('click',function(){
      soundEnabled=!soundEnabled;
      this.textContent=soundEnabled?'声音开':'声音关';
      this.setAttribute('aria-pressed',String(soundEnabled));
      unlockAudio();
      if(soundEnabled)restoreGameAudio();
    });
    stateSlots.forEach(function(_, index){
      var row=document.querySelector('[data-slot="'+index+'"]');
      var actions=document.createElement('div');
      actions.className='save-card-actions';
      function button(label,action){
        var element=document.createElement('button');
        element.type='button';
        element.textContent=label;
        element.addEventListener('click',action);
        actions.appendChild(element);
        return element;
      }
      function addImport(label,accept,read){
        var picker=document.createElement('input');
        picker.type='file';
        picker.accept=accept;
        picker.hidden=true;
        var trigger=button(label,function(){picker.click();});
        picker.addEventListener('change',async function(){
          var file=picker.files[0];
          picker.value='';
          if(!file)return;
          if(saveBusy||pendingLoad||restoreInProgress)return showStatus('存读档处理中，请稍候');
          saveBusy=true;
          trigger.disabled=true;
          try{
            var slot=await read(file);
            var existing=await window.gbaSaveStore.load(index);
            if((existing||stateSlots[index])&&!confirm('将导入的进度覆盖到存档 '+(index+1)+'？'))return;
            await writeInstantSlot(index,slot);
            updateSaveDialog();
            showStatus('导入成功，点击读档继续');
          }catch(error){
            alert('导入失败：'+(error.message||error.errMsg||'未知错误'));
          }finally{
            saveBusy=false;
            trigger.disabled=false;
          }
        });
        actions.appendChild(picker);
      }
      var exportButton=button('导出存档卡',async function(){
        exportButton.disabled=true;
        try{
          if (!await window.gbaSaveCard.exportCard(pendingSnapshots[index] || stateSlots[index],index)) return;
          showStatus('存档卡已下载');
        }catch(error){
          showStatus(error.message||error.errMsg||'导出失败');
        }finally{
          exportButton.disabled=false;
        }
      });
      if(index<2)addImport('导入存档卡','image/png',window.gbaSaveCard.importCard);
      row.appendChild(actions);
    });

    var orientationButton = document.querySelector('[data-action="orientation"]');
    var wideDesktop = matchMedia('(min-width: 680px) and (min-height: 360px) and (hover: hover) and (pointer: fine)');
    var landscapeEnabled = false;
    function renderOrientation() {
      document.body.classList.toggle('desktop-landscape', landscapeEnabled && wideDesktop.matches);
      document.body.classList.toggle('manual-landscape', landscapeEnabled && !wideDesktop.matches);
      orientationButton.textContent = landscapeEnabled ? '竖屏' : '横屏';
      orientationButton.setAttribute('aria-pressed', String(landscapeEnabled));
      orientationButton.title = '切换横竖屏';
    }
    orientationButton.addEventListener('click', function () {
      releaseAllKeys();
      landscapeEnabled = !landscapeEnabled;
      renderOrientation();
    });
    wideDesktop.addEventListener('change', function () {
      releaseAllKeys();
      renderOrientation();
    });
    renderOrientation();
    document.querySelector('[data-action="save"]').addEventListener("click", function () {
      openSaveDialog();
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
    var menuButton=document.querySelector('[data-action="menu"]');
    var closeButton=utilityMenu.querySelector('[data-action="close-menu"]');
    var directionButtons = utilityMenu.querySelectorAll('[data-direction-mode]');
    function closeMenu(){
      utilityMenu.hidden=true;
      menuButton.focus();
    }
    menuButton.addEventListener('click',function(){
      releaseAllKeys();
      utilityMenu.hidden=false;
      utilityMenu.querySelector('[data-direction-mode][aria-pressed="true"]').focus();
    });
    closeButton.addEventListener('click',closeMenu);
    var filterButtons = Array.from(utilityMenu.querySelectorAll('[data-picture-filter]'));
    var filterFeedback = document.getElementById('picture-filter-feedback');
    var preferenceKey = 'ucg999-gba-preferences';
    function picturePreferences() {
      try {
        var preferences = JSON.parse(localStorage.getItem(preferenceKey) || '{}');
        if (preferences && typeof preferences === 'object' && !Array.isArray(preferences)) return preferences;
      } catch (error) {}
      return {};
    }
    function renderPictureFilter(filter) {
      filterButtons.forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.pictureFilter === filter));
      });
    }
    function selectPictureFilter(filter) {
      var active = window.setConsolePictureFilter(filter);
      renderPictureFilter(active);
      filterFeedback.textContent = active === filter ? '' : '增强暂不可用，已恢复原画';
      return active;
    }
    var savedFilter = picturePreferences().filter;
    selectPictureFilter(['original', 'enhanced', 'gb', 'crt'].includes(savedFilter) ? savedFilter : 'original');
    window.addEventListener('gba-picture-filter-fallback', function () {
      renderPictureFilter('original');
      filterFeedback.textContent = '增强暂不可用，已恢复原画';
    });
    filterButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        var preferences = picturePreferences();
        preferences.filter = selectPictureFilter(button.dataset.pictureFilter);
        try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch (error) {}
      });
    });
    document.querySelector('[data-action="restart-game"]').addEventListener('click',function(){
      if(saveBusy||pendingLoad||restoreInProgress)return showStatus('存读档处理中，请稍候');
      if(confirm('重新进入游戏？已保存的存档会保留。'))location.reload();
    });
    utilityMenu.addEventListener('click',function(event){
      if(event.target===utilityMenu)closeMenu();
    });
    utilityMenu.addEventListener('keydown',function(event){
      if(event.key==='Escape')closeMenu();
    });
    function on(action,handler){
      document.querySelector('[data-action="'+action+'"]').addEventListener('click',handler);
    }
    var directionPad = document.querySelector('.dpad');
    var joystick = directionPad.querySelector('.joystick');
    var colorButtons = Array.prototype.slice.call(utilityMenu.querySelectorAll('[data-direction-color]'));
    var directionModeKey = 'gba-direction-control';
    var directionColorKey = 'gba-joystick-color';
    try { joystickMode = localStorage.getItem(directionModeKey) === 'joystick'; } catch (error) {}
    function renderDirectionControl() {
      directionPad.classList.toggle('joystick-mode', joystickMode);
      directionPad.setAttribute('aria-label', joystickMode ? '方向摇杆' : '方向键');
      joystick.hidden = !joystickMode;
      var mode = joystickMode ? 'joystick' : 'dpad';
      Array.prototype.forEach.call(directionButtons, function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.directionMode === mode));
      });
    }
    renderDirectionControl();
    Array.prototype.forEach.call(directionButtons, function (button) {
      button.addEventListener('click', function () {
        var mode = button.dataset.directionMode;
        var useJoystick = mode === 'joystick';
        if (joystickMode === useJoystick) return;
        releaseAllKeys();
        joystickMode = useJoystick;
        renderDirectionControl();
        try { localStorage.setItem(directionModeKey, mode); } catch (error) {}
      });
    });
    function renderDirectionColor(color) {
      directionPad.dataset.directionColor = color;
      colorButtons.forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.directionColor === color));
      });
    }
    var savedDirectionColor;
    try { savedDirectionColor = localStorage.getItem(directionColorKey); } catch (error) {}
    var hasSavedColor = colorButtons.some(function (button) { return button.dataset.directionColor === savedDirectionColor; });
    renderDirectionColor(hasSavedColor ? savedDirectionColor : 'black');
    colorButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        var color = button.dataset.directionColor;
        renderDirectionColor(color);
        try { localStorage.setItem(directionColorKey, color); } catch (error) {}
      });
    });
    var comboDialog=document.getElementById('combo-dialog');
    function setComboDialog(id,open){
      var dialog=document.getElementById(id);
      dialog.hidden=!open;
      if(open)dialog.querySelector('button,select').focus();
    }
    var holdInputs = Array.prototype.slice.call(holdDialog.querySelectorAll('.combo-options input'));
    var holdStatus = document.getElementById('hold-status');
    var holdSettings = utilityMenu.querySelector('[data-action="hold-settings"]');
    function updateHoldStatus() {
      var count = holdInputs.filter(function (input) { return input.checked; }).length;
      holdStatus.textContent = '已选择 ' + count + '/' + holdInputs.length;
    }
    function closeHoldSettings() {
      setComboDialog('hold-dialog', false);
      utilityMenu.hidden = false;
      holdSettings.focus();
    }
    on('hold-settings', function () {
      holdInputs.forEach(function (input) { input.checked = Boolean(holdTargets[Number(input.value)]); });
      updateHoldStatus();
      setComboDialog('utility-menu', false);
      setComboDialog('hold-dialog', true);
    });
    holdDialog.addEventListener('change', updateHoldStatus);
    on('apply-hold', function () {
      releaseAllKeys();
      holdTargets.forEach(function (target) { target.removeAttribute('aria-pressed'); });
      holdTargets = [];
      var selected = holdInputs.filter(function (input) { return input.checked; });
      selected.forEach(function (input) {
        var target = document.querySelector('.controls .action[data-key="' + input.value + '"]');
        target.setAttribute('aria-pressed', 'false');
        holdTargets[Number(input.value)] = target;
      });
      holdSettings.textContent = '按键长按（' + (selected.length ? selected.length + '键' : '关') + '）';
      setComboDialog('hold-dialog', false);
      closeMenu();
    });
    on('close-hold', closeHoldSettings);
    holdDialog.addEventListener('click', function (event) {
      if (event.target === holdDialog) closeHoldSettings();
    });
    holdDialog.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeHoldSettings();
    });
    comboDialog.addEventListener('keydown',function(event){
      if(event.key==='Escape')returnToMenu();
    });
    comboDialog.addEventListener('click',function(event){
      if(event.target===comboDialog)returnToMenu();
    });
    var comboButtons = Array.prototype.slice.call(document.querySelectorAll('.combo-key'));
    var comboSlot = document.getElementById('combo-slot');
    var comboButton = comboButtons[0];
    var comboStorageKey = 'dark-phantom-combo-keys';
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
    var comboInputs = Array.prototype.slice.call(comboDialog.querySelectorAll('.combo-options input'));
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
      comboMenuButton.textContent = count ? '组合键（' + count + '个）' : '组合键（关）';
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
      setComboDialog('utility-menu', false);
      selectComboSlot();
      setComboDialog('combo-dialog', true);
    });
    comboInputs.forEach(function (input) { input.addEventListener('change', renderComboSelection); });
    function returnToMenu() {
      setComboDialog('combo-dialog', false);
      setComboDialog('utility-menu', true);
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
      setComboDialog('utility-menu', false);
      comboPositioner.start();
    });
    on('close-combo', returnToMenu);

    var cheatEngine = window.GBA_CHEATS;
    var cheats = cheatEngine.attach(gba);
    var cheatsDialog = document.getElementById('cheats-dialog');
    var presetCheats = isDarkPhantom ? window.GBA_DARK_PRESETS.mount(gba, cheatsDialog, showStatus) : null;
    if (game.acePresets) presetCheats = window.GBA_ACE_PRESETS.mount(gba, cheatsDialog);
    if (game.rhythmPresets) {
      window.GBA_RHYTHM_PRESETS.mount(gba, cheatsDialog);
      presetCheats = { reset: function () { window.gbaRhythmPresets.disableAll(); } };
    }
    if (game.dreamTools) {
      dreamTools = window.createDreamTools(gba);
      var section = document.createElement('details');
      section.className = 'dream-fixed-cheats'; section.open = true;
      var heading = document.createElement('summary'); heading.textContent = '内置金手指'; section.appendChild(heading);
      var list = document.createElement('ul'), feedback = document.createElement('p');
      feedback.setAttribute('role', 'status');
      section.appendChild(list); section.appendChild(feedback);
      dreamTools.render(list, feedback);
      var speed = cheatsDialog.querySelector('.speed-options');
      speed.parentNode.insertBefore(section, speed.nextSibling);
      presetCheats = dreamTools;
    }
    function canApplyTacticsCheat() {
      if (pendingLoad || restoreInProgress || saveBusy) throw new Error('存读档处理中，请稍候再使用金手指');
    }
    if (game.id === 'sangokushi-eiketsuden-cn-pc101') {
      var moneyCheat = window.GBA_EIKETSUDEN_PRESETS.mount(gba, cheatsDialog, showStatus, canApplyTacticsCheat);
      var tacticsCheats = window.GBA_EIKETSUDEN_TACTICS.mount(gba, cheatsDialog, showStatus, canApplyTacticsCheat);
      presetCheats = { reset: function () { moneyCheat.setEnabled(false); tacticsCheats.setMove(false); } };
    }
    if (game.id === 'sangokushi-koumeiden-cn-pc101') {
      presetCheats = window.GBA_KOUMEIDEN_PRESETS.mount(gba, cheatsDialog, showStatus, canApplyTacticsCheat);
    }
    var speedOptions = cheatsDialog.querySelector('.speed-options');
    speedOptions.querySelector('[value="1"]').checked = true;
    speedOptions.addEventListener('change', function (event) {
      var multiplier = Number(event.target.value);
      gba.speedMultiplier = multiplier;
      showStatus(multiplier === 1 ? '已恢复正常速度' : '已开启' + multiplier + '倍速');
    });
    var cheatEditor = document.getElementById('cheat-editor');
    var cheatForm = document.getElementById('cheat-form');
    var cheatSubmit = cheatForm.querySelector('[type="submit"]');
    var cheatDescription = document.getElementById('cheat-description');
    var cheatInput = document.getElementById('cheat-codes');
    var cheatFormat = document.getElementById('cheat-format');
    var cheatStatus = document.getElementById('cheat-status');
    var cheatList = document.getElementById('cheat-list');
    var cheatEmpty = document.getElementById('cheat-empty');
    var cheatEntries = [];
    var maxCheatEntries = 24;
    var cheatStorageKey = 'gba-cheat-list-v1:' + location.pathname.replace(/\/index\.html$/, '/') + ':' + gba.mmu.cart.code + (game.cheatNamespace ? ':' + game.id : '');
    var formatOptions = Array.prototype.slice.call(cheatFormat.options, 1);
    var cheatWrites = Promise.resolve();
    var cheatStorageReadable = false;
    cheatSubmit.disabled = true;
    function addStoredCheat(item) {
        if (!item || typeof item.description !== 'string' || typeof item.text !== 'string' ||
            !item.description.trim() || item.description.length > 60 || item.text.length > 6000 ||
            (item.format !== 'auto' && !formatOptions.some(function (option) { return option.value === item.format; }))) return;
        try {
          var parsed = cheatEngine.parse(item.text, item.format);
          if (parsed.length) cheatEntries.push({
            description: item.description, text: item.text, format: item.format, codes: parsed, enabled: false
          });
        } catch (error) {}
    }
    function cheatSnapshot() {
      return cheatEntries.map(function (entry) {
        return { description: entry.description, text: entry.text, format: entry.format };
      });
    }
    window.gbaSaveStore.loadSetting(cheatStorageKey).then(async function (savedCheats) {
      if (Array.isArray(savedCheats)) savedCheats.slice(0, maxCheatEntries).forEach(addStoredCheat);
      cheatStorageReadable = true;
      var bundledKey = cheatStorageKey + ':bundled-v1';
      if (game.bundledCheats && !await window.gbaSaveStore.loadSetting(bundledKey)) {
        game.bundledCheats.forEach(function (preset) {
          var exists = cheatEntries.some(function (entry) { return entry.text === preset.text && entry.format === preset.format; });
          if (!exists && cheatEntries.length < maxCheatEntries) addStoredCheat(preset);
        });
        await window.gbaSaveStore.saveSetting(cheatStorageKey, cheatSnapshot());
        await window.gbaSaveStore.saveSetting(bundledKey, true);
      }
    }).catch(function () {
      cheatStatus.textContent = '暂时无法同步金手指列表，可重新打开游戏后重试。';
    }).then(function () {
      renderCheatList();
      cheatSubmit.disabled = false;
    });

    function saveCheatList(message) {
      if (!cheatStorageReadable) {
        cheatStatus.textContent = '无法核对旧列表，本次改动只在当前游戏有效。';
        return;
      }
      var snapshot = cheatSnapshot();
      cheatStatus.textContent = message;
      cheatWrites = cheatWrites.then(function () {
        return window.gbaSaveStore.saveSetting(cheatStorageKey, snapshot);
      }).catch(function () {
        cheatStatus.textContent = '金手指列表未保存，当前改动仅在本次打开时有效。';
      });
    }

    function syncCheats() {
      var activeCodes = [];
      cheatEntries.forEach(function (entry) {
        if (entry.enabled) activeCodes.push.apply(activeCodes, entry.codes);
      });
      cheats.setCodes(activeCodes);
    }

    function renderCheatList() {
      cheatEmpty.hidden = cheatEntries.length > 0;
      cheatList.textContent = '';
      cheatEntries.forEach(function (entry, index) {
        var row = document.createElement('li');
        var label = document.createElement('label');
        var checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = entry.enabled;
        var description = document.createElement('span');
        description.textContent = entry.description;
        label.appendChild(checkbox);
        label.appendChild(description);
        row.appendChild(label);
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '删除';
        remove.setAttribute('aria-label', '删除' + entry.description);
        row.appendChild(remove);
        cheatList.appendChild(row);
        checkbox.addEventListener('change', function () {
          var previous = entry.enabled;
          entry.enabled = checkbox.checked;
          try {
            syncCheats();
            cheatStatus.textContent = entry.enabled ? '已启用「' + entry.description + '」' : '已停用，已写入的数值可能保留。';
          } catch (error) {
            entry.enabled = previous;
            checkbox.checked = previous;
            cheatStatus.textContent = error.message;
          }
        });
        remove.addEventListener('click', function () {
          cheatEntries.splice(index, 1);
          syncCheats();
          renderCheatList();
          saveCheatList('已删除「' + entry.description + '」');
        });
      });
    }
    renderCheatList();
    closeAllCheats = function (reason) {
      cheats.setCodes([]);
      cheatEntries.forEach(function (entry) { entry.enabled = false; });
      if (presetCheats) presetCheats.reset();
      renderCheatList();
      if (reason) cheatStatus.textContent = reason;
    };
    if (isDarkPhantom) window.GBA_DARK_SAFETY.attach(gba, closeAllCheats, showStatus);
    function closeCheats(){
      setComboDialog('cheats-dialog',false);
      document.querySelector('[data-action="cheats"]').focus();
    }
    on('cheats',function(){
      releaseAllKeys();
      setComboDialog('cheats-dialog',true);
    });
    on('close-cheats',closeCheats);
    cheatsDialog.addEventListener('click',function(event){
      if(event.target===cheatsDialog)closeCheats();
    });
    cheatsDialog.addEventListener('keydown',function(event){
      if(event.key==='Escape')closeCheats();
    });
    cheatForm.addEventListener('submit', function (event) {
      event.preventDefault();
      try {
        var description = cheatDescription.value.trim();
        if (!description) throw new Error('请填写描述');
        if (cheatEntries.length >= maxCheatEntries) throw new Error('最多保留 ' + maxCheatEntries + ' 项，请先删除不用的记录');
        var text = cheatInput.value.trim();
        var format = cheatFormat.value;
        var result = format === 'detect' || format === 'shark'
          ? cheatEngine.detect(text, format)
          : { format: format, codes: cheatEngine.parse(text, format) };
        if (!result.codes.length) throw new Error('请先输入金手指代码');
        cheatEntries.push({ description: description, text: text, format: result.format, codes: result.codes, enabled: false });
        var formatName = formatOptions.find(function (option) { return option.value === result.format; }).textContent;
        cheatForm.reset();
        cheatEditor.open = false;
        cheatEditor.querySelector('summary').focus();
        renderCheatList();
        document.getElementById('custom-cheat-records').open = true;
        saveCheatList('已添加「' + description + '」，格式为 ' + formatName + '。勾选后启用。');
      } catch (error) {
        cheatStatus.textContent = error.message;
      }
    });
    utilityMenu.querySelector('[data-action="rapid"]').addEventListener('click',function(){
      rapidLevel=(rapidLevel+1)%4;
      this.textContent='按键连发（'+['关','低','中','高'][rapidLevel]+'）';
      refreshRapidFire();
    });
    document.querySelector('[data-action="screenshot"]').addEventListener("click", function () {
      closeMenu();
      var canvas = document.getElementById("main-canvas");
      window.gbaDownload(canvas.toDataURL("image/png"), game.title + "-截图.png");
      showStatus("截图已下载");
    });
  }

  function openSaveDialog() {
    if(!loadingStoredSlots){
      loadingStoredSlots=true;
      var failed=[];
      Promise.all(stateSlots.map(function(_, index){
        return window.gbaSaveStore.load(index).then(function(slot){
          if(slot&&!stateSlots[index])stateSlots[index]=slot;
        }).catch(function(){failed.push(slotLabels[index]);});
      })).then(function(){
        updateSaveDialog();
        if(failed.length){
          loadingStoredSlots=false;
          saveFeedback(failed.join('、')+'读取失败，可尝试其他槽位或导入存档卡。');
        }
      });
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
    exportButton.addEventListener('click', async function () {
      try { await window.UcgMemberAccess.requireSave(true); }
      catch(error) { feedback.textContent=error.message;return; }
      var save = gba.mmu.save;
      if (!save || !save.view) {
        feedback.textContent = '当前卡带没有游戏内存档区';
        return;
      }
      var bytes = new Uint8Array(save.view.buffer, save.view.byteOffset, save.view.byteLength);
      window.gbaDownload(new Blob([bytes], { type: 'application/octet-stream' }), game.title + '.sav');
      feedback.textContent = '已导出游戏内存档';
    });

    picker.addEventListener('change', async function () {
      var file = picker.files[0];
      picker.value = '';
      if (!file) return;
      importButton.disabled = true;
      try {
        await window.UcgMemberAccess.requireSave(true);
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
        if (!window.confirm('导入会替换「' + game.title + '」的游戏内记录并重启。继续导入？')) return;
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

  function saveFeedback(message) {
    document.getElementById('save-feedback').textContent = message;
  }

  async function writeInstantSlot(index, snapshot) {
    var backup = await window.gbaSaveStore.save(index, snapshot);
    stateSlots[index] = snapshot;
    if (index === 0 && backup) stateSlots[2] = backup;
    pendingSnapshots[index] = null;
    return backup;
  }

  var saveBusy = false;
  async function saveToSlot(index) {
    if (saveBusy||pendingLoad||restoreInProgress) return showStatus('存读档处理中，请稍候');
    if (!confirm('将当前进度保存到存档 '+(index+1)+'？已有进度将被覆盖。')) return;
    saveBusy = true;
    saveFeedback('正在写入存档，请稍候…');
    var snapshot;
    var shouldResume = !gba.paused;
    try {
      releaseAllKeys();
      gba.pause();
      snapshot = {
      state: gba.freeze(),
      savedAt: "已保存 " + new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    };
      if (shouldResume) gba.runStable();
      var backup = await writeInstantSlot(index,snapshot);
      updateSaveDialog();
      saveFeedback('已保存到存档 '+(index+1)+(backup?'，上一份已自动备份':''));
    } catch(error) {
      if(snapshot)pendingSnapshots[index]=snapshot;
      saveFeedback('保存失败：'+(error.message||error.errMsg||'存储不可用')+(snapshot?'。可导出存档卡保留本次进度。':''));
    }
    finally { saveBusy = false; if(shouldResume && gba.paused && !document.hidden) gba.runStable(); }
  }

  function loadFromSlot(index) {
    if (saveBusy||pendingLoad||restoreInProgress) return showStatus('存读档处理中，请稍候');
    var slot = stateSlots[index];
    if (!slot) return;
    var label=slotLabels[index];
    if(!confirm('读取「'+label+'」？当前未保存的进度将丢失。'))return;
    var shouldResume = !gba.paused;
    releaseAllKeys();
    gba.pause();
    var rollback;
    try {
      if(!slot.state||!slot.state.cpu||!slot.state.mmu||!slot.state.video) throw new Error('存档数据不完整');
      rollback = gba.freeze();
      gba.defrost(slot.state);
    } catch(error) {
      if(rollback && !restorePreviousGame({rollback:rollback,resume:shouldResume})){
        return openRecovery('读档失败，已保存的存档仍可在重启后选择。',false);
      }
      if(!rollback && shouldResume)gba.runStable();
      saveFeedback('读档失败：'+(error.message||'存档不兼容'));
      return;
    }
    lastFrameAt=Date.now();
    if(shouldResume)pendingLoad={rollback:rollback,resume:true,label:label,frames:0,drawn:false,startedAt:lastFrameAt};
    if (shouldResume) gba.runStable();
    unlockAudio();
    if(shouldResume && soundEnabled && gba.audio.context && gba.audio.jsAudio){
      try{gba.audio.jsAudio.disconnect(gba.audio.context.destination);}catch(error){}
      try{gba.audio.jsAudio.connect(gba.audio.context.destination);}catch(error){}
    }
    closeSaveDialog();
    showStatus(shouldResume?"正在检查读档后的画面…":"已读取"+label);
  }

  function readCaughtSpecies(mmu) {
    var save = mmu.load32(0x03005d8c) >>> 0;
    var trainer = mmu.load32(0x03005d90) >>> 0;
    if (save < 0x02000000 || save + 0x3b58 > 0x02040000 ||
        trainer < 0x02000000 || trainer + 0x90 > 0x02040000 ||
        !(mmu.loadU8(save + 0x137c) & 2)) return null;

    // This ROM's trainer card checks 414 species and corroborates each owned flag
    // against the three seen tables. Read the same bits without mutating the save.
    var count = 0;
    for (var byte = 0; byte < 52; byte++) {
      var caught = mmu.loadU8(trainer + 0x28 + byte) &
        mmu.loadU8(trainer + 0x5c + byte) &
        mmu.loadU8(save + 0x988 + byte) &
        mmu.loadU8(save + 0x3b24 + byte);
      if (byte === 51) caught &= 0x3f;
      for (; caught; caught &= caught - 1) count++;
    }
    return count;
  }


  function readRankSession() {
    var empty = { caught: null, frames: null };
    if (!gba || gba.paused || !firstPicture || !recovery.hidden ||
        pendingLoad || restoreInProgress || Date.now() - lastFrameAt >= 2500) return empty;
    if (!isDarkPhantom) return { caught: null, frames: gameplayStarted ? gameplayFrames : null };
    return { caught: readCaughtSpecies(gba.mmu), frames: readTrainerClock(gba.mmu) };
  }

  function readTrainerClock(mmu) {
    var trainer = mmu.load32(0x03005d90) >>> 0;
    if (trainer < 0x02000000 || trainer + 0x12 >= 0x02040000 || (trainer & 1)) return null;
    var hours = mmu.loadU16(trainer + 0x0e);
    var minutes = mmu.loadU8(trainer + 0x10);
    var seconds = mmu.loadU8(trainer + 0x11);
    var frames = mmu.loadU8(trainer + 0x12);
    return minutes < 60 && seconds < 60 && frames < 60 ? ((hours * 60 + minutes) * 60 + seconds) * 60 + frames : null;
  }

  var lastLeaveBackupFrame = -1;
  var leaveBackupWrite;
  async function saveLeaveBackup() {
    if (!gba || !firstPicture || !recovery.hidden || pendingLoad || restoreInProgress) return;
    if (isDarkPhantom ? !(readTrainerClock(gba.mmu) > 0) : !gameplayStarted) return;
    if (lastLeaveBackupFrame === lastFrameAt) return leaveBackupWrite;
    var frame = lastFrameAt;
    var snapshot = { state: gba.freeze(), savedAt: '已备份 ' + new Date().toLocaleString('zh-CN') };
    lastLeaveBackupFrame = frame;
    leaveBackupWrite = window.gbaSaveStore.saveLeaveBackup(snapshot).then(function () {
      stateSlots[3] = snapshot;
      updateSaveDialog();
    }).catch(function (error) {
      if (lastLeaveBackupFrame === frame) lastLeaveBackupFrame = -1;
      throw error;
    });
    return leaveBackupWrite;
  }

  function pauseForPanel() {
    if (!gba || gba.paused) return function () {};
    releaseAllKeys();
    gba.pause();
    return function () {
      if (document.hidden) {
        pausedForVisibility = true;
        return;
      }
      lastFrameAt = Date.now();
      if (pendingLoad) pendingLoad.startedAt = lastFrameAt;
      gba.runStable();
      restoreGameAudio();
    };
  }



  var exitButton = document.querySelector('[data-action="exit-game"]');
  var exitDialog = document.getElementById('exit-game-dialog');
  var exitForm = exitDialog.querySelector('form');
  var exitFeedback = document.getElementById('exit-game-feedback');
  var resumeAfterExitPrompt;
  var exitFromBack = false;
  var backingUpToExit = false;
  var exitBackupFailed = false;
  var mobileBackGuard = false;
  var hasBackDestination = false;
  var leftFromExitPrompt = false;

  function leaveGame(fromBack) {
    if (exitDialog.open) {
      leftFromExitPrompt = true;
      backingUpToExit = false;
      exitForm.querySelectorAll('button').forEach(function (button) { button.disabled = false; });
      exitDialog.close('leaving');
    }
    if (fromBack && hasBackDestination) {
      mobileBackGuard = false;
      window.top.history.go(-2);
    } else {
      window.top.location.assign('/gba');
    }
  }

  function showExitPrompt(fromBack) {
    if (exitDialog.open) return;
    if (!gba || !gba.rom) return leaveGame(fromBack);
    exitFromBack = fromBack;
    exitBackupFailed = false;
    exitFeedback.textContent = '';
    resumeAfterExitPrompt = pauseForPanel();
    exitDialog.returnValue = '';
    exitDialog.showModal();
  }

  function armMobileBackGuard() {
    if (!matchMedia('(hover: none) and (pointer: coarse)').matches) return;
    var alreadyArmed = history.state?.gbaBackGuard === true;
    hasBackDestination = history.length > (alreadyArmed ? 2 : 1);
    if (!alreadyArmed) history.pushState({ ...history.state, gbaBackGuard: true }, '');
    mobileBackGuard = true;
  }
  window.addEventListener('popstate', function (event) {
    if (!mobileBackGuard || event.state?.gbaBackGuard) return;
    history.pushState({ ...history.state, gbaBackGuard: true }, '');
    showExitPrompt(true);
  });
  exitButton.addEventListener('click', function () { showExitPrompt(false); });
  exitDialog.addEventListener('cancel', function (event) {
    if (backingUpToExit) event.preventDefault();
  });
  exitForm.addEventListener('submit', async function (event) {
    if (event.submitter?.value !== 'exit') return;
    event.preventDefault();
    if (backingUpToExit) return;
    if (exitBackupFailed) return leaveGame(exitFromBack);
    backingUpToExit = true;
    exitForm.querySelectorAll('button').forEach(function (button) { button.disabled = true; });
    exitFeedback.textContent = '正在保存离开备份…';
    try {
      await saveLeaveBackup();
      leaveGame(exitFromBack);
    } catch (error) {
      exitBackupFailed = true;
      exitFeedback.textContent = '离开备份保存失败。可以去存档，或再点一次直接退出。';
      exitForm.querySelectorAll('button').forEach(function (button) { button.disabled = false; });
      backingUpToExit = false;
    }
  });
  exitDialog.addEventListener('close', function () {
    if (exitDialog.returnValue === 'leaving') return;
    resumeAfterExitPrompt();
    if (exitDialog.returnValue === 'save') openSaveDialog();
    else if (!exitFromBack) exitButton.focus();
  });

  async function initialize() {
    var tip = document.getElementById("loading-tip");
    try {
      gba = new GameBoyAdvance({ registerInput: false, audioBufferSize: game.lowLatency ? 2048 : undefined });
      gba.keypad.pollGamepads = function () {};
      gba.logLevel = gba.LOG_ERROR;
      gba.reportFPS = function (fps) {
        if (fps < 48) {
          lowFpsSamples += 1;
          if (lowFpsSamples >= 3) gba.video.skipEvery = 2;
        } else {
          lowFpsSamples = 0;
        }
        if (game.lowLatency && gba.video.skipEvery) {
          recoveredFpsSamples = fps >= 56 ? recoveredFpsSamples + 1 : 0;
          if (recoveredFpsSamples >= 2) {
            gba.video.skipEvery = 0;
            recoveredFpsSamples = 0;
          }
        }
      };
      gba.setLogger(function (level, error) {
        console.error(error);
        gba.pause();
        handleGameFault('模拟器运行中断，可以重新进入游戏。',false);
      });
      // CSS handles visual scaling, so draw directly to the native 240x160 canvas.
      gba.context = window.gameConsoleBacking;
      gba.video.setBacking(window.gameConsoleBacking);
      gba.setBios(biosBin);
      gba.audio.masterEnable = true;
      var timeout;
      var rom=await Promise.race([decodeRom(),new Promise(function(resolve,reject){
        timeout=window.setTimeout(function(){reject(new Error('游戏数据加载超时'));},game.romLoadTimeoutMs || 25000);
      })]).then(function(value){window.clearTimeout(timeout);return value;},function(error){window.clearTimeout(timeout);throw error;});
      if (isDarkPhantom) {
        fixUnderwaterConnections(rom);
        fixDarkPhantomMapEvents(rom);
      }
      if (!gba.setRom(rom)) throw new Error("ROM 无法识别");
      bindControls();
      bindPlayerInput();
      bindFunctions();
      bindBatterySave();
      window.gbaSaveStore.prepareLeaveBackup().catch(function () {});
      var draw=gba.video.drawCallback;
      gba.video.drawCallback=function(){
        draw.apply(this,arguments);
        if(pendingLoad)pendingLoad.drawn=true;
      };
      var advance=gba.advanceFrame;
      gba.advanceFrame=function(){
        var result=advance.apply(this,arguments);
        lastFrameAt=Date.now();
        if (gameplayStarted) gameplayFrames++;
        if (gameplayStarted && gameplayFrames % 60 === 0 && !document.hidden && !gba.paused) {
          var taskDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
          if (gba._miniTaskDay !== taskDay) {
            gba._miniTaskDay = taskDay;
            window.parent.postMessage({ type: 'ucg-mini-game-play', gameId: game.id }, location.origin);
          }
        }
        if(pendingLoad)pendingLoad.frames++;
        return result;
      };
      probeStartedAt=lastFrameAt=Date.now();
      tip.textContent="正在启动游戏…";
      gba.runStable();
      window.setInterval(monitorGame,750);
    } catch (error) {
      openRecovery("加载失败："+(error.message||String(error)),false);
    }
  }

  recovery.querySelector('[data-action="retry-game"]').addEventListener('click',function(){location.reload();});
  recovery.querySelector('[data-action="continue-game"]').addEventListener('click',function(){
    recovery.hidden=true;
    probeStartedAt=lastFrameAt=Date.now();
    gba.runStable();
    unlockAudio();
  });
  window.addEventListener("blur", function () {
    releaseAllKeys();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      releaseAllKeys();
      saveLeaveBackup().catch(function () {});
    }
    if (document.hidden && gba && !gba.paused) {
      gba.pause();
      pausedForVisibility = true;
    } else if (!document.hidden && gba && pausedForVisibility && recovery.hidden) {
      pausedForVisibility = false;
      probeStartedAt=lastFrameAt=Date.now();
      if(pendingLoad)pendingLoad.startedAt=lastFrameAt;
      gba.runStable();
      restoreGameAudio();
    }
  });
  window.addEventListener('pagehide', function () { saveLeaveBackup().catch(function () {}); });
  window.addEventListener('pageshow',function(event){
    if (!event.persisted) return;
    if (leftFromExitPrompt) {
      leftFromExitPrompt = false;
      resumeAfterExitPrompt();
      armMobileBackGuard();
    }
    restoreGameAudio();
  });
  document.addEventListener('pointerdown',function(){
    var context=gba&&gba.audio&&gba.audio.context;
    if(context&&context.state!=='running'&&context.state!=='closed')restoreGameAudio();
  },true);
  function showWelcome() {
    document.getElementById('loading-tip').hidden=true;
    var welcome = document.createElement('div');
    welcome.className = 'welcome-screen';
    var heading = document.createElement('h1');
    heading.textContent = '欢迎来到你的游戏时间';
    var subtitle = document.createElement('p');
    subtitle.textContent = game.title;
    if (game.sourceUpdateVersion) {
      var release = document.createElement('small');
      release.className = 'game-source-update';
      release.textContent = '小工具更新号 v' + game.sourceUpdateVersion;
      subtitle.appendChild(release);
    }
    var start = document.createElement('button');
    start.textContent = '确定，开始游戏';
    start.className='welcome-start';
    welcome.appendChild(heading); welcome.appendChild(subtitle); welcome.appendChild(start);
    var recommendation=document.createElement('p');recommendation.className='welcome-recommendation';recommendation.textContent='来自游戏历险记的推荐';welcome.appendChild(recommendation);
    document.querySelector('.screen-ratio').appendChild(welcome);

    start.focus();
    lockPageGestures();
    function beginGame() {
      if (start.disabled) return;
      start.disabled = true;
      armMobileBackGuard();
      welcome.remove();
      document.getElementById('loading-tip').hidden=false;
      initialize();
    }
    function inStartButton(x,y) {
      var bounds=start.getBoundingClientRect();
      return x>=bounds.left&&x<=bounds.right&&y>=bounds.top&&y<=bounds.bottom;
    }
    start.addEventListener('click',beginGame);
    if (typeof window.PointerEvent === 'function') {
      start.addEventListener('pointerup',function(event){
        if((event.pointerType==='touch'||event.pointerType==='pen')&&inStartButton(event.clientX,event.clientY)){
          event.preventDefault();beginGame();
        }
      });
    } else {
      start.addEventListener('touchend',function(event){
        var touch=event.changedTouches&&event.changedTouches[0];
        if(touch&&inStartButton(touch.clientX,touch.clientY)){event.preventDefault();beginGame();}
      },{passive:false});
    }
  }
  if (document.readyState === 'complete') showWelcome();
  else window.addEventListener('load', showWelcome, { once: true });
})();
