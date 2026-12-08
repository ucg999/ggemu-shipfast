import { startMemberGameplayClock } from '/shared/member-static-playtime.js?v=presence-1';
const playing=()=>!!window.MsaicheWallet?.canPlay()&&!document.hidden&&
 (Module.msaicheCredit>0||Module.msaicheActive||Module.msaicheCollect);
startMemberGameplayClock(playing,()=>window.MsaicheWallet?.memberId());
