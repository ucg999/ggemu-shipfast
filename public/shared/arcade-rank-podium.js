(() => {
  'use strict';
  window.renderArcadePodium = (container, entries, format) => {
    container.replaceChildren();
    for (const place of [2, 1, 3]) {
      const entry = entries[place - 1];
      const card = document.createElement('div');
      card.className = 'rank-podium-card rank-place-' + place;
      card.setAttribute('aria-label', '第' + place + '名');
      const add = (tag, className, text) => {
        const node = document.createElement(tag);
        node.className = className;
        node.textContent = text;
        card.append(node);
      };
      if (place === 1) add('span', 'rank-crown', '★');
      add('span', 'rank-monogram', entry ? Array.from(entry.name || '游')[0] : '—');
      add('span', 'rank-podium-name', entry ? entry.name || '游戏玩家' : '虚位以待');
      add('strong', 'rank-podium-value', entry ? format(entry) : '—');
      add('span', 'rank-podium-place', '第 ' + place + ' 名');
      container.append(card);
    }
  };
})();
