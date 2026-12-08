(function () {
  'use strict';

  var catalog = [
    { id: 'ace-attorney-cn', name: '逆转裁判1' },
    { id: 'ace-attorney-2-cn', name: '逆转裁判2', rom: './cartridges/ace-attorney-2-cn.gba' },
    { id: 'ace-attorney-3-cn', name: '逆转裁判3', rom: './cartridges/ace-attorney-3-cn.gba' },
    { id: 'pokemon-dark-phantom-5.0ex-plus-bw', name: '宝可梦·漆黑的魅影', romImage: './cartridges/pokemon-dark-phantom.png', romBytes: 33554432 }
  ];
  var requested = new URLSearchParams(location.search).get('cartridge');
  var active = catalog.find(function (game) { return game.id === requested; }) || catalog[0];
  location.replace('/gba-web-player/player/index.html?v=20261115-23&cartridge=' + encodeURIComponent(active.id));
  if (active.rom || active.romImage) document.title = active.name + ' 中文版 - 纯 JS GBA';
  window.GBA_CARTRIDGES = { active: active };
})();
