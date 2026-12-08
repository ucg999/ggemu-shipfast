(function () {
  'use strict';
  window.createDreamTools = function (game) {
    var enabled = { master: false, experience: false, mega: false };
    var inputs = {}, lastBallFrame = 0;
    var mmu = game.mmu, rom = new Uint8Array(mmu.memory[8].buffer);
    if (mmu.cart.code !== 'BPRE' || rom.length !== 33554432 ||
        new DataView(rom.buffer, rom.byteOffset).getUint32(0x104b5c, true) !== 0x0300500c ||
        new DataView(rom.buffer, rom.byteOffset).getUint16(0x21c42, true) !== 0x8010) {
      throw new Error('固定功能与当前游戏数据不匹配');
    }
    function ram(address, length) {
      return address >= 0x02000000 && address + length <= 0x02040000 && !(address & 3);
    }
    function blocks() {
      var first = mmu.load32(0x03005008) >>> 0, second = mmu.load32(0x0300500c) >>> 0;
      return ram(first, 0x3d68) && ram(second, 0xf24) ? [first, second] : null;
    }
    function caughtSpecies() {
      var saves = blocks();
      if (!saves) return null;
      // Match this ROM's native national-dex routine, including all three seen copies.
      var count = 0;
      for (var species = 0; species < 386; species++) {
        var byte = species >> 3, bit = 1 << (species & 7);
        var flags = mmu.loadU8(saves[1] + 0x28 + byte) &
          mmu.loadU8(saves[1] + 0x5c + byte) &
          mmu.loadU8(saves[0] + 0x5f8 + byte) &
          mmu.loadU8(saves[0] + 0x3a18 + byte);
        if (flags & bit) count++;
      }
      return count;
    }
    function refillMasterBalls() {
      var saves = blocks();
      if (!saves || mmu.loadU8(saves[0] + 0x34) < 1 || mmu.loadU8(saves[0] + 0x34) > 6) return;
      var key = mmu.loadU16(saves[1] + 0xf20);
      for (var i = 0; i < 13; i++) {
        var slot = saves[0] + 0x430 + i * 4;
        if (mmu.loadU16(slot) !== 1) continue;
        var quantity = mmu.loadU16(slot + 2) ^ key;
        if (quantity > 0 && quantity < 99) mmu.store16(slot + 2, 99 ^ key);
        return;
      }
    }
    function giveMegaStone() {
      var saves = blocks();
      if (!saves || mmu.loadU8(saves[0] + 0x34) < 1 || mmu.loadU8(saves[0] + 0x34) > 6) return;
      var empty = 0, key = mmu.loadU16(saves[1] + 0xf20);
      // Item 0x5D is MEGA stone in this ROM's item table; pocket 1 has 42 slots.
      for (var i = 0; i < 42; i++) {
        var slot = saves[0] + 0x310 + i * 4, id = mmu.loadU16(slot);
        if (id === 0x5d) return;
        if (!id && !empty) empty = slot;
      }
      if (!empty) return;
      mmu.store16(empty + 2, 1 ^ key);
      mmu.store16(empty, 0x5d);
    }
    var store16 = mmu.store16;
    mmu.store16 = function (address, value) {
      if (enabled.experience) {
        var pc = game.cpu.gprs[15] >>> 0;
        // Only scale initial EXP distribution writes, never damage or the level-up loop.
        if ((pc === 0x08021c06 || pc === 0x08021c46 ||
            (pc === 0x08021c1c && address === 0x02023f52)) &&
            address >= 0x02000000 && address < 0x02040000 && value > 0) {
          value = Math.min(value * 10, 10000);
        }
      }
      return store16.call(this, address, value);
    };
    var advance = game.advanceFrame;
    game.advanceFrame = function () {
      if (++lastBallFrame % 15 === 0) {
        if (enabled.master) refillMasterBalls();
        if (enabled.mega) giveMegaStone();
      }
      return advance.apply(this, arguments);
    };
    function reset() {
      enabled.master = enabled.experience = enabled.mega = false;
      Object.keys(inputs).forEach(function (id) { inputs[id].checked = false; });
    }
    window.addEventListener('pagehide', reset);
    document.addEventListener('visibilitychange', function () { if (document.hidden) reset(); });
    var defrost = game.defrost;
    game.defrost = function () { reset(); return defrost.apply(this, arguments); };
    return {
      reset: reset,
      caughtSpecies: caughtSpecies,
      render: function (list, status) {
        var definitions = [
          { id: 'mega', title: 'Mega石', note: '进入游戏获得精灵后，向道具栏空位放入1个；已有时不重复添加，背包满时等待空位。' },
          { id: 'master', title: '大师球', note: '先在精灵球栏拥有至少1个大师球；开启后补至99个，关闭后停止补充。' },
          { id: 'experience', title: '快速升级', note: '战斗经验×10，按原规则分配给参战或携带学习装置的精灵。关闭后停止新加成，已分配的经验会正常结算。' }
        ];
        definitions.forEach(function (item) {
          var row = document.createElement('li'), label = document.createElement('label');
          row.style.cssText = 'display:block';
          var input = document.createElement('input'), text = document.createElement('span');
          input.type = 'checkbox'; input.checked = enabled[item.id]; inputs[item.id] = input;
          input.dataset.fixedCheat = item.id; text.textContent = item.title;
          label.appendChild(input); label.appendChild(text); row.appendChild(label);
          var note = document.createElement('small'); note.textContent = item.note;
          note.style.cssText = 'display:block;position:static;font-size:12px;line-height:1.5;opacity:.8;margin-top:5px';
          row.appendChild(note); list.appendChild(row);
          input.addEventListener('change', function () {
            enabled[item.id] = input.checked;
            status.textContent = (input.checked ? '已启用' : '已关闭') + '「' + item.title + '」。使用金手指有风险，建议先存档。';
          });
        });
      }
    };
  };
})();

