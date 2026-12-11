async function loadGame() {
  const response = await fetch('../catalog.json?v=20261129-ace-kirby1');
  if (!response.ok) throw new Error('游戏目录读取失败');
  const catalog = await response.json();
  const id = new URLSearchParams(location.search).get('cartridge');
  const game = catalog.find(entry => entry.id === (id || 'pokemon-dark-phantom-5.0ex-plus-bw') && entry.rom);
  if (!game) throw new Error('未找到这款游戏');
  document.title = game.storageTitle || game.title + ' - 纯 JS GBA';
  window.GBA_GAME = game;
  const romHint = document.createElement('link');
  romHint.rel = 'preload';
  romHint.as = 'image';
  romHint.href = '../cartridges/' + game.rom;
  document.head.appendChild(romHint);
  await Promise.all([import('../save-store.js?v=20261112-1'), import('./assets/save-card.js?v=web2')]);
  await import('/shared/member-save-gate.js?v=1');
  if (game.id === 'sangokushi-eiketsuden-cn-pc101') {
    await Promise.all([import('./assets/eiketsuden-cheats.js'), import('./assets/eiketsuden-tactics.js')]);
  }
  if (game.id === 'sangokushi-koumeiden-cn-pc101') await import('./assets/koumeiden-cheats.js');
  if (game.rhythmPresets) await import('./assets/rhythm-presets.js?v=web1');
  if (game.dreamTools) await import('./assets/dream-tools.js?v=web1');
  if (game.acePresets) await import('./assets/ace-presets.js?v=web1');
  await import('./assets/app.js?v=ace-kirby1');
}

loadGame().catch(error => {
  console.error(error);
  const tip = document.getElementById('loading-tip');
  tip.textContent = '游戏加载失败。';
  const retry = document.createElement('button');
  retry.textContent = '重新加载';
  retry.addEventListener('click', () => location.reload());
  tip.appendChild(retry);
});
