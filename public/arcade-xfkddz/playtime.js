import { startMemberGameplayClock } from '/shared/member-static-playtime.js?v=xfkddz1';
startMemberGameplayClock(() => !!window.xfkddzWallet?.playing() && !window.__arcadeGame?.paused);
