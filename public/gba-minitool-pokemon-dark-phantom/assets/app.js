(function () {
  "use strict";

  // Emulator core: gbajs2, GPL-2.0.

  var gba = null;
  var soundEnabled = true;
  var stateSlots = [null, null, null];
  var pendingSnapshots = [null, null];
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
  try { hapticEnabled = localStorage.getItem('dark-phantom-haptic') !== 'off'; } catch (error) {}
  var rapidLevel = 0;
  var rapidTimer = 0;
  var utilityMenu = document.getElementById('utility-menu');
  var controlResetters = [];
  var lowFpsSamples = 0;
  var recovery = document.getElementById('game-recovery');
  var firstPicture = false;
  var lastFrameAt = 0;
  var probeStartedAt = 0;
  var pendingLoad = null;
  var restoreInProgress = false;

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

  function refreshRapidFire() {
    window.clearInterval(rapidTimer);
    rapidTimer = 0;
    if(!gba)return;
    for(var key=0;key<2;key++){
      if(keyPressCounts[key])gba.keypad.currentDown &= ~(1<<key);
    }
    if(!rapidLevel||!(keyPressCounts[0]||keyPressCounts[1]))return;
    rapidTimer=window.setInterval(function(){
      for(var key=0;key<2;key++){
        if(keyPressCounts[key])gba.keypad.currentDown ^= 1<<key;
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
    if (context && context.state === "suspended" && typeof context.resume === "function") {
      try {
        var result = context.resume();
        if (result && typeof result.catch === "function") result.catch(function () {});
      } catch (error) {}
    }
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

  function decodeRom() {
    return new Promise(function(resolve,reject){
      var image=new Image();
      image.onload=function(){try{var canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;var ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);var data=ctx.getImageData(0,0,image.width,image.height).data,rom=new Uint8Array(33554432);for(var i=0,j=0;j<rom.length;i+=4){rom[j++]=data[i];if(j<rom.length)rom[j++]=data[i+1];if(j<rom.length)rom[j++]=data[i+2];}resolve(rom.buffer);}catch(error){reject(error);}};
      image.onerror=function(){reject(new Error('游戏数据读取失败'));};image.src='./assets/game-data.png';
    });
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
      if(!recovery.hidden||!utilityMenu.hidden||!document.getElementById('combo-dialog').hidden||!document.getElementById('cheats-dialog').hidden)return;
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
        if(name==="touchmove" && event.target.closest && event.target.closest(".utility-panel"))return;
        event.preventDefault();
      }, { passive: false });
    });
    ["contextmenu", "selectstart", "dragstart"].forEach(function (name) {
      document.addEventListener(name, function (event) {
        if(event.target.id==="cheat-codes")return;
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
      if(soundEnabled && gba.audio.context && gba.audio.jsAudio && !gba.paused){
        try{gba.audio.jsAudio.disconnect(gba.audio.context.destination);}catch(error){}
        try{gba.audio.jsAudio.connect(gba.audio.context.destination);}catch(error){showStatus('声音开启失败，请再试一次');}
      }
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
          await window.gbaSaveCard.exportCard(pendingSnapshots[index] || stateSlots[index],index);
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
    var menuButton=document.querySelector('[data-action="menu"]');
    var closeButton=utilityMenu.querySelector('[data-action="close-menu"]');
    function closeMenu(){
      utilityMenu.hidden=true;
      menuButton.focus();
    }
    menuButton.addEventListener('click',function(){
      releaseAllKeys();
      utilityMenu.hidden=false;
      closeButton.focus();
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
    var comboDialog=document.getElementById('combo-dialog');
    function setComboDialog(id,open){
      var dialog=document.getElementById(id);
      dialog.hidden=!open;
      if(open)dialog.querySelector('button,select').focus();
    }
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

    var cheats=window.GBA_CHEATS.attach(gba);
    var cheatsDialog=document.getElementById('cheats-dialog');
    var cheatInput=document.getElementById('cheat-codes');
    var cheatStatus=document.getElementById('cheat-status');
    var cheatToggle=cheatsDialog.querySelector('[data-action="toggle-cheats"]');
    function renderCheatToggle(enabled){
      cheatToggle.textContent=enabled?'停用代码':'重新启用';
      cheatToggle.setAttribute('aria-pressed',String(enabled));
    }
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
    on('apply-cheats',function(){
      try{
        var count=cheats.apply(cheatInput.value,document.getElementById('cheat-format').value);
        cheatToggle.disabled=false;
        renderCheatToggle(true);
        cheatStatus.textContent='已启用，写入 '+count+' 个地址';
      }catch(error){
        cheatStatus.textContent=error.message+'。当前启用状态不变。';
      }
    });
    on('toggle-cheats',function(){
      var enabled=cheats.toggle();
      renderCheatToggle(enabled);
      cheatStatus.textContent=enabled?'代码已启用':'已停止写入，已修改的数值可能保留';
    });
    on('clear-cheats',function(){
      cheats.clear();
      cheatInput.value='';
      cheatToggle.disabled=true;
      renderCheatToggle(false);
      cheatStatus.textContent='代码已清空，已修改的数值可能保留';
    });
    utilityMenu.querySelector('[data-action="rapid"]').addEventListener('click',function(){
      rapidLevel=(rapidLevel+1)%4;
      this.textContent='按键连发（'+['关','低','中','高'][rapidLevel]+'）';
      refreshRapidFire();
    });
    var filterButtons=utilityMenu.querySelectorAll('[data-picture-filter]');
    var pixelMask=document.querySelector('.gb-video-mask');
    var crtMask=document.getElementById('crt-video-mask');
    var drawCrtMask;
    function prepareCrtMask(){
      if(crtMask.hidden)return;
      var screen=document.getElementById('screen');
      var width=screen.clientWidth,height=screen.clientHeight;
      if(!width||!height||(crtMask.width===width&&crtMask.height===height))return;
      crtMask.width=width;
      crtMask.height=height;
      if(!drawCrtMask)drawCrtMask=window.createGgemuCrt(crtMask.getContext('2d'));
      drawCrtMask(0,0,width,height);
    }
    Array.prototype.forEach.call(filterButtons,function(button){
      button.addEventListener('click',function(){
        var filter=button.getAttribute('data-picture-filter');
        pixelMask.hidden=filter!=='gb';
        crtMask.hidden=filter!=='crt';
        Array.prototype.forEach.call(filterButtons,function(option){
          option.setAttribute('aria-pressed',String(option===button));
        });
        prepareCrtMask();
      });
    });
    if(typeof window.ResizeObserver==='function'){
      new window.ResizeObserver(prepareCrtMask).observe(document.getElementById('screen'));
    }else{
      window.addEventListener('resize',prepareCrtMask);
    }
    document.querySelector('[data-action="orientation"]').addEventListener('click',function(){
      window.requestAnimationFrame(prepareCrtMask);
    });
    document.querySelector('[data-action="screenshot"]').addEventListener("click", function () {
      closeMenu();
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
    if(mediaRecorder && mediaRecorder.state !== 'inactive') return showStatus('请先结束录制，再读档');
    if (saveBusy||pendingLoad||restoreInProgress) return showStatus('存读档处理中，请稍候');
    var slot = stateSlots[index];
    if (!slot) return;
    var label=index===2?'自动备份':'存档 '+(index+1);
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
          title: "我在小红书玩上了口袋妖怪：漆黑的魅影",
          content: "真厉害，重新回忆一下经典的GBA游戏，这是我刚试玩的精彩片段！\n\n#口袋妖怪：漆黑的魅影 #GBA #怀旧游戏 #经典游戏 #模拟器 #ucg999",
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
        console.error(error);
        gba.pause();
        handleGameFault('模拟器运行中断，可以重新进入游戏。',false);
      });
      // CSS handles visual scaling, so draw directly to the native 240x160 canvas.
      gba.setCanvasDirect(document.getElementById("screen"));
      gba.setBios(biosBin);
      gba.audio.masterEnable = true;
      var timeout;
      var rom=await Promise.race([decodeRom(),new Promise(function(resolve,reject){
        timeout=window.setTimeout(function(){reject(new Error('游戏数据加载超时'));},25000);
      })]).then(function(value){window.clearTimeout(timeout);return value;},function(error){window.clearTimeout(timeout);throw error;});
      fixUnderwaterConnections(rom);
      if (!gba.setRom(rom)) throw new Error("ROM 无法识别");
      bindControls();
      bindKeyboard();
      lockPageGestures();
      bindFunctions();
      var draw=gba.video.drawCallback;
      gba.video.drawCallback=function(){
        draw.apply(this,arguments);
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
    if (document.hidden && gba && !gba.paused) {
      gba.pause();
      pausedForVisibility = true;
    } else if (!document.hidden && gba && pausedForVisibility && recovery.hidden) {
      pausedForVisibility = false;
      probeStartedAt=lastFrameAt=Date.now();
      if(pendingLoad)pendingLoad.startedAt=lastFrameAt;
      gba.runStable();
    }
  });
  window.addEventListener("load", function () {
    var welcome = document.createElement('div');
    welcome.className = 'welcome-screen';
    var heading = document.createElement('h1');
    heading.textContent = '欢迎来到经典游戏时光';
    var subtitle = document.createElement('p');
    subtitle.textContent = '口袋妖怪：漆黑的魅影 · 开启探索之旅';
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
