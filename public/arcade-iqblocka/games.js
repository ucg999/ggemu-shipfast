window.GAMES = {
  iqblocka: {
    title: '数字乐园', core: 'igs017', rom: 'iqblocka.zip',
    // 允许 1000 币档（10000 分），关闭 4000 分投币上限和无人演示。
    dip: [
      { tag: ':DSW1', mask: 4, defvalue: 4, value: 0 },
      { tag: ':DSW2', mask: 32, defvalue: 0, value: 32 }
    ],
    lua: 'wallet.lua?v=4'
  }
};
