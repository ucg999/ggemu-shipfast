(function () {
  'use strict';
  var dialog = document.getElementById('arcade-saves');
  var status = document.getElementById('status');
  var slots = [null, null], verified = [false, false], busy = false;
  var record = document.getElementById('arcade-record');
  var recording = null;

  function message(text) { status.textContent = text; status.style.display = 'block'; }
  function manager() {
    var game = window.EJS_emulator && window.EJS_emulator.gameManager;
    if (!game || !document.querySelector('#game canvas')) throw Error('请先启动游戏');
    return game;
  }
  function render() {
    dialog.querySelectorAll('[data-slot]').forEach(function (row, index) {
      row.querySelector('span').textContent = slots[index] ? slots[index].savedAt : verified[index] ? '空存档' : '旧档状态未确认';
      row.querySelector('[data-load]').disabled = busy || !slots[index];
      row.querySelector('[data-save]').disabled = busy || !verified[index];
    });
  }
  async function operate(action) {
    if (busy) return;
    busy = true;
    render();
    try { await action(); }
    catch (error) { message(error.message || '存档操作失败'); }
    finally { busy = false; render(); }
  }
  document.getElementById('arcade-save').addEventListener('click', function () {
    dialog.hidden = false;
    operate(async function () {
      await Promise.all([0, 1].map(async function (index) {
        verified[index] = false;
        try {
          var slot = await window.gbaSaveStore.load(index);
          if (slot && !(slot.memory instanceof ArrayBuffer)) throw Error('存档格式不符');
          slots[index] = slot;
          verified[index] = true;
        } catch (error) { message('存档 ' + (index + 1) + ' 读取失败，该槽禁止覆盖'); }
      }));
    });
  });
  dialog.querySelector('[data-close]').onclick = function () { dialog.hidden = true; };
  dialog.querySelectorAll('[data-slot]').forEach(function (row, index) {
    row.querySelector('[data-save]').onclick = function () {
      operate(async function () {
        if (!verified[index]) throw Error('旧档状态未确认');
        var bytes = manager().getState();
        if (!bytes.length) throw Error('街机核心未返回存档');
        var slot = { memory: new Uint8Array(bytes).buffer, savedAt: new Date().toLocaleString('zh-CN') };
        await window.gbaSaveStore.save(index, slot);
        slots[index] = slot;
        message('已保存至存档 ' + (index + 1));
      });
    };
    row.querySelector('[data-load]').onclick = function () {
      operate(function () {
        if (recording) throw Error('请先结束录制');
        if (!slots[index]) return;
        manager().loadState(new Uint8Array(slots[index].memory));
        dialog.hidden = true;
        message('已请求恢复存档 ' + (index + 1));
      });
    };
  });

  record.addEventListener('click', function () {
    if (recording) { if (recording.state === 'recording') recording.stop(); return; }
    var game = document.querySelector('#game canvas');
    if (!game || !window.MediaRecorder || !game.captureStream) return message('当前环境无法录像');
    var type = ['video/mp4', 'video/webm'].find(function (mime) { return MediaRecorder.isTypeSupported(mime); });
    if (!type) return message('当前环境不支持录像格式');
    var canvas = document.createElement('canvas');
    canvas.width = 540;
    canvas.height = 600;
    var ctx = canvas.getContext('2d');
    function draw() {
      ctx.fillStyle = '#f5f4f0';
      ctx.fillRect(0, 0, 540, 600);
      ctx.fillStyle = '#252830';
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('三合一街机 · 3 Wonders', 270, 66, 490);
      ctx.fillStyle = '#65cbb3';
      ctx.fillRect(0, 102, 540, 4);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(game, 0, 106, 540, 394);
      ctx.fillStyle = '#9d8ee5';
      ctx.fillRect(0, 500, 540, 4);
      ctx.fillStyle = '#252830';
      ctx.font = 'bold 27px sans-serif';
      ctx.fillText('小红书小工具推荐', 270, 557);
    }
    draw();
    var stream = canvas.captureStream(24), chunks = [], drawTimer, stopTimer;
    function cleanup() {
      clearInterval(drawTimer);
      clearTimeout(stopTimer);
      stream.getTracks().forEach(function (track) { track.stop(); });
      recording = null;
      record.textContent = '录制59S';
    }
    try {
      recording = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1000000 });
      recording.ondataavailable = function (event) { if (event.data.size) chunks.push(event.data); };
      recording.onerror = function () { cleanup(); message('录像失败'); };
      recording.onstop = function () {
        cleanup();
        if (!chunks.length) return message('未生成录像');
        var url = URL.createObjectURL(new Blob(chunks, { type: type }));
        var link = document.createElement('a');
        link.href = url;
        link.download = '3-Wonders.' + (type === 'video/mp4' ? 'mp4' : 'webm');
        link.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
      };
      recording.start(1000);
      drawTimer = setInterval(draw, 1000 / 24);
      stopTimer = setTimeout(function () { if (recording && recording.state === 'recording') recording.stop(); }, 59000);
      record.textContent = '停止录制';
      message('正在录制游戏画面');
    } catch (error) { cleanup(); message('录像启动失败'); }
  });
})();
