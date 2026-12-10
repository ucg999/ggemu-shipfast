/* Cache only versioned public ROMs. Wallet and game saves use separate storage. */
window.PairRomCache = {
  async load(game, hash) {
    const endpoint = '/api/arcade-rom?game='+encodeURIComponent(game);
    const response = await fetch(endpoint, {method:'POST', credentials:'same-origin', cache:'no-store', headers:{'X-ROM-Game':game}});
    if (!response.ok) throw Error('游戏资源授权失败');
    const ticket = new URL((await response.json()).url, location.href);
    if(ticket.origin!==location.origin || ticket.pathname!=='/api/arcade-rom' || ticket.searchParams.get('game')!==game) throw Error('游戏资源凭证无效');
    const url = new URL('/_game-cache/'+game, location.href);
    url.searchParams.set('v', hash);
    const verified = async response => {
      if (!response?.ok) throw Error('游戏资源读取失败');
      const bytes = new Uint8Array(await response.arrayBuffer());
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      if (Array.from(digest, n => n.toString(16).padStart(2, '0')).join('') !== hash) throw Error('游戏资源校验失败');
      return bytes;
    };
    let cache;
    try {
      cache = await caches.open('arcade-public-rom-v1');
      const hit = await cache.match(url.href);
      if (hit) return await verified(hit);
    } catch { /* A damaged or unavailable cache can be replaced from the network. */ }
    const bytes = await verified(await fetch(ticket.href, {credentials:'same-origin',cache:'no-store'}));
    try { await cache?.put(url.href, new Response(bytes)); } catch { /* Storage may be full. */ }
    return bytes;
  },
};
