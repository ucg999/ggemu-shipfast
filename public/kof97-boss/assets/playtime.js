const {startMemberGameplayClock}=await import('/shared/member-static-playtime.js?v=live-1');
const playing=()=>Boolean(window.kof97Preview?.playing);
startMemberGameplayClock(playing);
