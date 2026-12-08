(function () {
  'use strict';
  var database, opening;
  function prepare() {
    if (database) return Promise.resolve(database);
    if (opening) return opening;
    opening = new Promise(function (resolve, reject) {
      var request = indexedDB.open('ucg999-md-leave-backups', 1);
      request.onupgradeneeded = function () { request.result.createObjectStore('slots'); };
      request.onsuccess = function () { database = request.result; resolve(database); };
      request.onerror = function () { reject(request.error); };
    }).finally(function () { opening = null; });
    return opening;
  }
  function transaction(db, value, write) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction('slots', write ? 'readwrite' : 'readonly');
      var store = tx.objectStore('slots'), request = write ? store.put(value, 'md-story-of-thor-v1') : store.get('md-story-of-thor-v1'), result;
      request.onsuccess = function () { result = request.result; };
      tx.oncomplete = function () { resolve(result || null); };
      tx.onabort = function () { reject(tx.error || Error('离开备份失败')); };
      if (write && tx.commit) tx.commit();
    });
  }
  var originalLoad = window.gbaSaveStore.load;
  window.gbaSaveStore.load = function (slot) { return slot === 3 ? prepare().then(function (db) { return transaction(db, null, false); }) : originalLoad.apply(this, arguments); };
  window.gbaSaveStore.saveLeaveBackup = function (snapshot) {
    return database ? transaction(database, snapshot, true) : prepare().then(function (db) { return transaction(db, snapshot, true); });
  };
  void prepare().catch(function () {});
}());
