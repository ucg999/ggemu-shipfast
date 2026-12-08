(function () {
  'use strict';
  var access = window.UcgMemberAccess;
  if (!access) throw Error('账号存档验证模块未加载');
  function wrap(object, method, backup) {
    var original = object && object[method];
    if (typeof original !== 'function' || original.memberGuarded) return;
    var guarded = function () {
      var self = this, args = arguments;
      // Page-close backups must start their existing IndexedDB transaction
      // synchronously. Only a session already verified in this page may write.
      if (backup) {
        if (access.member) return original.apply(self, args);
        var denied = Error('请先登录账号后保存存档'); denied.code = 'MEMBER_REQUIRED';
        return Promise.reject(denied);
      }
      return access.requireSave(true).then(function () { return original.apply(self, args); });
    };
    guarded.memberGuarded = true;
    object[method] = guarded;
  }
  wrap(window.gbaSaveStore, 'save');
  wrap(window.gbaSaveStore, 'saveLeaveBackup', true);
  wrap(window.gbaSaveCard, 'exportCard');
  wrap(window.gbaSaveCard, 'exportFile');
  // Reads, existing saves and interface preferences remain available.
  void access.check(false).catch(function () {});
}());
