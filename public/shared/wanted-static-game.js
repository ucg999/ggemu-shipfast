const wantedClockUrl='./wanted-game-playtime.js?v=requests1';
const memberClockUrl='./member-static-playtime.js?v=dcity1';
const { startWantedGameplayClock }=await import(/* @vite-ignore */ wantedClockUrl);
const { startMemberGameplayClock }=await import(/* @vite-ignore */ memberClockUrl);
const { getCoinPlaytimeGameId }=await import('./coin-game-playtime.js?v=dcity1');

const pathname = location.pathname;
const arcade = () => window.__arcadeGame;
const running = () => Boolean(arcade()?.loaded && !arcade()?.paused);
const track = (playing, getOwner) => {
  let stop;
  startMemberGameplayClock(playing, getOwner, memberId => {
    stop?.();
    stop = memberId && !getCoinPlaytimeGameId(pathname) ? startWantedGameplayClock(playing, memberId) : undefined;
  });
};
function start() {
  if (pathname.startsWith('/arcade-tenkaibb/')) { track(()=>running()&&!!window.tenkaiWallet?.state().invested&&[8,16].includes(window.tenkaiNative?.read()?.mode)); return; }
  if (pathname.startsWith('/arcade-mjelctrb/')) { track(()=>running()&&!!window.mjelctWallet?.state().invested&&[8,16].includes(window.mjelctNative?.read()?.mode)); return; }
  if (pathname.startsWith('/arcade-mjelct3b/')) { track(()=>running()&&!!window.mjelctWallet?.state().invested&&window.mjelctNative?.read()?.phase===2); return; }
  if (pathname.startsWith('/arcade-sdmg2641c/')) {
    track(() => running() && !window.MahjongSave?.paused && !window.MahjongSave?.restoring && !window.sdmg641SessionClosing
      && Boolean(window.sdmg641Wallet?.canPlay()) && Boolean(window.sdmg641Wallet?.rankState?.().active)
      && [2,4,5].includes(window.sdmg641Native?.read()?.phase));
    return;
  }
  if (pathname.startsWith('/mahjong-ways-2/') || pathname.startsWith('/wild-bounty-showdown/')) {
    track(() => Boolean(window.mahjongWaysWallet?.playing()));
    return;
  }
  if (pathname.startsWith('/arcade-cjbq/') || pathname.startsWith('/arcade-cjddzsp/') || pathname.startsWith('/arcade-xydn/')) {
    track(() => running() && Boolean(window.cjddzspWallet?.rankState?.().active) && window.cjddzspNative?.read?.()?.bet > 0);
  } else if (pathname.startsWith('/api/dcity/') || pathname.startsWith('/api/ylwq/')) {
    track(() => Boolean(window.dcityPlaying?.()), () => window.dcityOwner?.() || null);
  } else if (pathname.startsWith('/arcade-qiandd/')) {
    track(() => Boolean(window.qianddPlaying?.()), () => window.UcgMemberAccess?.member?.id || null);
  } else if (pathname.startsWith('/arcade-meirenxj/')) {
    track(() => Boolean(window.meirenxjPlaying?.()), () => window.UcgMemberAccess?.member?.id || null);
  } else if (pathname.startsWith('/arcade-baowang/')) {
    track(() => Boolean(window.baowangPlaying?.()), () => window.UcgMemberAccess?.member?.id || null);
  } else if (pathname.startsWith('/arcade-jzcf/')) {
    track(() => {
      const state = window.Module?.jzcfWalletState;
      return Boolean(window.JzcfWallet?.canPlay() && state?.ready && state.valid && state.active && !state.collect && !state.held && !window.Module.jzcfWalletHold);
    }, () => window.JzcfWallet?.memberId() || null);
  } else if (pathname.startsWith('/md-web-player/story-of-thor/')) {
    track(() => Boolean(window.GENESIS_GAME_BOOTED && !window.GENESIS_GAME_PAUSED && window.MD_NATIVE_STATS?.read()?.active));
  } else if (pathname.startsWith('/raiden-online/') || pathname.startsWith('/arcade-online/')) {
    track(() => running() && Boolean(arcade()?.getLeaderboardSnapshot?.()?.playing));
  } else if (pathname.startsWith('/arcade-tarzanc/')) {
    track(() => Boolean(window.tarzanGame?.loaded && window.tarzanGame.active && !window.tarzanGame.paused));
  } else if (pathname.startsWith('/arcade-dahuaxy/')) {
    track(() => running() && Boolean(window.dahuaxyWallet?.rankState?.().active) && window.dahuaxyNative?.read?.()?.bet > 0);
  } else if (pathname.startsWith('/arcade-tswxp/')) {
    track(() => {
      const state = window.tswxpNative?.read?.();
      return running() && state?.stage >= 5 && state.bet > 0 && state.inserted > 0;
    });
  } else if (pathname.startsWith('/arcade-lthyp/')) {
    track(()=>running()&&Boolean(window.lthypWallet?.state().invested)&&Boolean(window.lthypNative?.read()?.inHand));
  } else if (pathname.startsWith('/arcade-mgdh/')) {
    track(()=>running()&&Boolean(window.mgdhWallet?.state().invested)&&Boolean(window.mgdhNative?.read()?.inHand));
  } else if (pathname.startsWith('/supermarket-spree/')) {
    track(()=>Boolean(window.supermarketSpreeWallet?.playing()));
  } else if (pathname.startsWith('/wild-bandito/')) {
    track(()=>Boolean(window.wildBanditoWallet?.playing()));
  } else if (pathname.startsWith('/emoji-riches/')) {
    track(()=>Boolean(window.emojiRichesWallet?.playing()));
  } else if (pathname.startsWith('/mahjong-ways/')) {
    track(()=>Boolean(window.mahjongWaysWallet?.playing()));
  } else if (pathname.startsWith('/arcade-jbell/')) {
    track(()=>running()&&Boolean(window.jbellWallet?.rankState?.().active)&&window.jbellNative?.read?.()?.bet>0);
  } else if (pathname.startsWith('/arcade-xypmd/')) {
    track(()=>running()&&Boolean(window.xypmdWallet?.rankState?.().active)&&window.xypmdNative?.read?.()?.bet>0);
  } else if (pathname.startsWith('/arcade-chessc2/')) {
    track(()=>running()&&Boolean(window.chessc2Wallet?.rankState?.().active)&&window.chessc2Native?.read?.()?.bet>0);
  } else if (pathname.startsWith('/arcade-klxyj/')) {
    track(()=>running()&&Boolean(window.klxyj104cnWallet?.rankState?.().active)&&window.klxyj104cnNative?.read?.()?.bet>0);
  } else if (pathname.startsWith('/arcade-sdmg2p/')) {
    const playing=()=>running()&&Boolean(window.sdmg2pWallet?.rankState?.().active)&&window.sdmg2pNative?.read?.()?.bet>0;
    track(playing);
  } else if (pathname.startsWith('/arcade-ougonhai/')) {
    track(() => running() && window.ougonNative?.read?.()?.bet > 0);
  } else if (/^\/arcade-mahjong\/wlcc(?:\.html)?\/?$/.test(pathname)) {
    let activeCredit = false, inserted = 0, paidOut = 0;
    window.addEventListener('wlcc-counters', event => {
      const { inserted: nextInserted, paidOut: nextPaidOut } = event.detail;
      if (nextPaidOut > paidOut || nextInserted < inserted) activeCredit = false;
      if (nextInserted > inserted) activeCredit = true;
      inserted = nextInserted;
      paidOut = nextPaidOut;
    });
    track(() => running() && activeCredit);
  }
}
start();
