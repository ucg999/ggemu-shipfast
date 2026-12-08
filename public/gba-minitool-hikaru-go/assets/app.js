(function () {
  "use strict";

  // Emulator core: gbajs2, GPL-2.0.

  var gba = null;
  var soundEnabled = true;
  var stateSlots = [null, null];
  var loadingStoredSlots = false;
  var speedMultiplier = 1;
  var statusTimer = 0;
  var keyPressCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var mediaRecorder = null;
  var pendingRecording = null;
  var recordStopTimer = 0;
  var recordCountdownTimer = 0;
  var pausedForVisibility = false;
  var minimumTapDuration = 55;
  var lastHapticTime = 0;
  var hapticEnabled = true;
  try { hapticEnabled = localStorage.getItem('hikaru-go-haptic') !== 'off'; } catch (error) {}
  var controlResetters = [];
  var lowFpsSamples = 0;

  function showStatus(message) {
    var status = document.getElementById("status");
    status.textContent = message;
    status.style.display = "block";
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(function () {
      status.style.display = "none";
    }, 1200);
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
    if (context && context.state === "suspended" && typeof context.resume === "function") {
      try {
        var result = context.resume();
        if (result && typeof result.catch === "function") result.catch(function () {});
      } catch (error) {}
    }
  }

  function decodeRom(attempt) {
    return new Promise(function(resolve,reject){
      var image=new Image();
      var timeout=setTimeout(function(){image.onload=image.onerror=null;reject(new Error("游戏资源加载超时"));},15000);
      image.onload=function(){clearTimeout(timeout);try{var canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;var ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);var data=ctx.getImageData(0,0,image.width,image.height).data,rom=new Uint8Array(8596768);for(var i=0,j=0;j<rom.length;i+=4){rom[j++]=data[i];if(j<rom.length)rom[j++]=data[i+1];if(j<rom.length)rom[j++]=data[i+2];}resolve(rom.buffer);}catch(error){reject(error);}};
      image.onerror=function(){clearTimeout(timeout);reject(new Error('游戏数据读取失败'));};image.src='./assets/game-data.png'+(attempt?'?retry=1':'');
    });
  }

  function pressKeys(keys) {
    if (!gba) return;
    for (var i = 0; i < keys.length; i += 1) {
      keyPressCounts[keys[i]] += 1;
      gba.keypad.currentDown &= ~(1 << keys[i]);
    }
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
      shortHaptic();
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
          return document.querySelector('.action[data-key="' + key + '"]');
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
        event.preventDefault();
      }, { passive: false });
    });
    ["contextmenu", "selectstart", "dragstart"].forEach(function (name) {
      document.addEventListener(name, function (event) {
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
    try { shellColorIndex = Number(localStorage.getItem('hikaru-go-shell-color')) || 0; } catch (error) {}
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
      try { localStorage.setItem('hikaru-go-shell-color', String(shellColorIndex)); } catch (error) {}
    });
    var hapticButton = document.querySelector('[data-action="haptic"]');
    function renderHaptic() {
      hapticButton.textContent = hapticEnabled ? '振动开' : '振动关';
      hapticButton.setAttribute('aria-pressed', String(hapticEnabled));
    }
    renderHaptic();
    hapticButton.addEventListener('click', function () {
      hapticEnabled = !hapticEnabled;
      try { localStorage.setItem('hikaru-go-haptic', hapticEnabled ? 'on' : 'off'); } catch (error) {}
      renderHaptic();
      if (hapticEnabled) shortHaptic();
    });
    document.querySelector('[data-action="sound"]').addEventListener('click',function(){
      soundEnabled=!soundEnabled;
      this.textContent=soundEnabled?'声音开':'声音关';
      this.setAttribute('aria-pressed',String(soundEnabled));
      unlockAudio();
      if(soundEnabled && gba.audio.context && gba.audio.jsAudio && !gba.paused){
        try{gba.audio.jsAudio.disconnect(gba.audio.context.destination);}catch(error){}
        try{gba.audio.jsAudio.connect(gba.audio.context.destination);}catch(error){showStatus('声音开启失败，请再试一次');}
      }
    });
    [0,1].forEach(function(index){
      var row=document.querySelector('[data-slot="'+index+'"]');
      var actions=document.createElement('div');actions.className='save-card-actions';
      var exportButton=document.createElement('button');exportButton.textContent='导出存档卡';
      var importButton=document.createElement('button');importButton.textContent='导入存档卡';
      var picker=document.createElement('input');picker.type='file';picker.accept='image/png';picker.hidden=true;
      exportButton.addEventListener('click',function(){exportButton.disabled=true;window.gbaSaveCard.exportCard(stateSlots[index],index).then(function(){showStatus('存档卡已保存到相册');}).catch(function(error){showStatus(error.message||error.errMsg||'导出失败');}).then(function(){exportButton.disabled=false;});});
      importButton.addEventListener('click',function(){picker.click();});
      picker.addEventListener('change',function(){var file=picker.files[0];if(!file)return;if(!canWriteSlot(index)){picker.value="";return;}if(saveBusy){showStatus('正在保存，请稍候');picker.value='';return;}saveBusy=true;importButton.disabled=true;window.gbaSaveCard.importCard(file).then(function(slot){return window.gbaSaveStore.save(index,slot).then(function(){stateSlots[index]=slot;updateSaveDialog();showStatus('导入成功，点击读档继续');});}).catch(function(error){alert('存档卡导入失败：'+(error.message||error.errMsg||'未知错误')+'。请选择导出到相册的PNG原图，勿使用截图或聊天压缩图。');}).then(function(){saveBusy=false;importButton.disabled=false;picker.value='';});});
      actions.appendChild(exportButton);actions.appendChild(importButton);actions.appendChild(picker);row.appendChild(actions);
    });

    document.querySelector('[data-action="orientation"]').addEventListener("click", function () {
      var enabled = document.body.classList.toggle("manual-landscape");
      this.textContent = enabled ? "竖屏" : "横屏";
      releaseAllKeys();
    });
    document.querySelector('[data-action="save"]').addEventListener("click", function () {
      openSaveDialog();
    });
    document.querySelector('[data-action="speed"]').addEventListener("click", function () {
      speedMultiplier = speedMultiplier === 1 ? 2 : speedMultiplier === 2 ? 5 : 1;
      gba.speedMultiplier = speedMultiplier;
      this.textContent = speedMultiplier === 1 ? "加速x2" : "当前x" + speedMultiplier;
      this.classList.toggle("active", speedMultiplier !== 1);
      showStatus(speedMultiplier === 1 ? "已恢复正常速度" : "已开启" + speedMultiplier + "倍速");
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
    document.querySelector('[data-action="screenshot"]').addEventListener("click", function () {
      var canvas = document.getElementById("screen");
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

  var readingSlots = false;
  var verifiedSlots = [false, false];
  function canWriteSlot(index) {
    if (!readingSlots && verifiedSlots[index]) return true;
    showStatus(readingSlots ? "正在读取旧档，请稍候" : "旧档状态未确认，请关闭存档窗口后重试");
    return false;
  }
  function openSaveDialog() {
    if(!loadingStoredSlots && !readingSlots){
      readingSlots=true;
      var readFailed = false;
      Promise.all([0, 1].map(function (index) {
        return window.gbaSaveStore.load(index).then(function (slot) {
          verifiedSlots[index] = true;
          if (slot && !stateSlots[index]) stateSlots[index] = slot;
        }, function () { readFailed = true; });
      })).then(function () {
        readingSlots = false;
        loadingStoredSlots = !readFailed;
        updateSaveDialog();
        if (readFailed) showStatus('有存档读取失败，请关闭后重试');
      });
    }
    updateSaveDialog();
    document.getElementById("save-dialog").hidden = false;
  }

  function closeSaveDialog() {
    document.getElementById("save-dialog").hidden = true;
  }

  function updateSaveDialog() {
    stateSlots.forEach(function (slot, index) {
      var row = document.querySelector('[data-slot="' + index + '"]');
      row.querySelector("span").textContent = slot ? slot.savedAt : readingSlots ? "正在读取" : verifiedSlots[index] ? "空存档" : "读取失败，请重试";
      row.querySelector("[data-load-slot]").hidden = !slot;
      row.classList.toggle("has-save", !!slot);
    });
  }

  var saveBusy = false;
  async function saveToSlot(index) {
    if (!canWriteSlot(index)) return;
    if (saveBusy) return showStatus('正在保存，请稍候');
    saveBusy = true;
    var shouldResume = !gba.paused;
    try {
      releaseAllKeys();
      gba.pause();
      var snapshot = {
      state: gba.freeze(),
      savedAt: "已保存 " + new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    };
      if (shouldResume) gba.runStable();
      await window.gbaSaveStore.save(index,snapshot);
      stateSlots[index] = snapshot;
      updateSaveDialog();
      showStatus("已保存到存档 " + (index + 1));
    } catch(error) { showStatus("保存失败，原存档已保留：" + (error.message || error.errMsg || "存储不可用")); }
    finally { saveBusy = false; if(shouldResume && gba.paused && !document.hidden) gba.runStable(); }
  }

  function loadFromSlot(index) {
    if(mediaRecorder && mediaRecorder.state !== 'inactive') return showStatus('请先结束录制，再读档');
    if (saveBusy) return showStatus('正在保存，请稍候');
    var slot = stateSlots[index];
    if (!slot) return;
    var shouldResume = !gba.paused;
    releaseAllKeys();
    gba.pause();
    var rollback;
    try {
      if(!slot.state||!slot.state.cpu||!slot.state.mmu||!slot.state.video) throw new Error('存档数据不完整');
      rollback = gba.freeze();
      gba.defrost(slot.state);
    } catch(error) {
      try { if(rollback) gba.defrost(rollback); } catch(recoveryError) { return showStatus('读档失败，请重新进入游戏，存档仍保留'); }
      if(shouldResume) gba.runStable();
      return showStatus('读档失败：'+(error.message||'存档不兼容'));
    }
    if (shouldResume) gba.runStable();
    unlockAudio();
    if(shouldResume && soundEnabled && gba.audio.context && gba.audio.jsAudio){
      try{gba.audio.jsAudio.disconnect(gba.audio.context.destination);}catch(error){}
      try{gba.audio.jsAudio.connect(gba.audio.context.destination);}catch(error){}
    }
    closeSaveDialog();
    showStatus("已读取存档 " + (index + 1));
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
      composition.stop();
      stream.getTracks().forEach(function (track) { track.stop(); });
      recordButton.textContent = "录制59S";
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

    var seconds = 59;
    recordButton.textContent = "录制中 " + seconds;
    recordButton.classList.add("active");
    mediaRecorder.start(500);
    recordCountdownTimer = window.setInterval(function () {
      seconds -= 1;
      recordButton.textContent = "录制中 " + Math.max(0, seconds);
    }, 1000);
    recordStopTimer = window.setTimeout(function () {
      if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
    }, 59000);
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
    publishButton.textContent = "发布录像";
    var miniTool = window.xhs && window.xhs.miniTool;
    if (!miniTool || typeof miniTool.postNote !== "function") {
      return showStatus("请在小红书内发布");
    }
    publishBusy=true;
    showStatus("正在准备笔记");
    blobToDataUrl(videoBlob)
      .then(function (videoDataUrl) {
        var publishOptions = {
          title: "我在小红书玩上了棋魂",
          content: "真厉害，重新回忆一下经典的GBA游戏，这是我刚试玩的精彩片段！\n\n#棋魂 #GBA #怀旧游戏 #经典游戏 #模拟器 #ucg999",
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
        publishButton.textContent = "录制59S";
      })
      .catch(function (error) { showStatus("发布未完成：" + (error.errMsg || error.message || "请先确认发布页是否已打开，再点击重试")); }).then(function(){publishBusy=false;});
  }

  async function initialize() {
    var tip = document.getElementById("loading-tip");
    var startupTimer;
    function showRestart(message) {
      tip.textContent = message;
      tip.style.display = "flex";
      tip.style.flexDirection = "column";
      var restart = document.createElement('button');
      restart.type = 'button';
      restart.textContent = '重新启动游戏';
      restart.addEventListener('click', function () {
        if (saveBusy) return showStatus('正在保存，请稍候');
        if (window.confirm('重新启动将丢失未保存的进度。继续吗？')) location.reload();
      });
      tip.appendChild(restart);
    }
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
        clearInterval(startupTimer);
        showRestart("模拟器运行失败：" + String(error));
        pausedForVisibility = false;
        gba.pause();
      });
      // CSS handles visual scaling, so draw directly to the native 240x160 canvas.
      gba.setCanvasDirect(document.getElementById("screen"));
      gba.setBios(biosBin);
      gba.audio.masterEnable = true;
      var rom = await decodeRom(0).catch(function(){tip.textContent="正在重试读取游戏资源…";return decodeRom(1);});
      if (!gba.setRom(rom)) throw new Error("ROM 无法识别");
      bindControls();
      bindKeyboard();
      lockPageGestures();
      bindFunctions();
      tip.textContent = '核心已启动，等待游戏画面…';
      var visibleSeconds = 0;
      startupTimer = setInterval(function () {
        if (!document.hidden && ++visibleSeconds >= 12) {
          clearInterval(startupTimer);
          showRestart('游戏画面暂未出现，可继续等待或重新启动');
        }
      }, 1000);
      gba.video.drawCallback = function (frame) {
        var pixels = frame.data;
        for (var i = 0; i < pixels.length; i += 4) {
          if (!(pixels[i] || pixels[i + 1] || pixels[i + 2])) continue;
          clearInterval(startupTimer);
          tip.style.display = 'none';
          gba.video.drawCallback = function () {};
          break;
        }
      };
      if (document.hidden) pausedForVisibility = true;
      else gba.runStable();
    } catch (error) {
      clearInterval(startupTimer);
      showRestart("加载失败：" + String(error && error.message ? error.message : error));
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
  window.addEventListener("load", function () {
    var welcome = document.createElement('div');
    welcome.className = 'welcome-screen';
    var heading = document.createElement('h1');
    heading.textContent = '欢迎来到经典游戏时光';
    var subtitle = document.createElement('p');
    subtitle.textContent = '棋魂 · 开启围棋之旅';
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
