(()=>{
'use strict';let pointer=0,frames=0,busy=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const memory=()=>new DataView(HEAPU8.buffer,pointer,32768);
const native=window.chessc2Native={frame(p,n){if(n===32768){pointer=p;frames++;}},read(){if(!pointer||frames<120)return null;const m=memory(),credit=m.getUint32(0x11c,true);if(credit!==m.getUint32(0x120,true)||credit!==m.getUint32(0x12c,true)||credit>99999999)return null;const score=m.getUint32(0x124,true),stage=m.getUint32(0x1ec,true),bet=m.getUint32(0x1c4,true);if(score>99999999)return null;return {credit,score,stage,bet,output:m.getUint32(0x1b9c,true),idle:bet===0&&(stage===2||credit===0&&score===0)};},
async wait(fn,timeout=120000){let remaining=timeout,last=performance.now();while(!fn()){await sleep(50);const now=performance.now();if(!document.hidden&&!window.__arcadeGame?.paused)remaining-=Math.min(250,now-last);last=now;if(remaining<=0)throw Error('本局尚未结算，请继续完成游戏后重试');}},
clearPrincipal(){const v=native.read();if(!v?.idle||v.score)throw Error('奖励尚未退清');for(const a of [0x11c,0x120,0x12c])memory().setUint32(a,0,true);}
};
const notice=document.getElementById('status'),cashout=document.getElementById('cashout'),exit=document.getElementById('exit-game');
function render(){const ready=window.__arcadeGame?.loaded&&!!native.read();cashout.disabled=exit.disabled=!ready||busy;document.getElementById('trial-credit').textContent=String(native.read()?.credit??'—');document.getElementById('trial-score').textContent=String(native.read()?.score??'—');}
async function settle(leave){if(busy||!native.read())return;busy=true;window.chessc2Closing=true;render();try{
notice.textContent='等待本局奖励结算…';await native.wait(()=>native.read()?.idle);
const v=native.read();if(v.score){notice.textContent='正在退分…';window.chessc2Pulse('KeyW','w');await native.wait(()=>{const n=native.read();return n?.score===0&&n.output===v.output+v.score;},15000);}
if(leave){native.clearPrincipal();await native.wait(()=>native.read()?.credit===0,3000);notice.textContent='试玩分已清空，正在退出';location.href='exit.html';}else notice.textContent='奖励分已退清；试玩未扣会员游戏币';
}catch(e){notice.textContent=e.message;}finally{busy=false;window.chessc2Closing=false;render();}}
window.chessc2OperationBusy=()=>busy;cashout.onclick=()=>void settle(false);exit.onclick=()=>void settle(true);setInterval(render,250);
})();