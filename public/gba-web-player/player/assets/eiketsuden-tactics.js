(function (root) {
  'use strict';
  function attach(game, changed, canApply) {
    var moving = false, originalStore = null, movementStore = null;
    var unitBase = 0x03000430, stride = 44, doneBit = 0x8000;
    function compatible() {
      return game.mmu.cart && game.mmu.cart.code === 'B3EJ' &&
        game.mmu.load32(0x08051550) === 0x03000427 &&
        game.mmu.load32(0x08051554) === 0xc003 &&
        game.mmu.load32(0x08051558) === unitBase &&
        game.mmu.loadU16(0x08057a58) === 0x8288;
    }
    function battle() {
      if (!compatible()) return null;
      var pointer = game.mmu.load32(0x03000418) >>> 0;
      var count = game.mmu.loadU8(0x03000427);
      if (pointer !== 0x03002ca0 || count < 1 || count > 64) return null;
      return { pointer: pointer, count: count, phase: game.mmu.loadU8(pointer + 3), state: game.mmu.loadU8(pointer) };
    }
    function liveAlly(address) {
      return game.mmu.loadU16(address) < 383 && game.mmu.loadU8(address + 4) === 0 &&
        game.mmu.loadU16(address + 0x16) > 0 && !(game.mmu.loadU16(address + 0x14) & 0x4003);
    }
    function liuBei(address) { return liveAlly(address) && game.mmu.loadU16(address) === 0; }
    function allowed() { if (canApply) canApply(); }
    function requirePlayerTurn() {
      allowed();
      var current = battle();
      if (!current) throw new Error('请进入战场后使用');
      if (current.phase !== 0) throw new Error('请在我方回合使用');
      if (game.mmu.loadU8(current.pointer + 0xad) !== 255) throw new Error('请等待剧情或战斗动画结束');
      return current;
    }
    function refresh() {
      var current = battle();
      if (!moving || !current || current.phase !== 0 || game.mmu.loadU8(current.pointer + 0xad) !== 255) return;
      for (var i = 0; i < current.count; i++) {
        var address = unitBase + i * stride;
        if (liuBei(address)) {
          var value = game.mmu.loadU16(address + 0x14);
          if (value & doneBit) game.mmu.store16(address + 0x14, value & 0x7fff);
        }
      }
    }
    function setMove(enabled) {
      enabled = !!enabled;
      if (enabled === moving) return;
      if (enabled) {
        var current = requirePlayerTurn(), found = false;
        for (var i = 0; i < current.count; i++) if (liuBei(unitBase + i * stride)) found = true;
        if (!found) throw new Error('当前战场没有可行动的刘备');
        originalStore = game.mmu.store16;
        movementStore = function (address, value) {
          var offset = (address >>> 0) - unitBase;
          if (moving && offset >= 20 && offset < 64 * stride && offset % stride === 20) {
            var context = battle(), unit = address - 20;
            if (context && offset < context.count * stride && context.phase === 0 &&
                game.mmu.loadU8(context.pointer + 0xad) === 255 && liuBei(unit) && !(value & 0x4003)) value &= 0x7fff;
          }
          return originalStore.call(this, address, value);
        };
        game.mmu.store16 = movementStore;
        moving = true;
        refresh();
      } else {
        moving = false;
        if (game.mmu.store16 === movementStore) game.mmu.store16 = originalStore;
      }
      if (changed) changed('liubei-move', moving);
    }
    function finishTurn() {
      var current = requirePlayerTurn();
      if (current.state !== 19) throw new Error('请先关闭游戏内菜单，回到战场选择状态');
      var targets = [];
      for (var i = 0; i < current.count; i++) if (liveAlly(unitBase + i * stride)) targets.push(unitBase + i * stride);
      if (!targets.length) throw new Error('当前没有可结束行动的我方武将');
      setMove(false);
      targets.forEach(function (unit) {
        var address = unit + 0x14, value = game.mmu.loadU16(address);
        if (!(value & doneBit)) game.mmu.store16(address, value | doneBit);
      });
      // Re-enter the native idle/check routine; it performs the original all-done check and phase transition.
      game.mmu.store8(current.pointer + 0x48, 0);
      game.mmu.store8(current.pointer, 19);
      return '已结束本回合我方行动，按游戏正常流程切换回合';
    }
    var advance = game.advanceFrame;
    game.advanceFrame = function () { if (moving) refresh(); return advance.apply(this, arguments); };
    var defrost = game.defrost;
    game.defrost = function () { setMove(false); return defrost.apply(this, arguments); };
    return { setMove: setMove, finishTurn: finishTurn, isMoveEnabled: function () { return moving; } };
  }
  function mount(game, dialog, notify, canApply) {
    var section = dialog.querySelector('.fixed-money-cheat');
    var feedback = section.querySelector('.fixed-money-feedback');
    var grid = document.createElement('div'); grid.className = 'fixed-tactics-grid';
    var money = section.querySelector('.fixed-money-option'), moneyNote = section.querySelector('.fixed-money-note');
    function card(label, note) {
      var row = document.createElement('div'); row.className = 'fixed-tactics-card';
      var info = document.createElement('button'); info.type = 'button'; info.className = 'fixed-tactics-info'; info.textContent = '说明'; info.setAttribute('aria-expanded', 'false');
      note.hidden = true;
      info.addEventListener('click', function () { note.hidden = !note.hidden; info.setAttribute('aria-expanded', String(!note.hidden)); });
      row.appendChild(label); row.appendChild(info); row.appendChild(note); grid.appendChild(row);
    }
    card(money, moneyNote);
    var controls = {};
    function report(message) { feedback.textContent = message; feedback.hidden = false; if (notify) notify(message); }
    var api = attach(game, function (id, value) { if (controls[id]) controls[id].checked = value; }, canApply);
    [
      { id: 'end-player-turn', title: '本回合全部行动完毕', note: '单次跳过我方本回合，赶路时使用。会先关闭刘备无限移动；敌方回合、剧情和动画期间不可用。' },
      { id: 'liubei-move', title: '刘备无限移动', note: '开启后仅恢复我方刘备的行动资格。关闭后停止恢复；不改兵力、位置和其他武将。读档后默认关闭。' }
    ].forEach(function (item) {
      var label = document.createElement('label'); label.className = 'fixed-money-option';
      var input = document.createElement('input'); input.type = 'checkbox'; input.setAttribute('data-fixed-cheat', item.id); controls[item.id] = input;
      var text = document.createElement('strong'); text.textContent = item.title;
      label.appendChild(input); label.appendChild(text);
      var note = document.createElement('p'); note.className = 'fixed-money-note'; note.textContent = item.note;
      card(label, note);
      input.addEventListener('change', function () {
        try {
          if (item.id === 'end-player-turn') {
            if (input.checked) report(api.finishTurn());
            input.checked = false;
          } else {
            api.setMove(input.checked); report(input.checked ? '刘备无限移动已开启' : '刘备无限移动已关闭');
          }
        } catch (error) { input.checked = item.id === 'liubei-move' ? api.isMoveEnabled() : false; report(error.message); }
      });
    });
    section.insertBefore(grid, feedback);
    return api;
  }
  root.GBA_EIKETSUDEN_TACTICS = { attach: attach, mount: mount };
})(typeof window === 'undefined' ? globalThis : window);
