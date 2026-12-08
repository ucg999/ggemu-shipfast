(function (root) {
  'use strict';
  function attach(game, changed, canApply) {
    var active = false;
    var moneyAddress = 0x0203c9e0;
    var maxMoney = 59999;
    function compatible() {
      return game.mmu.cart && game.mmu.cart.code === 'B3EJ' &&
        game.mmu.loadU16(0x08060a80) === 0xb500 &&
        game.mmu.loadU16(0x08060a88) === 0x8811 &&
        game.mmu.loadU16(0x08060a94) === 0x8010 &&
        (game.mmu.load32(0x08060a9c) >>> 0) === moneyAddress &&
        game.mmu.load32(0x08060aa0) === maxMoney;
    }
    function setEnabled(enabled) {
      enabled = !!enabled;
      if (enabled === active) return;
      if (!enabled) {
        active = false;
        if (changed) changed(false);
        return;
      }
      if (canApply) canApply();
      if (!compatible()) throw new Error('当前游戏版本不支持这条固定金手指');
      if (game.mmu.load32(0x03004324) !== 23) throw new Error('请先进入游戏或读档，再开启金钱补充');
      var before = game.mmu.loadU16(moneyAddress);
      if (before > maxMoney) throw new Error('金钱数据异常，未进行修改');
      if (before === maxMoney) throw new Error('金钱已达59999上限，无需补充');
      var after = Math.min(maxMoney, before + 9999);
      game.mmu.store16(moneyAddress, after);
      active = true;
      if (changed) changed(true);
      return '金钱 ' + before + ' → ' + after + '（增加' + (after - before) + '）';
    }
    var defrost = game.defrost;
    game.defrost = function () {
      setEnabled(false);
      return defrost.apply(this, arguments);
    };
    return { setEnabled: setEnabled, isEnabled: function () { return active; } };
  }
  function mount(game, dialog, notify, canApply) {
    var section = document.createElement('section');
    section.className = 'fixed-money-cheat';
    var warning = document.createElement('p');
    warning.className = 'fixed-money-warning';
    warning.textContent = '使用金手指有风险，建议先存档。';
    section.appendChild(warning);
    var label = document.createElement('label');
    label.className = 'fixed-money-option';
    var input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('data-fixed-cheat', 'money-once-9999');
    var name = document.createElement('strong');
    name.textContent = '金钱花不完';
    label.appendChild(input);
    label.appendChild(name);
    section.appendChild(label);
    var note = document.createElement('p');
    note.className = 'fixed-money-note';
    note.textContent = '每次开启 +9999，上限59999。取消后不扣回，再次勾选可再加一次。';
    section.appendChild(note);
    var feedback = document.createElement('p');
    feedback.className = 'fixed-money-feedback';
    feedback.setAttribute('role', 'status');
    feedback.hidden = true;
    section.appendChild(feedback);
    var api = attach(game, function (enabled) { input.checked = enabled; }, canApply);
    input.addEventListener('change', function () {
      try {
        var message = api.setEnabled(input.checked) || '已取消勾选，已有金钱保留';
        feedback.textContent = message;
        feedback.hidden = false;
        if (notify) notify(message);
      } catch (error) {
        input.checked = api.isEnabled();
        feedback.textContent = error.message;
        feedback.hidden = false;
        if (notify) notify(error.message);
      }
    });
    var editor = dialog.querySelector('#cheat-editor');
    editor.parentNode.insertBefore(section, editor);
    return api;
  }
  root.GBA_EIKETSUDEN_PRESETS = { attach: attach, mount: mount };
})(typeof window === 'undefined' ? globalThis : window);
