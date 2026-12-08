(function (root) {
  'use strict';

  // Standard fixed keys and address layouts documented by GBATEK and mGBA.
  var sharkKey = [0x09F4FBBD, 0x9681884A, 0x352027E9, 0xF3DEE5A7];
  var replayKey = [0x7AA9648F, 0x7FAE6994, 0xC0EFAAD5, 0x42712C57];

  function decrypt(left, right, key) {
    var sum = 0xC6EF3720;
    for (var round = 0; round < 32; round++) {
      right = (right - (((left << 4) + key[2]) ^ (left + sum) ^ ((left >>> 5) + key[3]))) >>> 0;
      left = (left - (((right << 4) + key[0]) ^ (right + sum) ^ ((right >>> 5) + key[1]))) >>> 0;
      sum = (sum - 0x9E3779B9) >>> 0;
    }
    return [left, right];
  }

  function parse(text, format) {
    format = format || 'auto';
    var codes = [];
    text.split(/\r?\n/).forEach(function (line, index) {
      line = line.trim();
      if (!line || line.startsWith('#')) return;
      function invalid(message) { throw new Error('第' + (index + 1) + '行：' + message); }
      var raw = /^([0-9a-f]{8})\s*:\s*([0-9a-f]{2}|[0-9a-f]{4}|[0-9a-f]{8})$/i.exec(line);
      var cb = /^([0-9a-f]{8})\s*([0-9a-f]{4})$/i.exec(line);
      var pair = /^([0-9a-f]{8})\s*([0-9a-f]{8})$/i.exec(line);
      var address, value, width, op, count = 1;
      if (raw && (format === 'raw' || format === 'auto')) {
        address = parseInt(raw[1], 16);
        value = parseInt(raw[2], 16);
        width = raw[2].length / 2;
      } else if (cb && (format === 'codebreaker' || format === 'auto')) {
        var type = parseInt(cb[1][0], 16);
        width = type === 3 ? 1 : 2;
        op = {2:'or',3:'write',6:'and',8:'write',14:'add'}[type];
        if (!op) invalid('暂不支持此 CodeBreaker 指令类型');
        address = parseInt(cb[1].slice(1), 16);
        value = parseInt(cb[2], 16);
        if (width === 1 && value > 255) invalid('8 位数值不能超过 FF');
      } else if (pair && /^(shark|replay)-(raw|encrypted)$/.test(format)) {
        var replay = format.indexOf('replay-') === 0;
        var left = parseInt(pair[1], 16), right = parseInt(pair[2], 16);
        if (format.endsWith('-encrypted')) {
          var decoded = decrypt(left, right, replay ? replayKey : sharkKey);
          left = decoded[0];
          right = decoded[1];
        }
        var mode = replay ? left >>> 25 : left >>> 28;
        if (mode > 2) invalid('该指令不是受支持的工作内存写入码，请检查版本和加密选项');
        width = 1 << mode;
        address = replay ? (left & 0xFFFFF) | ((left << 4) & 0x0F000000) : left & 0x0FFFFFFF;
        if (replay && width < 4) count = (right >>> (width * 8)) + 1;
        value = width === 4 ? right : right & (width === 1 ? 0xFF : 0xFFFF);
      } else {
        invalid('代码与所选类型不符');
      }
      if (codes.length + count > 100) invalid('单次最多写入 100 个地址');
      var end = address + width * count - 1;
      var inRam = (address >= 0x02000000 && end <= 0x0203ffff) || (address >= 0x03000000 && end <= 0x03007fff);
      if (!inRam) invalid('地址必须位于 GBA 工作内存范围');
      if (address % width) invalid('地址未按数值宽度对齐');
      for (var i = 0; i < count; i++) codes.push({ address: address + i * width, value: value, width: width, op: op });
    });
    return codes;
  }

  function detect(text, family) {
    var firstLine = text.split(/\r?\n/).map(function (line) { return line.trim(); }).find(function (line) {
      return line && !line.startsWith('#');
    });
    if (!firstLine) throw new Error('请先输入金手指代码');
    if (family !== 'shark') {
      if (firstLine.indexOf(':') >= 0) return { format: 'raw', codes: parse(text, 'raw') };
      if (/^[0-9a-f]{8}\s*[0-9a-f]{4}$/i.test(firstLine)) {
        return { format: 'codebreaker', codes: parse(text, 'codebreaker') };
      }
    }
    var formats = ['shark-raw', 'shark-encrypted'];
    if (family !== 'shark') formats.push('replay-raw', 'replay-encrypted');
    var matches = [];
    formats.forEach(function (format) {
      try {
        var parsed = parse(text, format);
        if (parsed.length) matches.push({ format: format, codes: parsed });
      } catch (error) {}
    });
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) throw new Error('代码可匹配多种格式，请手动选择版本和加密方式');
    throw new Error('无法识别代码，请检查位数或手动选择代码类型');
  }

  function attach(gba) {
    var codes = [];
    var advanceFrame = gba.advanceFrame;
    gba.advanceFrame = function () {
      for (var index = 0; index < codes.length; index++) {
        var code = codes[index];
        var value = code.value;
        if (code.op && code.op !== 'write') {
          var current = gba.mmu.loadU16(code.address);
          value = code.op === 'or' ? current | value : code.op === 'and' ? current & value : (current + value) & 0xFFFF;
        }
        if (gba.darkMenuSafety && !gba.darkMenuSafety.allow(code, value)) break;
        gba.mmu['store' + code.width * 8](code.address, value);
      }
      return advanceFrame.apply(this, arguments);
    };
    return {
      setCodes: function (selectedCodes) {
        if (selectedCodes.length > 100) throw new Error('同时启用的代码最多写入 100 个地址');
        if (gba.darkMenuSafety) gba.darkMenuSafety.validate(selectedCodes);
        codes = selectedCodes;
      }
    };
  }

  root.GBA_CHEATS = { parse: parse, detect: detect, attach: attach };
})(typeof window === 'undefined' ? globalThis : window);
