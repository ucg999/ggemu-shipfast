import {enterAudio} from './sound.js'
import {watchViewport} from './touch.js'
import {lobbyBoot} from './warm.js'
watchViewport()
const fishing=location.pathname.startsWith('/api/ylwq/')
const $=q=>document.querySelector(q)
const lobby=document.createElement('div')
lobby.className='lobby'
lobby.innerHTML=`<div class="poster" aria-label="${fishing?'鱼乐无穷99炮':'疯狂魔鬼城'}"></div>
<div class="picker">
<div class="caption"><strong>UCG999</strong><small id="warmStatus"></small><span>赚游戏币</span></div>
<h2>选择你的座位</h2>
<div class="seats" role="group" aria-label="选择座位"></div>
<div id="hall" hidden></div>
<button type="button" id="offline" hidden>离线参战</button>
<p id="hint" role="status">正在验证登录状态…</p>
<button id="enter" disabled>进入游戏</button>
<a class="swap" href="/zh-CN/mahjong">返回赚币大厅</a>
</div>`
document.body.append(lobby)
let offline=null,allowOffline=false
let slot=0,owner='',running=false,preview
function select(n){
 slot=n
 for(const [i,b] of [...document.querySelectorAll('.seats button')].entries()){
   b.setAttribute('aria-pressed',String(i===slot))
   b.lastChild.textContent=i===slot?'已选':'可选'
 }
 $('#enter').textContent=(slot+1)+'P　进入游戏'
}
for(let n=0;n<(fishing?6:4);n++){
 const b=document.createElement('button')
 b.innerHTML='<b>'+(n+1)+'P</b><small></small>'
 if(fishing)b.querySelector('b').after(Object.assign(document.createElement('span'),{textContent:['左侧','左上','右上','右侧','右下','左下'][n]}))
 b.onclick=()=>select(n)
 $('.seats').append(b)
}
select(0)
async function account(){
 const r=await fetch('./session',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000)})
 if(!r.ok&&![401,403].includes(r.status))throw Error('暂时无法连接，请稍后重试。')
 const session=r.ok&&await r.json()
 const id=session?.id
 allowOffline=session?.offline===true
 if(fishing&&!allowOffline)throw Error('六人机台暂未启用')
 if(!id||owner&&owner!==id)throw Object.assign(Error('账号已变化，请重新登录后进入。'),{accountChanged:true})
 return id
}
try{
 owner=await account()
 await window.UcgMemberAccess.check(true)
 if(window.UcgMemberAccess.member?.id!==owner)throw Error('请登录后再进入。')
 $('#hint').textContent=fishing?'1 币兑 1 分。加载不扣币，退出自动退回余分。':'1 浏览币兑 1 分。加载不扣币，退出自动退回已确认的余分。'
 preview=lobbyBoot({canStart:()=>!running})
 preview.schedule()
 if(allowOffline)offline=(await import('./offline.js')).setupOffline(owner)
 $('#enter').disabled=false
}catch{
 $('#hint').textContent=owner&&allowOffline?'离线记录暂时无法核对，请刷新重试。':'无法验证账号，请返回大厅登录后再试。'
}
$('#enter').onclick=async()=>{
 if(running||!preview)return
 running=true
 $('#enter').disabled=true
 try{
   await account()
   const machine=preview.claim(false)
   window.cabinet={slot,offline,owner,account,machine}
   enterAudio()
   offline?.enterGame()
   lobby.remove()
   $('main').hidden=false
   $('.line b').textContent=(slot+1)+'P 机台'
   $('.summary small').textContent='UCG999　 /　 '+(slot+1)+'P'
   await import('./game.js')
 }catch{
   window.cabinet?.machine.cancel()
   if(lobby.isConnected)$('#hint').textContent='请返回大厅确认登录状态。'
   else{$('#splash').hidden=true;$('#msg').textContent='加载失败，请刷新后再试。'}
 }
}
