(function (root) {
  'use strict';

  var definitions = [
    { id: 'walk', title: '穿墙', note: '逛地图、拿隐藏道具、卡地形救急；进战斗前关掉，不然会异常。进入战斗时会自动关闭。' },
    { id: 'no-encounters', title: '不遇野生怪', note: '赶路、跑图神器，想遇怪的时候取消勾选。不影响训练师和剧情战斗。' },
    { id: 'fast-exp', title: '快速升级', note: '给本场原本能分到经验的宝可梦加成，不是只升第一只。取消后停止剩余加成；正在播放的本次升级提示会正常结束，已获得的等级保留。建议先存档，可能跳过进化动画。' },
    { id: 'master-ball', title: '大师球', note: '必须先在背包精灵球栏拥有至少 1 个大师球，才能补充至 99 个；取消后停止补充，已有道具保留。' }
  ];

  function attach(game, changed, notify) {
    var active = {}, boosted = {}, frame = 0, wasInBattle = false, expBoost = null;
    var rom = new Uint8Array(game.mmu.memory[8].buffer);
    var patches = {
      walk: { offset: 0x8b094, original: [0xf0, 0xb5, 0x57, 0x46] },
      'no-encounters': { offset: 0xb5288, original: [0xf0, 0xb5, 0x4f, 0x46] }
    };
    function match(offset, bytes) {
      return bytes.every(function (value, i) { return rom[offset + i] === value; });
    }
    if (game.mmu.cart.code !== 'BPEE' || rom.length !== 33554432 ||
        !match(0x4a32c, [0xf0, 0xb5, 0x4f, 0x46]) ||
        !match(0xd6554, [0x01, 0x1c, 0x04, 0x48, 0x00, 0x68, 0xac, 0x30]) ||
        !match(patches.walk.offset, patches.walk.original) ||
        !match(patches['no-encounters'].offset, patches['no-encounters'].original)) {
      throw new Error('固定金手指与当前 ROM 不匹配');
    }
    function inBattle() { return !!(game.mmu.loadU8(0x030026f9) & 2); }
    function inRam(address, length) {
      return address >= 0x02000000 && address + length <= 0x02040000;
    }
    function invalidateRomCode() {
      var seen = [];
      for (var region = 8; region <= 13; region++) {
        var block = game.mmu.memory[region];
        if (!block || !block.icache || seen.indexOf(block) >= 0) continue;
        seen.push(block);
        block.icache.forEach(function (page) { if (page) page.invalid = true; });
        block.icache = new Array(block.icache.length);
      }
      game.cpu.instruction = null;
      game.cpu.page = null;
      game.cpu.pageRegion = -1;
    }
    function setPatch(id, enabled) {
      var patch = patches[id];
      rom.set(enabled ? [0x00, 0x20, 0x70, 0x47] : patch.original, patch.offset);
      invalidateRomCode();
    }
    function giveMasterBalls() {
      var sb1 = game.mmu.load32(0x03005d8c) >>> 0;
      var sb2 = game.mmu.load32(0x03005d90) >>> 0;
      if (!inRam(sb1, 0x3d88) || !inRam(sb2, 0xf2c)) return false;
      var party = game.mmu.loadU8(sb1 + 0x234);
      if (party < 1 || party > 6) return false;
      var key = game.mmu.loadU16(sb2 + 0xac), found = -1;
      for (var i = 0; i < 16; i++) {
        var slot = sb1 + 0x650 + i * 4, item = game.mmu.loadU16(slot);
        if (item === 1) { found = slot; break; }
      }
      if (found < 0) return false;
      var existing = game.mmu.loadU16(found + 2) ^ key;
      if (existing < 1 || existing > 999) return false;
      if (existing < 99) {
        game.mmu.store16(found + 2, 99 ^ key);
      }
      return true;
    }
    function experienceContext() {
      if (!inBattle()) return null;
      var battle = game.mmu.load32(0x0202449c) >>> 0;
      if (!inRam(battle, 0xe0)) return null;
      return { battle: battle, getter: game.mmu.loadU8(battle + 0x10),
        award: game.mmu.loadU8(battle + 0xdf), state: game.mmu.loadU8(0x02024490),
        script: game.mmu.load32(0x02024214) >>> 0 };
    }
    function settleExperience() {
      if (!expBoost) return;
      var context = experienceContext();
      if (!context || context.battle !== expBoost.battle || context.getter !== expBoost.getter ||
          context.award !== expBoost.award || context.state >= 6) { expBoost = null; return; }
      if (context.state === 4 || context.state === 5) expBoost.sent = true;
      // The experience/damage word is shared by other scripts. Only touch it back at this exact GETEXP command.
      if (!expBoost.cancelled || context.script !== expBoost.script || game.mmu.loadU8(context.script) !== 0x23 ||
          (context.state !== 3 && context.state !== 5)) return;
      var value = game.mmu.load32(0x020241f0);
      if (!expBoost.sent && context.state === 3 && value === 32767) {
        game.mmu.store32(0x020241f0, expBoost.original);
      } else if (expBoost.sent && value > 0 && value <= 32767) {
        game.mmu.store32(0x020241f0, 0);
      }
      expBoost = null;
    }
    function restoreBoostMetadata(data) {
      if (!data || data.version !== 1 || data.battle !== (data.battle >>> 0) || !inRam(data.battle, 0xe0) ||
          data.getter !== (data.getter | 0) || data.getter < 0 || data.getter > 5 ||
          data.award !== (data.award | 0) || data.award < 0 || data.award > 255 ||
          data.original !== (data.original | 0) || data.original < 1 || data.original > 0xffff ||
          data.script !== (data.script >>> 0) || data.script < 0x08000000 || data.script >= 0x0a000000 || game.mmu.loadU8(data.script) !== 0x23) return;
      expBoost = {version:1, battle:data.battle, getter:data.getter, award:data.award,
        script:data.script, original:data.original, sent:!!data.sent, cancelled:true};
      settleExperience();
    }
    function boostExperience() {
      if (game.mmu.loadU8(0x02024490) !== 3) return;
      var script = game.mmu.load32(0x02024214) >>> 0;
      if (script < 0x08000000 || script >= 0x0a000000 || game.mmu.loadU8(script) !== 0x23) return;
      var battle = game.mmu.load32(0x0202449c) >>> 0;
      if (!inRam(battle, 0xe0)) return;
      var getter = game.mmu.loadU8(battle + 0x10);
      var value = game.mmu.load32(0x020241f0);
      if (getter > 5 || value <= 0 || value > 0xffff) return;
      var award = game.mmu.loadU8(battle + 0xdf) + ':' + getter;
      if (boosted[award]) return;
      boosted[award] = true;
      expBoost = {version:1, battle:battle, getter:getter, award:game.mmu.loadU8(battle + 0xdf),
        script:script, original:value, sent:false, cancelled:false};
      game.mmu.store32(0x020241f0, 32767);
    }
    function setEnabled(id, enabled) {
      if (!definitions.some(function (item) { return item.id === id; })) throw new Error('未知固定金手指');
      if (enabled && id === 'walk' && inBattle()) throw new Error('请先结束战斗，再开启穿墙');
      enabled = !!enabled;
      if (!!active[id] === enabled) return;
      if (id === 'master-ball' && enabled && !giveMasterBalls()) {
        throw new Error('请先在游戏背包中拥有至少 1 个大师球，再开启补充。');
      }
      if (patches[id]) setPatch(id, enabled);
      active[id] = enabled;
      var message;
      if (id === 'fast-exp') {
        boosted = {};
        if (!enabled && expBoost) {
          expBoost.cancelled = true;
          settleExperience();
          message = '快速升级已关闭；剩余加成停止，当前升级提示正常结束，已获得等级保留。';
        }
      }
      if (changed) changed(id, enabled);
      return message;
    }
    function reset() {
      definitions.forEach(function (item) { setEnabled(item.id, false); });
      boosted = {};
      wasInBattle = false;
    }
    var advance = game.advanceFrame;
    game.advanceFrame = function () {
      settleExperience();
      if (active.walk || active['fast-exp'] || active['master-ball']) {
        var fighting = inBattle();
        if (fighting && !wasInBattle) boosted = {};
        wasInBattle = fighting;
        if (fighting && active.walk) {
          setEnabled('walk', false);
          if (notify) notify('已进入战斗，穿墙已自动关闭。');
        }
        if (fighting && active['fast-exp']) boostExperience();
        if (active['master-ball'] && (++frame & 31) === 0 && !giveMasterBalls()) {
          setEnabled('master-ball', false);
          if (notify) notify('背包中已没有可补充的大师球，补充已关闭。');
        }
      }
      var result = advance.apply(this, arguments);
      settleExperience();
      return result;
    };
    var freeze = game.freeze;
    game.freeze = function () {
      var state = freeze.apply(this, arguments);
      if (expBoost) state.darkFastExp = {version:1, battle:expBoost.battle, getter:expBoost.getter,
        award:expBoost.award, script:expBoost.script, original:expBoost.original,
        sent:expBoost.sent, cancelled:expBoost.cancelled};
      return state;
    };
    var defrost = game.defrost;
    game.defrost = function () {
      expBoost = null;
      reset();
      var result = defrost.apply(this, arguments);
      restoreBoostMetadata(arguments[0] && arguments[0].darkFastExp);
      return result;
    };
    return { setEnabled: setEnabled, reset: reset, isEnabled: function (id) { return !!active[id]; } };
  }

  function mount(game, dialog, notify) {
    var controls = {}, cards = {}, infoButtons = {}, selectedInfo = null;
    var feedback = document.createElement('p');
    feedback.className = 'fixed-cheat-feedback';
    feedback.setAttribute('role', 'status');
    feedback.hidden = true;
    function report(message) {
      feedback.textContent = message;
      feedback.hidden = false;
      if (notify) notify(message);
    }
    var api = attach(game, function (id, enabled) {
      if (controls[id]) controls[id].checked = enabled;
      if (cards[id]) cards[id].classList.toggle('is-enabled', enabled);
    }, report);
    var section = document.createElement('section');
    section.className = 'fixed-cheats';
    var warning = document.createElement('p');
    warning.className = 'fixed-cheat-warning';
    warning.textContent = '使用金手指有风险，建议先存档。';
    section.appendChild(warning);
    var details = document.createElement('details');
    details.open = true;
    var summary = document.createElement('summary');
    summary.textContent = '固定金手指';
    details.appendChild(summary);
    var grid = document.createElement('div');
    grid.className = 'fixed-cheat-grid';
    var note = document.createElement('p');
    note.className = 'fixed-cheat-note';
    note.id = 'fixed-cheat-note';
    note.hidden = true;
    definitions.forEach(function (item) {
      var card = document.createElement('div');
      card.className = 'fixed-cheat-card';
      cards[item.id] = card;
      var label = document.createElement('label');
      label.className = 'fixed-cheat-row';
      var input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('data-fixed-cheat', item.id);
      controls[item.id] = input;
      var text = document.createElement('span');
      var title = document.createElement('strong');
      title.textContent = item.title;
      text.appendChild(title);
      if (item.id === 'master-ball') {
        var requirement = document.createElement('small');
        requirement.textContent = '需先有 1 个';
        text.appendChild(requirement);
      }
      label.appendChild(input);
      label.appendChild(text);
      card.appendChild(label);
      var info = document.createElement('button');
      info.type = 'button';
      info.className = 'fixed-cheat-info';
      info.textContent = '说明';
      info.setAttribute('aria-label', item.title + '使用说明');
      info.setAttribute('aria-expanded', 'false');
      info.setAttribute('aria-controls', note.id);
      infoButtons[item.id] = info;
      info.addEventListener('click', function () {
        selectedInfo = selectedInfo === item.id ? null : item.id;
        Object.keys(infoButtons).forEach(function (id) {
          infoButtons[id].setAttribute('aria-expanded', String(id === selectedInfo));
        });
        note.hidden = !selectedInfo;
        note.textContent = '';
        if (!selectedInfo) return;
        var heading = document.createElement('strong');
        heading.textContent = item.title + '：';
        note.appendChild(heading);
        if (item.id === 'walk') {
          note.appendChild(document.createTextNode('逛地图、拿隐藏道具、卡地形救急；'));
          var critical = document.createElement('em');
          critical.className = 'fixed-cheat-critical';
          critical.textContent = '进战斗前关掉';
          note.appendChild(critical);
          note.appendChild(document.createTextNode('，不然会异常。进入战斗时会自动关闭。'));
        } else note.appendChild(document.createTextNode(item.note));
      });
      card.appendChild(info);
      grid.appendChild(card);
      input.addEventListener('change', function () {
        try {
          var message = api.setEnabled(item.id, input.checked);
          report(message || (input.checked ? '已启用「' + item.title + '」' : '已停用「' + item.title + '」'));
        } catch (error) {
          input.checked = api.isEnabled(item.id);
          report(error.message);
        }
      });
    });
    details.appendChild(grid);
    details.appendChild(note);
    details.appendChild(feedback);
    section.appendChild(details);
    var editor = dialog.querySelector('#cheat-editor');
    editor.parentNode.insertBefore(section, editor);
    return api;
  }
  root.GBA_DARK_PRESETS = { attach: attach, mount: mount };
})(typeof window === 'undefined' ? globalThis : window);
