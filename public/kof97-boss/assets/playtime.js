const {startMemberGameplayClock}=await import('/shared/member-static-playtime.js?v=presence-1');
const playing=()=>Boolean(window.kof97Preview?.playing);
startMemberGameplayClock(playing);
