(function (root) {
  'use strict';
  function attach(game, changed, canApply, notify) {
    var money = false, moving = false;
    var moneyAddress = 0x020117fc, unitBase = 0x02032df4, battleBase = 0x020336b4;
    var moveStore, originalStore;
    function emit(id, value) { if (changed) changed(id, value); }
    function compatible() {
      return game.mmu.cart && game.mmu.cart.code === 'B3QJ' &&
        game.mmu.loadU16(0x08010d38) === 0x4c04 &&
        (game.mmu.load32(0x08010d4c) >>> 0) === moneyAddress &&
        game.mmu.load32(0x08010d50) === 50000 &&
        game.mmu.loadU16(0x08048044) === 0x203f &&
        (game.mmu.load32(0x08048a84) >>> 0) === battleBase &&
        game.mmu.loadU16(0x08048a3e) === 0x78ca;
    }
    function allowed() {
      if (canApply) canApply();
      if (!compatible()) throw new Error('当前游戏版本不支持这些固定金手指');
    }
    function liveAlly(unit) {
      return (game.mmu.load32(unit) >>> 0) < 512 && game.mmu.loadU8(unit + 4) < 15 &&
        game.mmu.loadU8(unit + 0x15) === 2 && (game.mmu.load32(unit + 0x1c) >>> 0) > 0;
    }
    function inPlayerLoop() {
      var cpu = game.cpu;
      var sp = cpu.mode === cpu.MODE_IRQ || cpu.mode === cpu.MODE_SUPERVISOR
        ? cpu.bankedRegisters[0][0] >>> 0 : cpu.gprs[13] >>> 0;
      if (sp < 0x03000000 || sp >= 0x03008000 || sp % 4) return false;
      for (var address = sp; address < Math.min(sp + 1024, 0x03008000); address += 4) {
        if ((game.mmu.load32(address) >>> 0) === 0x08048077) return true;
      }
      return false;
    }
    function requirePlayer() {
      allowed();
      var width = game.mmu.loadU8(0x020336b0), height = game.mmu.loadU8(0x020336b1);
      if (!width || !height || width > 64 || height > 64 || !inPlayerLoop()) throw new Error('请进入战场，关闭游戏内菜单并等待动画结束后使用');
      if (game.mmu.loadU8(battleBase + 2) !== 0) throw new Error('请在我方回合使用');
      var found = false;
      for (var i = 0; i < 15; i++) if (liveAlly(unitBase + i * 40)) found = true;
      if (!found) throw new Error('当前没有可行动的我方武将');
    }
    function zhuge(unit) { return game.mmu.load32(unit) === 0 && liveAlly(unit); }
    function refreshMoney() {
      var before = game.mmu.load32(moneyAddress) >>> 0;
      if (before <= 50000 && before < 9999) game.mmu.store32(moneyAddress, 9999);
    }
    function setMoney(enabled) {
      enabled = !!enabled;
      if (enabled === money) return;
      if (enabled) {
        allowed();
        if ((game.mmu.load32(moneyAddress) >>> 0) > 50000) throw new Error('金钱数据超出本版本范围，未修改');
      }
      money = enabled;
      if (money) refreshMoney();
      emit('money-9999', money);
    }
    function refreshMove() {
      if (game.mmu.loadU8(battleBase + 2) !== 0) return;
      for (var i = 0; i < 15; i++) {
        var unit = unitBase + i * 40;
        if (zhuge(unit)) {
          var flags = game.mmu.loadU8(unit + 0x16);
          if (flags & 0xc0) game.mmu.store8(unit + 0x16, flags & 0x3f);
        }
      }
    }
    function setMove(enabled) {
      enabled = !!enabled;
      if (enabled === moving) return;
      if (enabled) {
        requirePlayer();
        var found = false;
        for (var i = 0; i < 15; i++) if (zhuge(unitBase + i * 40)) found = true;
        if (!found) throw new Error('当前战场没有可行动的诸葛亮');
        originalStore = game.mmu.store8;
        moveStore = function (address, value) {
          var offset = (address >>> 0) - unitBase;
          if (moving && offset >= 22 && offset < 15 * 40 && offset % 40 === 22 &&
              game.mmu.loadU8(battleBase + 2) === 0 && zhuge(address - 22)) value &= 0x3f;
          return originalStore.call(this, address, value);
        };
        game.mmu.store8 = moveStore;
        moving = true;
        refreshMove();
      } else {
        moving = false;
        if (game.mmu.store8 === moveStore) game.mmu.store8 = originalStore;
      }
      emit('zhuge-move', moving);
    }
    function resetTurn() {
      requirePlayer();
      var before = game.mmu.loadU8(battleBase + 3);
      game.mmu.store8(battleBase + 3, 0);
      return '回合计数 ' + before + ' → 0（不结束我方行动）';
    }
    function reset() { setMoney(false); setMove(false); }
    var advance = game.advanceFrame;
    game.advanceFrame = function () {
      if (money) refreshMoney();
      if (moving) refreshMove();
      return advance.apply(this, arguments);
    };
    var defrost = game.defrost;
    game.defrost = function () { reset(); return defrost.apply(this, arguments); };
    return {setMoney:setMoney, setMove:setMove, resetTurn:resetTurn, reset:reset,
      isEnabled:function (id) { return id === 'money-9999' ? money : id === 'zhuge-move' ? moving : false; }};
  }
  function mount(game, dialog, notify, canApply) {
    var section = document.createElement('section'); section.className = 'fixed-money-cheat';
    var warning = document.createElement('p'); warning.className = 'fixed-money-warning';
    warning.textContent = '使用金手指有风险，建议先存档。读档后固定金手指自动关闭。';
    section.appendChild(warning);
    var grid = document.createElement('div'); grid.className = 'fixed-tactics-grid'; section.appendChild(grid);
    var feedback = document.createElement('p'); feedback.className = 'fixed-money-feedback'; feedback.setAttribute('role','status'); feedback.hidden = true;
    function report(message) { feedback.textContent = message; feedback.hidden = false; if (notify) notify(message); }
    var controls = {};
    var api = attach(game, function (id, enabled) { if (controls[id]) controls[id].checked = enabled; }, canApply, report);
    [
      {id:'money-9999', title:'金钱9999', note:'开启后金钱不足9999时补足到9999，已有更多不会扣减。关闭后停止补充，已有金钱保留。'},
      {id:'zhuge-move', title:'诸葛亮无限移动', note:'仅在我方战场恢复诸葛亮的移动和行动资格，保留其他状态。关闭停止恢复；读档自动关闭。'},
      {id:'reset-turn', title:'回合数归零', note:'单次将回合计数设为0，代码020336B7:00；不自动结束我方行动、不跳过敌方回合。请在我方战场使用。'}
    ].forEach(function (item) {
      var card = document.createElement('div'); card.className = 'fixed-tactics-card';
      var label = document.createElement('label'); label.className = 'fixed-money-option';
      var input = document.createElement('input'); input.type = 'checkbox'; input.setAttribute('data-fixed-cheat',item.id); controls[item.id] = input;
      var title = document.createElement('strong'); title.textContent = item.title; label.appendChild(input); label.appendChild(title);
      var note = document.createElement('p'); note.className = 'fixed-money-note'; note.textContent = item.note; note.hidden = true;
      var info = document.createElement('button'); info.type = 'button'; info.className = 'fixed-tactics-info'; info.textContent = '说明'; info.setAttribute('aria-expanded','false');
      info.addEventListener('click',function () { note.hidden = !note.hidden; info.setAttribute('aria-expanded',String(!note.hidden)); });
      input.addEventListener('change',function () {
        try {
          if (item.id === 'money-9999') { api.setMoney(input.checked); report(input.checked ? '金钱9999已开启' : '金钱补充已关闭，已有金钱保留'); }
          else if (item.id === 'zhuge-move') { api.setMove(input.checked); report(input.checked ? '诸葛亮无限移动已开启' : '诸葛亮无限移动已关闭'); }
          else if (input.checked) { report(api.resetTurn()); input.checked = false; }
        } catch (error) { input.checked = api.isEnabled(item.id); report(error.message); }
      });
      card.appendChild(label); card.appendChild(info); card.appendChild(note); grid.appendChild(card);
    });
    section.appendChild(feedback); var editor = dialog.querySelector('#cheat-editor'); editor.parentNode.insertBefore(section,editor);
    return api;
  }
  root.GBA_KOUMEIDEN_PRESETS = {attach:attach,mount:mount};
})(typeof window === 'undefined' ? globalThis : window);
