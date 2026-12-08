(function () {
  'use strict';
  window.GBA_ACE_PRESETS = { mount: function (gba, dialog) {
    var config = window.GBA_GAME.acePresets;
    if (!config || gba.mmu.cart.code !== config.code) throw new Error('逆转裁判金手指与游戏版本不匹配');
    var engine = window.GBA_CHEATS.attach(gba), inputs = [];
    var section = document.createElement('details');
    section.className = 'rhythm-fixed-cheats'; section.open = true;
    var title = document.createElement('summary'); title.textContent = '内置金手指'; section.appendChild(title);
    var warning = document.createElement('p');
    warning.textContent = '使用前建议先存档。默认关闭，读档、切出或退出后自动关闭；取消只停止写入，已解锁章节请存档保留。';
    section.appendChild(warning);
    var items = [{name:'章节全开', address:config.flags, value:config.mask, width:1, op:'or'}];
    if (config.hp) items.push({name:'精神力不减（法庭血条）', address:config.hp, value:80, width:2});
    function apply() {
      engine.setCodes(items.filter(function (item, index) { return inputs[index].checked && !(index === 0 && config.level); }));
    }
    items.forEach(function (item, index) {
      var label = document.createElement('label'), input = document.createElement('input'), span = document.createElement('span');
      input.type = 'checkbox'; input.setAttribute('data-ace-preset', String(index)); span.textContent = item.name;
      label.appendChild(input); label.appendChild(span); section.appendChild(label); inputs.push(input);
      input.addEventListener('change', apply);
    });
    var anchor = dialog.querySelector('.speed-options'); anchor.parentNode.insertBefore(section, anchor.nextSibling);
    function disable() { inputs.forEach(function (input) { input.checked = false; }); engine.setCodes([]); }
    var advance = gba.advanceFrame;
    gba.advanceFrame = function () {
      if (config.level && inputs[0].checked) {
        var value = gba.mmu.loadU8(config.flags);
        if ((value >> 4) < 5) gba.mmu.store8(config.flags, (value & 15) | 80);
      }
      return advance.apply(this, arguments);
    };
    var load = gba.defrost;
    gba.defrost = function () { disable(); return load.apply(this, arguments); };
    window.addEventListener('pagehide', disable);
    window.addEventListener('beforeunload', disable);
    document.addEventListener('visibilitychange', function () { if (document.hidden) disable(); });
    return { reset: disable };
  } };
})();
