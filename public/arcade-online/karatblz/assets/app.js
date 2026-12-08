(function () {
  "use strict";

  // Current arcade interface adapted to the independent Karatblz JavaScript core.

  var gba = null;
  var soundEnabled = true;
  var stateSlots = [null, null, null];
  var pendingSnapshots = [null, null];
  var loadingStoredSlots = false;
  var statusTimer = 0;
  var keyPressCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var mediaRecorder = null;
  var pendingRecording = null;
  var recordStopTimer = 0;
  var recordCountdownTimer = 0;
  var pausedForVisibility = false;
  var menuPauseActive = false;
  var resumeAfterMenu = false;
  var minimumTapDuration = 55;
  var lastHapticTime = 0;
  var hapticEnabled = true;
  try { hapticEnabled = localStorage.getItem('arcade-karatblz-haptic') !== 'off'; } catch (error) {}
  var rapidLevel = 0;
  var rapidTimer = 0;
  var holdTargets = [];
  var heldKeys = [];
  var joystickMode = true;
  var utilityMenu = document.getElementById('utility-menu');
  var holdDialog = document.getElementById('hold-dialog');
  var controlResetters = [];
  var lowFpsSamples = 0;
  var recovery = document.getElementById('game-recovery');
  var firstPicture = false;
  var lastFrameAt = 0;
  var probeStartedAt = 0;
  var pendingLoad = null;
  var restoreInProgress = false;
  var coinFollowPending = false;
  var coinPulseTimer = 0;

  var companionBanner=document.querySelector('.karatblz-companion-banner');
  var companionBannerTimer=0,companionBannerPlayer=0;
  function showCompanionJoin(player,phase){
    if(phase==='reset'||phase==='cancelled'){
      if(phase==='reset'||player===companionBannerPlayer){
        clearTimeout(companionBannerTimer);
        companionBanner.hidden=true;
      }
      return;
    }
    clearTimeout(companionBannerTimer);
    companionBannerPlayer=player;
    companionBanner.dataset.phase=phase;
    companionBanner.querySelector('.karatblz-companion-badge').textContent=player+'P';
    var identity=window.karatblzPlayerIdentity;
    var profile=phase==='joined'&&identity&&identity.players(gba).filter(function(entry){return entry.player===player;})[0];
    companionBanner.querySelector('strong').textContent=profile?profile.name:player+'P';
    companionBanner.querySelector('.karatblz-companion-message').textContent=phase==='connecting'?'玩家正在连接…':'已加入 '+player+'P，一起闯关';
    companionBanner.hidden=false;
    if(phase==='joined')companionBannerTimer=setTimeout(function(){companionBanner.hidden=true;},2600);
  }

  function gatedCoin() {
    unlockAudio();
    window.requestRaidenCoin();
    return true;
  }

  function openRecovery(message, canWait) {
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
    var pixels=gba.getFramePixels();
    for(var offset=0;offset<pixels.length;offset+=4){
      if(pixels[offset]+pixels[offset+1]+pixels[offset+2]>24)return true;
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
    var miniTool = window.xhs && window.xhs.miniTool;
    if (miniTool && typeof miniTool.vibrateShort === "function") {
      try {
        var result = miniTool.vibrateShort({ type: "light" });
        if (result && typeof result.catch === "function") result.catch(function () {});
      } catch (error) {}
    }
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
    // Restore the speaker route without disconnecting the recorder destination.
    try { audio.jsAudio.disconnect(audio.context.destination); } catch (error) {}
    try { audio.jsAudio.connect(audio.context.destination); } catch (error) {}
  }

  function decodeRom() {
    return window.decodeArcadePngRom(6684672);
  }

  function pressKeys(keys) {
    if (!gba) return;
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
    if(gba&&gba.cancelTechnique)gba.cancelTechnique();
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
    var techniqueButton = document.querySelector('[data-karatblz-technique]');
    gba.onTechniqueState = function (active) {
      techniqueButton.classList.toggle('pressed', active);
      techniqueButton.setAttribute('aria-pressed', String(active));
    };
    function startTechnique(event) {
      event.preventDefault();
      unlockAudio();
      if (gba.triggerTechnique()) shortHaptic();
    }
    techniqueButton.addEventListener('pointerdown', function (event) {
      if (event.button === 0) startTechnique(event);
    });
    techniqueButton.addEventListener('pointercancel', function () { gba.cancelTechnique(); });
    techniqueButton.addEventListener('click', function (event) {
      if (event.detail === 0) startTechnique(event);
    });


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
        if(keys.indexOf(2)>=0&&gatedCoin())return;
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
    controlResetters.push(function(){
      if(coinPulseTimer){clearTimeout(coinPulseTimer);coinPulseTimer=0;releaseKeyState([2]);}
      document.querySelector('.system-buttons [data-key="2"]').classList.remove('pressed');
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
      Digit5: 2,
      Digit1: 3,
      Enter: 3,
      Backslash: 2
    };
    var held = {};

    function targetFor(key) {
      return document.querySelector('[data-key="' + key + '"]');
    }

    window.addEventListener("keydown", function (event) {
      if(document.querySelector('.card-preview-backdrop')||document.querySelector('.cloud-rank-overlay:not([hidden])'))return;
      if(!recovery.hidden||!utilityMenu.hidden||!holdDialog.hidden||!document.getElementById('combo-dialog').hidden||!document.getElementById('cheats-dialog').hidden)return;
      var key = keyMap[event.code];
      if (typeof key === "undefined" || held[event.code]) return;
      event.preventDefault();
      held[event.code] = true;
      if(key===2&&gatedCoin())return;
      pressKeys([key]);
      var target = targetFor(key);
      if (target) target.classList.add("pressed");
    }, true);

    window.addEventListener("keyup", function (event) {
      var key = keyMap[event.code];
      if (typeof key === "undefined" || !held[event.code]) return;
      event.preventDefault();
      delete held[event.code];
      if(key===2&&window.ARCADE_FOLLOW_GATE&&!window.ARCADE_FOLLOW_GATE.isLocalPreview())return;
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
        if(name==="touchmove" && event.target.closest && event.target.closest(".utility-panel, .cloud-rank-panel, .save-dialog"))return;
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
    if (location.search.indexOf('record-preview=1') >= 0 && !window.consoleRecordingIsDirect) {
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
    try { shellColorIndex = Number(localStorage.getItem('arcade-karatblz-shell-color')) || 0; } catch (error) {}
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
      Array.prototype.forEach.call(document.querySelectorAll('.controls .action'), function (button) {
        var index = button.classList.contains('combo-key') ? 3 : (button.classList.contains('b') ? 1 : 2);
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
      try { localStorage.setItem('arcade-karatblz-shell-color', String(shellColorIndex)); } catch (error) {}
    });
    var hapticButton = document.querySelector('[data-action="haptic"]');
    function renderHaptic() {
      hapticButton.textContent = hapticEnabled ? '振动开' : '振动关';
      hapticButton.setAttribute('aria-pressed', String(hapticEnabled));
    }
    renderHaptic();
    hapticButton.addEventListener('click', function () {
      hapticEnabled = !hapticEnabled;
      try { localStorage.setItem('arcade-karatblz-haptic', hapticEnabled ? 'on' : 'off'); } catch (error) {}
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
    [0,1,2].forEach(function(index){
      var row=document.querySelector('[data-slot="'+index+'"]');
      var actions=document.createElement('div');
      actions.className='save-card-actions';
      var inMiniTool=Boolean(window.xhs&&window.xhs.miniTool);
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
          var exported=await window.gbaSaveCard.exportCard(pendingSnapshots[index] || stateSlots[index],index);
          if(exported===false)return;
          alert('存档卡已导出。\n\n发送方：在聊天里选「文件」，发送原始 PNG。请勿选「图片」、截图或裁剪。\n\n接收方：下载原文件并保存到相册，在同款游戏里点「存档 → 导入存档卡」，导入后点「读档」。');
        }catch(error){
          showStatus(error.message||error.errMsg||'导出失败');
        }finally{
          exportButton.disabled=false;
        }
      });
      if(index!==2)addImport('导入存档卡','image/png',window.gbaSaveCard.importCard);
      if(!inMiniTool&&index!==2){
        button('导出 .sav',function(){
          try{window.gbaSaveCard.exportFile(pendingSnapshots[index] || stateSlots[index],index);}
          catch(error){showStatus(error.message||'导出失败');}
        });
        addImport('导入 .sav','.sav',window.gbaSaveCard.importFile);
      }
      row.appendChild(actions);
    });

    document.querySelector('[data-action="orientation"]').addEventListener("click", function () {
      var enabled = document.body.classList.toggle("manual-landscape");
      this.textContent = enabled ? "竖屏" : "横屏";
      releaseAllKeys();
    });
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
      syncFunctionPause();
      menuButton.focus();
    }
    menuButton.addEventListener('click',function(){
      releaseAllKeys();
      utilityMenu.hidden=false;
      syncFunctionPause();
      utilityMenu.querySelector('[data-direction-mode][aria-pressed="true"]').focus();
    });
    closeButton.addEventListener('click',closeMenu);
    document.querySelector('[data-action="restart-game"]').addEventListener('click',function(){
      if(saveBusy||pendingLoad||restoreInProgress)return showStatus('存读档处理中，请稍候');
      if(mediaRecorder&&mediaRecorder.state!=='inactive')return showStatus('请先结束录制');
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
    var directionModeKey = 'arcade-karatblz-direction-control-v1';
    var directionColorKey = 'arcade-karatblz-direction-color-v1';
    try { joystickMode = localStorage.getItem(directionModeKey) !== 'dpad'; } catch (error) {}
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
    renderDirectionColor(hasSavedColor ? savedDirectionColor : 'red');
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
    var comboStorageKey = 'arcade-karatblz-combo-keys';
    var allowedKeys = [0, 1, 4, 5, 6, 7];
    try {
      var savedCombos = JSON.parse(localStorage.getItem(comboStorageKey) || '[]');
      comboButtons.forEach(function (button, index) {
        var saved = savedCombos[index];
        if (!saved || !Array.isArray(saved.keys) || !saved.keys.length || saved.keys.length > 4 || new Set(saved.keys).size !== saved.keys.length || saved.keys.some(function (key) { return !allowedKeys.includes(key); })) return;
        button.setAttribute('data-keys', saved.keys.join(','));
        button.hidden = !saved.enabled;
        if (typeof saved.name === 'string') button.setAttribute('data-combo-name', cleanComboName(saved.name));
      });
    } catch (error) {}
    var comboPositioner = window.GBA_COMBO_POSITION.attach(document.querySelector('.controls'), comboButtons, releaseAllKeys);
    function cleanComboName(value) {
      return Array.from(String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ')).slice(0, 8).join('');
    }
    function saveCombos() {
      try { localStorage.setItem(comboStorageKey, JSON.stringify(comboButtons.map(function (button) { return { keys: button.getAttribute('data-keys').split(',').map(Number), enabled: !button.hidden, name: button.getAttribute('data-combo-name') || '' }; }))); } catch (error) {}
    }
    var comboMenuButton = document.querySelector('[data-action="combo"]');
    var comboInputs = Array.prototype.slice.call(comboDialog.querySelectorAll('.combo-options input'));
    var comboStatus = document.getElementById('combo-status');
    var comboName = document.getElementById('combo-name');
    var applyCombo = document.querySelector('[data-action="apply-combo"]');
    function updateComboLabels() {
      comboButtons.forEach(function (button, index) {
        var labels = button.getAttribute('data-keys').split(',').map(function (key) {
          var input = comboInputs.find(function (candidate) { return candidate.value === key; });
          return input ? input.parentElement.textContent : '';
        }).join('+');
        var name = cleanComboName(button.getAttribute('data-combo-name'));
        button.querySelector('span').textContent = name || labels;
        button.setAttribute('aria-label', '组合键' + (index + 1) + '：' + (name ? name + '，' : '') + labels);
        comboSlot.options[index].textContent = '组合键' + (index + 1) + (name ? ' · ' + name : '');
      });
      var count = comboButtons.filter(function (button) { return !button.hidden; }).length;
      comboMenuButton.textContent = count ? '组合键（' + count + '个）' : '组合键（关）';
    }
    function selectComboSlot() {
      comboButton = comboButtons[Number(comboSlot.value)];
      comboName.value = comboButton.getAttribute('data-combo-name') || '';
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
      comboButton.setAttribute('data-combo-name', cleanComboName(comboName.value));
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
    on('confirm-combo-position', closeMenu);

    var cheatEngine = window.GBA_CHEATS;
    var cheats = cheatEngine.attach(gba);
    var cheatsDialog = document.getElementById('cheats-dialog');
    gba.speedMultiplier=1;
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
    var cheatStorageKey = 'gba-cheat-list-v1:' + location.pathname.replace(/\/index\.html$/, '/') + ':' + gba.mmu.cart.code;
    var formatOptions = Array.prototype.slice.call(cheatFormat.options, 1);
    var cheatWrites = Promise.resolve();
    var cheatStorageReadable = false;
    cheatSubmit.disabled = true;
    window.gbaSaveStore.loadSetting(cheatStorageKey).then(function (savedCheats) {
      if (Array.isArray(savedCheats)) savedCheats.slice(0, maxCheatEntries).forEach(function (item) {
        if (!item || typeof item.description !== 'string' || typeof item.text !== 'string' ||
            !item.description.trim() || item.description.length > 60 || item.text.length > 6000 ||
            (item.format !== 'auto' && !formatOptions.some(function (option) { return option.value === item.format; }))) return;
        try {
          var parsed = cheatEngine.parse(item.text, item.format);
          if (parsed.length) cheatEntries.push({
            description: item.description, text: item.text, format: item.format, codes: parsed, enabled: false
          });
        } catch (error) {}
      });
      renderCheatList();
      cheatStorageReadable = true;
    }).catch(function () {
      cheatStatus.textContent = '暂时无法读取已保存的金手指。可关闭小工具后重试。';
    }).then(function () {
      cheatSubmit.disabled = false;
    });

    function saveCheatList(message) {
      if (!cheatStorageReadable) {
        cheatStatus.textContent = '无法核对旧列表，本次改动只在当前游戏有效。';
        return;
      }
      var snapshot = cheatEntries.map(function (entry) {
        return { description: entry.description, text: entry.text, format: entry.format };
      });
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
    function closeCheats(){
      setComboDialog('cheats-dialog',false);
      document.querySelector('[data-action="cheats"]').focus();
    }
    on('cheats',function(){
      releaseAllKeys();
      setComboDialog('cheats-dialog',true);
    });
    var companionKey='arcade-karatblz-companion-modes-v1';
    var companionModes={};
    try{companionModes=JSON.parse(localStorage.getItem(companionKey))||{};}catch(error){}
    Array.prototype.forEach.call(cheatsDialog.querySelectorAll('[data-companion-player]'),function(group){
      var player=Number(group.getAttribute('data-companion-player'));
      var mode=companionModes[player];
      if(mode!=='off')mode='random';
      Array.prototype.forEach.call(group.querySelectorAll('input'),function(input){input.checked=input.value===mode;});
      gba.companion.mode(player,mode);
      group.addEventListener('change',function(event){
        var input=event.target;
        if(!input.checked)return;
        gba.companion.mode(player,input.value);
        companionModes[player]=input.value;
        try{localStorage.setItem(companionKey,JSON.stringify(companionModes));}catch(error){}
      });
    });
    cheatsDialog.querySelector('[data-action="rescue-companions"]').addEventListener('click',function(){
      gba.companion.recover();
      closeCheats();
      showStatus('已恢复陪玩的行动');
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
      var miniTool = window.xhs && window.xhs.miniTool;
      if (!miniTool || typeof miniTool.saveImageToPhotosAlbum !== "function") {
        return showStatus("请在小红书内截图");
      }
      miniTool.saveImageToPhotosAlbum({ filePath: canvas.toDataURL("image/png") })
        .then(function () { showStatus("截图已保存"); })
        .catch(function () { showStatus("截图保存失败"); });
    });
    document.querySelector('[data-action="record"]').addEventListener("click", function () {
      if (pendingRecording) return publishRecording(pendingRecording.blob, pendingRecording.cover);
      if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        return;
      }
      startRecording();
    });
  }

  // One pause owner for the function bar and nested panels: closing a child
  // must not resume behind its parent, nor override an existing recovery pause.
  var functionPanels = '#utility-menu,#save-dialog,#cheats-dialog,#hold-dialog,#combo-dialog,.combo-position-toolbar,.cloud-rank-overlay,.card-preview-backdrop,.karatblz-avatar-dialog,#karatblz-join-overlay';
  function syncFunctionPause(){
    var panels=document.querySelectorAll(functionPanels),open=!!publishBusy;
    for(var i=0;i<panels.length;i++)if(!panels[i].hidden){open=true;break;}
    if(open){
      if(!menuPauseActive){resumeAfterMenu=!!(gba&&(!gba.paused||pausedForVisibility));menuPauseActive=true;pausedForVisibility=false;releaseAllKeys();}
      if(gba&&!gba.paused)gba.pause();
    }else if(menuPauseActive){
      var resume=resumeAfterMenu;menuPauseActive=false;resumeAfterMenu=false;releaseAllKeys();
      if(resume&&gba&&gba.loaded&&recovery.hidden&&!restoreInProgress&&!pendingLoad){
        if(document.hidden)pausedForVisibility=true;
        else{probeStartedAt=lastFrameAt=Date.now();gba.runStable();restoreGameAudio();}
      }
    }
  }
  var joinButton=document.querySelector('[data-action="mid-join"]');
  var joinOverlay=document.getElementById('karatblz-join-overlay');
  var joinCharacters=document.getElementById('karatblz-join-characters');
  var joinStatus=document.getElementById('karatblz-join-status');
  var joinInProgress=false;
  function closeMidJoin(){
    joinOverlay.hidden=true;
    joinCharacters.hidden=true;
    joinStatus.textContent='';
    document.body.classList.remove('karatblz-joining');
    joinButton.disabled=false;
    syncFunctionPause();
  }
  function openMidJoin(){
    if(joinButton.disabled)return;
    if(!gba||!gba.loaded||gba.paused||!recovery.hidden)return showStatus('请先进入游戏机');
    if(saveBusy||pendingLoad||restoreInProgress)return showStatus('存读档处理中，请稍候');
    if(mediaRecorder&&mediaRecorder.state!=='inactive')return showStatus('请先结束录制');
    if(window.KaratblzMidJoin.credits(gba)<1)return showStatus('请先投币，再中途加入');
    joinButton.disabled=true;
    document.body.classList.add('karatblz-joining');
    joinCharacters.hidden=false;
    joinOverlay.hidden=false;
    syncFunctionPause();
    joinCharacters.querySelector('[data-join-character]').focus();
  }
  async function joinMidway(character){
    if(joinInProgress||joinCharacters.hidden)return;
    joinInProgress=true;
    joinCharacters.hidden=true;
    joinStatus.textContent='正在加入游戏';
    try{
      await new Promise(function(resolve){setTimeout(resolve,450);});
      if(document.hidden)throw new Error('加入已取消，请重试');
      window.KaratblzMidJoin.enter(gba,character);
      window.dispatchEvent(new CustomEvent("raiden-round-start"));
      joinStatus.textContent='你已加入游戏';
      await new Promise(function(resolve){setTimeout(resolve,650);});
    }catch(error){
      showStatus(error.message||'加入失败');
    }finally{
      joinInProgress=false;
      closeMidJoin();
    }
  }
  function bindJoinTap(button,action){
    button.addEventListener('pointerup',function(event){if(event.button===0){event.preventDefault();action();}});
    button.addEventListener('click',function(event){if(event.detail===0)action();});
  }
  bindJoinTap(joinButton,openMidJoin);
  bindJoinTap(joinCharacters.querySelector('[data-join-cancel]'),closeMidJoin);
  Array.prototype.forEach.call(joinCharacters.querySelectorAll('[data-join-character]'),function(button){
    bindJoinTap(button,function(){joinMidway(Number(button.getAttribute('data-join-character')));});
  });
  joinCharacters.addEventListener('keydown',function(event){if(event.key==='Escape')closeMidJoin();});

  new MutationObserver(function(records){
    for(var i=0;i<records.length;i++){
      var r=records[i];if(r.type==='attributes'&&r.target.matches(functionPanels)){syncFunctionPause();return;}
      if(r.type==='childList'){
        var nodes=Array.prototype.slice.call(r.addedNodes).concat(Array.prototype.slice.call(r.removedNodes));
        for(var j=0;j<nodes.length;j++)if(nodes[j].nodeType===1&&(nodes[j].matches(functionPanels)||nodes[j].querySelector(functionPanels))){syncFunctionPause();return;}
      }
    }
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});

  function openSaveDialog() {
    if(!loadingStoredSlots){
      loadingStoredSlots=true;
      var failed=[];
      Promise.all([0,1,2].map(function(index){
        return window.gbaSaveStore.load(index).then(function(slot){
          if(slot&&!stateSlots[index])stateSlots[index]=slot;
        }).catch(function(){failed.push(index===2?'自动备份':'存档 '+(index+1));});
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
    syncFunctionPause();
  }

  function closeSaveDialog() {
    document.getElementById("save-dialog").hidden = true;
    syncFunctionPause();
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

  window.addEventListener('arcade-cloud-modal-open',releaseAllKeys);
  window.arcadeCloudSlots={
    get:async function(index){
      if(saveBusy||pendingLoad||restoreInProgress)throw new Error('存读档处理中，请稍候');
      var slot=stateSlots[index]||await window.gbaSaveStore.load(index);
      if(!slot)throw new Error('请先保存这个槽位');
      return slot;
    },
    install:async function(index,slot){
      if(saveBusy||pendingLoad||restoreInProgress)throw new Error('存读档处理中，请稍候');
      saveBusy=true;
      try{
        var existing=stateSlots[index]||await window.gbaSaveStore.load(index);
        if(existing&&!confirm('将云端进度保存到本地存档 '+(index+1)+'？原进度请先导出存档卡。'))return false;
        await writeInstantSlot(index,slot);updateSaveDialog();
        saveFeedback('云端进度已保存到本地存档 '+(index+1)+'，点击读档继续');return true;
      }finally{saveBusy=false;}
    }
  };

  function loadFromSlot(index) {
    if(mediaRecorder && mediaRecorder.state !== 'inactive') return showStatus('请先结束录制，再读档');
    if (saveBusy||pendingLoad||restoreInProgress) return showStatus('存读档处理中，请稍候');
    var slot = stateSlots[index];
    if (!slot) return;
    var label=index===2?'自动备份':'存档 '+(index+1);
    if(!confirm('读取「'+label+'」？当前未保存的进度将丢失。'))return;
    var shouldResume = !gba.paused || (menuPauseActive && resumeAfterMenu);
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

  function startRecording() {
    var canvas = document.getElementById("main-canvas");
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
    var types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4"];
    for (var i = 0; i < types.length; i += 1) {
      if (MediaRecorder.isTypeSupported(types[i])) {
        options.mimeType = types[i];
        break;
      }
    }

    if (!options.mimeType) { composition.stop(); stream.getTracks().forEach(function(track){track.stop();}); return showStatus("当前设备不支持MP4录制发布"); }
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
      window.clearTimeout(recordStopTimer);
      window.clearInterval(recordCountdownTimer);
      var recordedCover = canvas.toDataURL("image/png");
      composition.stop();
      stream.getTracks().forEach(function (track) { track.stop(); });
      recordButton.textContent = "发布涨粉";
      recordButton.classList.remove("active");
      if (chunks.length) {
        publishRecording(
          new Blob(chunks, { type: (mediaRecorder.mimeType || options.mimeType || "video/mp4").split(";")[0] }),
          recordedCover
        );
      } else {
        showStatus("录像失败");
      }
      mediaRecorder = null;
    });

    var seconds = 30;
    recordButton.textContent = "录制中 " + seconds;
    recordButton.classList.add("active");
    mediaRecorder.start(500);
    recordCountdownTimer = window.setInterval(function () {
      seconds -= 1;
      recordButton.textContent = "录制中 " + Math.max(0, seconds);
    }, 1000);
    recordStopTimer = window.setTimeout(function () {
      if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
    }, 30000);
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  var publishBusy=false;
  function publishRecording(videoBlob, coverDataUrl) {
    if(publishBusy)return showStatus("正在打开发布页，请稍候");
    pendingRecording = { blob: videoBlob, cover: coverDataUrl };
    var publishButton = document.querySelector('[data-action="record"]');
    publishButton.textContent = "发布涨粉";
    var miniTool = window.xhs && window.xhs.miniTool;
    if (!miniTool || typeof miniTool.postNote !== "function") {
      return showStatus("请在小红书内发布");
    }
    publishBusy=true;
    syncFunctionPause();
    showStatus("正在准备笔记");
    blobToDataUrl(videoBlob)
      .then(function (videoDataUrl) {
        var publishOptions = {
          title: "街机｜Karate Blazers",
          content: "太怀念了，回到了小时候跟小伙伴一起打街机的感觉，这是可以多人合作的街机游戏啊，在这里游戏历险记会陪着你一起来玩！\n\n#Karate Blazers #街机 #怀旧游戏 #经典游戏 #模拟器 #ucg999",
          pageType: "video_publish",
          mediaInfo: {
            video_resources: {
              video_url: videoDataUrl
            }
          }
        };
        var tempFile = typeof miniTool.writeTempFile === "function"
          ? miniTool.writeTempFile({ data: videoDataUrl }).catch(function () { return null; })
          : Promise.resolve(null);
        return tempFile.then(function (file) {
          if (file && file.filePath) publishOptions.mediaInfo.video_resources.video_url = file.filePath;
          return Promise.resolve().then(function () {
            return miniTool.postNote(publishOptions);
          });
        });
      })
      .then(function () {
        pendingRecording = null;
        publishButton.textContent = "发布涨粉";
      })
      .catch(function (error) { showStatus("发布未完成：" + (error.errMsg || error.message || "请先确认发布页是否已打开，再点击重试")); }).then(function(){publishBusy=false;syncFunctionPause();});
  }

  async function initialize() {
    var tip = document.getElementById("loading-tip");
    try {
      gba = new ArcadeGame();
      gba.onCompanionJoin=showCompanionJoin;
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
        console.error(error);
        gba.pause();
        handleGameFault('模拟器运行中断，可以重新进入游戏。',false);
      });
      // CSS handles visual scaling, so draw directly to the native 240x160 canvas.
      gba.setCanvasDirect(document.getElementById("screen"));
      
      gba.audio.masterEnable = true;
      var timeout;
      var rom=await Promise.race([decodeRom(),new Promise(function(resolve,reject){
        timeout=window.setTimeout(function(){reject(new Error('游戏数据加载超时'));},25000);
      })]).then(function(value){window.clearTimeout(timeout);return value;},function(error){window.clearTimeout(timeout);throw error;});
      await gba.prepare();
      if (!gba.setRom(rom)) throw new Error("ROM 无法识别");
      tip.textContent="正在完成街机硬件自检…";
      await gba.bootUntilReady();
      bindControls();
      bindKeyboard();
      lockPageGestures();
      bindFunctions();
      var draw=gba.video.drawCallback;
      gba.video.drawCallback=function(){
        draw.apply(this,arguments);
        if(window.paintWholeConsole)window.paintWholeConsole(false);
        if(pendingLoad)pendingLoad.drawn=true;
      };
      var advance=gba.advanceFrame;
      gba.advanceFrame=function(){
        var result=advance.apply(this,arguments);
        lastFrameAt=Date.now();
        if(pendingLoad)pendingLoad.frames++;
        return result;
      };
      probeStartedAt=lastFrameAt=Date.now();
      tip.textContent="正在启动游戏…";
      if(menuPauseActive){resumeAfterMenu=true;gba.pause();}else gba.runStable();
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
    if (document.hidden) releaseAllKeys();
    if (document.hidden && gba && !gba.paused) {
      gba.pause();
      pausedForVisibility = true;
    } else if (!document.hidden && gba && pausedForVisibility && recovery.hidden && !menuPauseActive) {
      pausedForVisibility = false;
      probeStartedAt=lastFrameAt=Date.now();
      if(pendingLoad)pendingLoad.startedAt=lastFrameAt;
      gba.runStable();
      restoreGameAudio();
    }
  });
  window.addEventListener('pageshow',function(event){
    if(event.persisted)restoreGameAudio();
  });
  document.addEventListener('pointerdown',function(){
    var context=gba&&gba.audio&&gba.audio.context;
    if(context&&context.state!=='running'&&context.state!=='closed')restoreGameAudio();
  },true);
  window.addEventListener('load', function () {
    document.body.classList.remove('raiden-welcoming','karatblz-welcoming','fireshrk-welcoming');
    initialize();
  }, { once: true });
})();







