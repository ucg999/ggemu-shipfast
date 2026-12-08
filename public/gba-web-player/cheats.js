(function (root) {
  'use strict';

  function parse(text) {
    var lines = text.split(/\r?\n/);
    var codes = [];
    lines.forEach(function (line, index) {
      line = line.trim();
      if (!line || line.startsWith('#')) return;
      if (codes.length >= 100) throw new Error('最多支持100条代码');
      var raw = /^([0-9a-f]{8})\s*:\s*([0-9a-f]{2}|[0-9a-f]{4}|[0-9a-f]{8})$/i.exec(line);
      var cb = /^([38][0-9a-f]{7})\s+([0-9a-f]{4})$/i.exec(line);
      var address, value, width;
      if (raw) {
        address = parseInt(raw[1], 16);
        value = parseInt(raw[2], 16);
        width = raw[2].length / 2;
      } else if (cb) {
        address = parseInt(cb[1].slice(1), 16);
        value = parseInt(cb[2], 16);
        width = cb[1][0] === '3' ? 1 : 2;
        if (width === 1 && value > 255) throw new Error('第' + (index + 1) + '行：8位写入数值不能超过FF');
      } else {
        throw new Error('第' + (index + 1) + '行：格式不支持，请使用地址码或CodeBreaker 3/8直接写入码');
      }
      var end = address + width - 1;
      var inRam = (address >= 0x02000000 && end <= 0x0203ffff) || (address >= 0x03000000 && end <= 0x03007fff);
      if (!inRam) throw new Error('第' + (index + 1) + '行：地址必须位于GBA工作内存范围');
      if (address % width) throw new Error('第' + (index + 1) + '行：地址未按数值宽度对齐');
      codes.push({ address: address, value: value, width: width });
    });
    return codes;
  }

  function attach(gba) {
    var codes = [];
    var enabled = false;
    var advanceFrame = gba.advanceFrame;
    gba.advanceFrame = function () {
      if (enabled) {
        for (var code of codes) {
          if (gba.darkMenuSafety && !gba.darkMenuSafety.allow(code, code.value)) break;
          gba.mmu['store' + code.width * 8](code.address, code.value);
        }
      }
      return advanceFrame.apply(this, arguments);
    };
    return {
      apply: function (text) {
        var parsed = parse(text);
        if (!parsed.length) throw new Error('请先输入金手指代码');
        if (gba.darkMenuSafety) gba.darkMenuSafety.validate(parsed);
        codes = parsed;
        enabled = true;
        return codes.length;
      },
      toggle: function () {
        if (!codes.length) throw new Error('请先启用金手指代码');
        if (!enabled && gba.darkMenuSafety) gba.darkMenuSafety.validate(codes);
        enabled = !enabled;
        return enabled;
      },
      disable: function () { enabled = false; },
      clear: function () { codes = []; enabled = false; }
    };
  }

  root.GBA_CHEATS = { parse: parse, attach: attach };
})(typeof window === 'undefined' ? globalThis : window);
