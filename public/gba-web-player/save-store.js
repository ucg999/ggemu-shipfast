(function () {
  'use strict';
  var game = document.title;
  var leaveDatabase;
  var openingLeaveDatabase;
  function openDatabase() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('当前浏览器不支持存档存储，请使用普通浏览器打开'));
      var blocked = false;
      var request = indexedDB.open('ucg999-gba-saves', 1);
      request.onupgradeneeded = function () { request.result.createObjectStore('slots'); };
      request.onerror = function () { reject(request.error || new Error('无法打开存档存储')); };
      request.onblocked = function () { blocked = true; reject(new Error('请关闭其他游戏页面后重试存档')); };
      request.onsuccess = function () { if (blocked) request.result.close(); else resolve(request.result); };
    });
  }
  function prepareLeaveBackup() {
    if (leaveDatabase) return Promise.resolve(leaveDatabase);
    if (!openingLeaveDatabase) {
      openingLeaveDatabase = openDatabase().then(function (db) {
        leaveDatabase = db;
        function reset() { if (leaveDatabase === db) leaveDatabase = null; }
        db.onclose = reset;
        db.onversionchange = function () { reset(); db.close(); };
        return db;
      }).finally(function () { openingLeaveDatabase = null; });
    }
    return openingLeaveDatabase;
  }

  function saveLeaveBackup(snapshot) {
    function write(db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('slots', 'readwrite');
        tx.oncomplete = resolve;
        tx.onabort = function () { reject(tx.error || new Error('离开备份保存失败')); };
        tx.objectStore('slots').put(snapshot, game + ':3');
        if (typeof tx.commit === 'function') tx.commit();
      });
    }
    return leaveDatabase ? write(leaveDatabase) : prepareLeaveBackup().then(write);
  }
  function transact(slot, value, write) {
    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx, result;
        try {
          tx = db.transaction('slots', write ? 'readwrite' : 'readonly');
          var store = tx.objectStore('slots');
          var request = write && slot !== 0 ? store.put(value, game + ':' + slot) : store.get(game + ':' + slot);
          var failure;
          request.onsuccess = function () {
            if (!write || slot !== 0) {
              result = request.result;
              return;
            }
            try {
              var previous = request.result || readLegacy(0);
              if (previous) store.put(previous, game + ':2');
              store.put(value, game + ':0');
              result = previous;
            } catch (error) {
              failure = error;
              tx.abort();
            }
          };
        } catch (error) { db.close(); reject(error); return; }
        tx.oncomplete = function () { db.close(); resolve(result); };
        tx.onabort = tx.onerror = function () { db.close(); reject(failure || tx.error || request.error || new Error('存档写入失败')); };
      });
    });
  }
  function legacyPrefix(slot) { return 'gba:' + game + ':' + slot + ':'; }
  function readLegacy(slot) {
    var prefix = legacyPrefix(slot);
    var text;
    try { text = localStorage.getItem(prefix + 'manifest'); } catch (error) { return null; }
    var manifest = JSON.parse(text || 'null');
    if (!manifest) return null;
    if (!Number.isInteger(manifest.count) || manifest.count < 1 || manifest.count > 1000 || typeof manifest.generation !== 'string') throw new Error('旧存档目录损坏');
    var parts = [];
    for (var i = 0; i < manifest.count; i++) {
      var part = JSON.parse(localStorage.getItem(prefix + manifest.generation + ':' + i) || 'null');
      if (typeof part !== 'string') throw new Error('旧存档不完整');
      parts.push(part);
    }
    return JSON.parse(parts.join(''), function (key, value) {
      if (value && value.__gbaBuffer) {
        var text = atob(value.__gbaBuffer), bytes = new Uint8Array(text.length);
        for (var j = 0; j < text.length; j++) bytes[j] = text.charCodeAt(j);
        return bytes.buffer;
      }
      return value && value.__gbaNumber ? Number(value.__gbaNumber) : value;
    });
  }
  function cleanLegacy(slot) {
    // Remove old generations only after the replacement transaction commits.
    try {
      var prefix = legacyPrefix(slot), keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (key && key.startsWith(prefix)) keys.push(key);
      }
      keys.forEach(function (key) { localStorage.removeItem(key); });
    } catch (error) {}
  }
  window.gbaSaveStore = {
    prepareLeaveBackup: prepareLeaveBackup,
    saveLeaveBackup: saveLeaveBackup,
    loadSetting: async function (key) {
      return JSON.parse(localStorage.getItem('ucg999-gba-setting:' + game + ':' + key) || 'null');
    },
    saveSetting: async function (key, value) {
      localStorage.setItem('ucg999-gba-setting:' + game + ':' + key, JSON.stringify(value));
    },
    save: function (slot, value) {
      return transact(slot, value, true).then(function (previous) { cleanLegacy(slot); return slot === 0 ? previous : null; });
    },
    load: function (slot) {
      return transact(slot, undefined, false).then(function (value) {
        if (value) return value;
        return readLegacy(slot);
      }, function (error) {
        var legacy = readLegacy(slot);
        if (legacy) return legacy;
        throw error;
      });
    }
  };
})();
