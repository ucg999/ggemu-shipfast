(function (root) {
  'use strict';
  // Dark Phantom BPEE only. Acquisition bits are permanent unlocks, not every menu action.
  var sizes = [0xf2c,0xf80,0xf80,0xf80,0xf08,0xf80,0xf80,0xf80,0xf80,0xf80,0xf80,0xf80,0xf80,0x7d0];
  function attach(game, clearCheats, notify) {
    var owner = '', confirmed = 0, nativeChecked = false, repairs = 0, blocked = 0;
    function context() {
      if (!game.mmu.cart || game.mmu.cart.code !== 'BPEE') return null;
      var one = game.mmu.load32(0x03005d8c) >>> 0;
      var two = game.mmu.load32(0x03005d90) >>> 0;
      if (one < 0x02000000 || one + 0x3d88 > 0x02040000 || two < 0x02000000 || two + 0xf2c > 0x02040000) return null;
      var id = [], meaningful = false;
      for (var i = 0; i < 14; i++) {
        var value = game.mmu.loadU8(two + i);
        // SaveBlock2 byte 9 contains mutable warp/save flags, not trainer identity.
        id.push(i === 9 ? 0 : value);
        if (value !== 0 && value !== 255) meaningful = true;
      }
      if (!meaningful) return null;
      return {address:one + 0x137c, identity:id.join(','), bytes:id};
    }
    function nativeBits(current) {
      var memory = game.mmu.save && game.mmu.save.buffer;
      if (!memory || memory.byteLength !== 0x20000) return 0;
      var bytes = new Uint8Array(memory), view = new DataView(memory), groups = {};
      for (var p = 0; p < bytes.length; p += 0x1000) {
        if (view.getUint32(p + 0xff8, true) !== 0x08012025) continue;
        var id = view.getUint16(p + 0xff4, true);
        if (id > 13) continue;
        var sum = 0;
        for (var k = 0; k < sizes[id]; k += 4) sum = (sum + view.getUint32(p + k, true)) >>> 0;
        if (((sum >>> 16) + (sum & 65535) & 65535) !== view.getUint16(p + 0xff6, true)) continue;
        var index = view.getUint32(p + 0xffc, true);
        if (!groups[index]) groups[index] = {};
        // Duplicate section IDs make this generation ambiguous; do not use it.
        groups[index][id] = groups[index][id] === undefined ? p : -1;
      }
      var latest = null;
      Object.keys(groups).forEach(function (key) {
        var index = Number(key), parts = groups[key];
        if (Object.keys(parts).length !== 14 || Object.keys(parts).some(function (id) { return parts[id] < 0; })) return;
        for (var i = 0; i < current.bytes.length; i++) if (i !== 9 && bytes[parts[0] + i] !== current.bytes[i]) return;
        if (latest === null || ((index - latest) | 0) > 0) latest = index;
      });
      return latest === null ? 0 : bytes[groups[latest][2] + 0x137c - 0xf80] & 7;
    }
    function check() {
      var current = context();
      if (!current) return null;
      if (current.identity !== owner) { owner = current.identity; confirmed = 0; nativeChecked = false; }
      if (!nativeChecked) { confirmed |= nativeBits(current); nativeChecked = true; }
      var value = game.mmu.loadU8(current.address);
      confirmed |= value & 7;
      if ((value & confirmed) !== confirmed) {
        game.mmu.store8(current.address, value | confirmed);
        repairs++;
        if (notify) notify('已恢复取得过的菜单项目，请重新打开游戏菜单');
      }
      return current;
    }
    function overlaps(address, width, start, length) { return address < start + length && address + width > start; }
    function unsafe(code, value) {
      if (overlaps(code.address, code.width, 0x03005d8c, 8)) return true;
      var current = check();
      if (!current || !overlaps(code.address, code.width, current.address, 1)) return false;
      var byte = (value >>> ((current.address - code.address) * 8)) & 255;
      return (byte & confirmed) !== confirmed;
    }
    var api = {
      validate:function (codes) {
        codes.forEach(function (code) {
          // An AND or WRITE cannot clear known menu unlocks. Other operators are resolved at write time.
          if ((!code.op || code.op === 'write' || code.op === 'and') && unsafe(code, code.value)) {
            throw new Error('此代码会改写菜单解锁或存档指针，已阻止启用');
          }
        });
      },
      allow:function (code, value) {
        if (!unsafe(code, value)) return true;
        blocked++;
        stop('危险代码已停止：菜单或存档指针受保护');
        return false;
      },
      inspect:function () { return {confirmedBits:confirmed, repairs:repairs, blockedWrites:blocked}; },
      check:check,
      stop:stop
    };
    function stop(reason) {
      clearCheats(reason);
      check();
    }
    game.darkMenuSafety = api;
    var advance = game.advanceFrame;
    game.advanceFrame = function () {
      check();
      var result = advance.apply(this, arguments);
      check();
      return result;
    };
    var defrost = game.defrost;
    game.defrost = function () {
      stop('读档后所有金手指已关闭');
      // A different snapshot must not inherit unlock evidence from the current unsaved game.
      owner = ''; confirmed = 0; nativeChecked = false;
      var result = defrost.apply(this, arguments);
      check();
      return result;
    };
    var freeze = game.freeze;
    game.freeze = function () { check(); return freeze.apply(this, arguments); };
    var setRom = game.setRom;
    game.setRom = function () {
      stop('重新进入后所有金手指已关闭');
      owner = ''; confirmed = 0; nativeChecked = false;
      return setRom.apply(this, arguments);
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stop('离开游戏后所有金手指已关闭');
      });
      root.addEventListener('pagehide', function () { stop('退出游戏后所有金手指已关闭'); });
      root.addEventListener('beforeunload', function () { stop('退出游戏后所有金手指已关闭'); });
    }
    check();
    return api;
  }
  root.GBA_DARK_SAFETY = { attach:attach };
})(typeof window === 'undefined' ? globalThis : window);
