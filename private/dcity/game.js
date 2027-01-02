import {enableTouch} from './touch.js'
function showPower(n){
 const sel=document.getElementById('power')
 if(sel.value===String(n))return
 sel.querySelector('[hidden]')?.remove()
 if(!Array.from(sel.options).some(o=>o.value===String(n))){
    const extra=new Option(String(n),String(n));extra.hidden=true;sel.add(extra)
 }
 sel.value=String(n)
}
import {browserLock,readBrowser,writeBrowser,BALANCE_KEY} from '/shared/jzcf-wallet-journal.js'
import {returnMachine} from '/shared/machine-return.js?v=dcity1'
const fishing=location.pathname.startsWith('/api/ylwq/'),seatCount=fishing?6:4,maxPower=fishing?99:1000
const $=q=>document.querySelector(q),id=fishing?'ylwq':'dcity',journal=id+'-wasm-wallet-v1'
let selected=1000,power=10,weapon=0,preparing=false
let autoMode=0
const held=new Map(),start=performance.now()
const sleep=t=>new Promise(r=>setTimeout(r,t))
let owned=false,stopped=false,ready=false,busy=false,row=null,frame=null,timer=0,releasing,fireAttempt=false,fireTime=0,changedAt=0
const departure=new Promise(r=>releasing=r)
function say(s){$('#msg').textContent=s}
function status(s,on=false){$('#state').textContent=s;$('.status').classList.toggle('on',on)}
function save(next){localStorage.setItem(journal,JSON.stringify(next));row=next}
function render(){
 const blocked=stopped||!owned||!ready||busy
 $('#balance').textContent=String(readBrowser())
 $('#credit').textContent=row?.cash??(ready||stopped||parked?'0':'—')
 $('#deposit').dataset.brief=row?'加币':'投币'
 $('#deposit').textContent=(row?'加 ':'投 ')+selected+' 币'
 $('#deposit').setAttribute('aria-label',$('#deposit').textContent)
 $('#deposit').disabled=blocked||readBrowser()<selected||(row?.cash??0)+selected>999999
 for(const b of document.querySelectorAll('[data-amount]')){
   b.disabled=busy||stopped||parked!==null
   b.setAttribute('aria-pressed',String(Number(b.dataset.amount)===selected))
 }
 showPower(power)
 $('#lower').disabled=blocked||power<=1
 $('#raise').disabled=blocked||power>=maxPower
 $('#power').disabled=blocked
 const auto=$('#autoFire')
 auto.disabled=blocked||!row?.cash||row.cash<power
 if(auto.dataset.speed!==String(autoMode)){
   auto.dataset.speed=String(autoMode)
   auto.textContent=fishing?(autoMode?'停止':'自动'):['自动','普通','高速','超高速'][autoMode]
   auto.setAttribute('aria-pressed',String(autoMode>0))
   const label=fishing?(autoMode?'已开启，点击停止':'已关闭，点击开启'):['已关闭，点击普通','普通长按，点击高速','高速 3 倍，点击超高速','超高速 10 倍，点击关闭'][autoMode]
   auto.setAttribute('aria-label','自动发炮，'+label)
   auto.title='自动发炮 · '+label+(fishing?'':'。倍数是连按目标，实际射速取决于机台和帧率。')
 }
 $('#weapon').disabled=blocked||!row?.cash||weapon>1
 $('#gun').textContent=['Ⅰ','Ⅱ'][weapon]||'特殊'
 $('#refund').disabled=blocked||!row
 for(const b of document.querySelectorAll('[data-k]'))b.disabled=blocked||!row?.cash||(b.dataset.k==='L'&&row.cash<power)
}
const {slot:chosen,owner:member,account}=window.cabinet
window.dcityPlaying=()=>owned&&ready&&!busy&&!closing&&!document.hidden&&!!row?.playing&&!!row.cash
window.dcityOwner=()=>member
let verifying=false,expired=false,verifyFailedAt=0
async function verify(){
 if(expired)throw Error('请重新登录后进入。')
 try{
   await account()
   if(expired)throw Error()
   if(verifyFailedAt){
     verifyFailedAt=0
     status('浏览器运行中',true)
     say(autoMode?'已重新连接，自动发炮已恢复。':'已重新连接。')
   }
 }catch(e){
   if(!expired&&!e.accountChanged){
     verifyFailedAt||=Date.now()
     if(Date.now()-verifyFailedAt<60000)throw Error('网络不稳定，正在重新连接…')
   }
   expired=true
   releaseAll()
   throw Error('无法确认本局账号，已停止游戏。')
 }
}
async function verifyActive(){
 if(!owned||stopped||closing||verifying||document.hidden&&!autoMode||busy)return
 verifying=true
 lastPing=performance.now()
 try{await verify()}catch(e){
   if(expired)await settle(e.message)
   else{suspendControls();status('重新连接中');say(e.message)}
 }
 finally{verifying=false}
}
window.addEventListener('ucg-member-logout',()=>{expired=true;releaseAll();void verifyActive()})
window.addEventListener('online',()=>{if(verifyFailedAt)void verifyActive()})
window.addEventListener('game-adventure-coin-balance-change',()=>render())
window.addEventListener('storage',e=>{
 if(e.key===BALANCE_KEY)render()
 if(e.key==='ucg-member-access-revision'){releaseAll();lastPing=-Infinity;void verifyActive()}
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void verifyActive()})

let team=null
function pauseOffline(){team?.pause?.()}
async function prepareTeam(){
 const {teamControls}=await import('./team.js')
 team=await teamControls(frame.contentWindow,chosen,n=>say('准备座位 '+n+'/'+seatCount+'…'))
 if(stopped||closing)return
 return team.settings()
}
function sample(){
 const s=frame?.contentWindow?.demonState?.()
 if(!s?.seats||chosen===0)return s
 const seats=s.seats.slice()
 ;[seats[0],seats[chosen]]=[seats[chosen],seats[0]]
 return {...s,...s.meters[chosen],seats}
}
function input(k,down){
 const w=frame?.contentWindow
 const write=on=>{
   if(team)team.input(k,on)
   else w?.demonInput?.(k,on)
   if(k==='L'&&on)window.cabinet?.effect?.('trigger',power,weapon)
 }
 if(k==='L'&&w?.demonTrigger)w.demonTrigger(chosen,down?(autoMode||1):0,write)
 else write(down)
}
function valid(s){return s?.seats?.length===seatCount&&s.seats.slice(1).every(x=>x===0||!!team&&Number.isSafeInteger(x)&&x>=0&&x<=0xffffffff)&&Number.isSafeInteger(s.seats[0])&&s.seats[0]>=0&&s.seats[0]<=999999}
function reconcile(s){
 if(!ready||!row||row.pending||stopped)return
 if(!valid(s))throw Error('座位记录异常，已停止本局。')
 const cash=s.seats[0]
 if(row.member!==member||row.seat!==chosen||s.deposited!==row.deposited||
    ![s.spent,s.won].every(Number.isSafeInteger)||s.spent<row.spent||s.won<row.won||
    cash!==row.cash-(s.spent-row.spent)+(s.won-row.won))throw Error('机台收支不符，按最后确认的余分结算。')
 if(cash===row.cash&&(row.spent===undefined||row.spent===s.spent))return
 if(!fireAttempt&&!row.playing)throw Error('机台分数异常，本局已暂停。')
 const cost=s.spent-row.spent
 const earned=cash-row.cash+cost
 save({...row,cash,spent:s.spent,won:s.won,playing:true})
 if(cost>0)window.cabinet?.effect?.('fire',power,weapon)
 if(earned>0)window.cabinet?.effect?.('win',earned)
 changedAt=performance.now()
 if(cash<power){if(cash)release('L',true);else releaseAll();say(cash?'余分不足，请降低炮值或加币。':'机台分数已用完，可加币或结算。')}
 else if(!autoMode)say(fishing?'按住发炮可连发，点「自动」持续发炮。':'按住发炮连发，点自动切换普通、高速、超高速、关闭。')
 render()
}
function syncSettings(v){
 if(!v)return
 power=v.power;weapon=v.weapon
 render()
}
async function prepareControls(){
 preparing=true
 try{
   const result=window.cabinet.offline?await prepareTeam():await frame.contentWindow.demonSetup(chosen)
   if(stopped||closing)return
   syncSettings(result)
   $('#splash').hidden=true
   ready=true;status('浏览器运行中',true)
   say(fishing?'选择面额再投币。左右瞄准，按 L 发炮，K 调炮值。':'选择面额再投币。拖动摇杆或用方向键，按 L 发炮，K 调炮值，S 换武器。')
   render()
 }catch(e){if(!stopped)void settle(e.message+'，未扣币。')}
}
function adjustPower(n){
 if(!ready||busy||stopped||!owned||!Number.isInteger(n)||n<1||n>maxPower)return
 release('L',true)
 try{
   syncSettings(team?team.power(n):frame.contentWindow.demonPower(n))
   window.cabinet?.effect?.('power')
   say('每发消耗 '+power+' 分。'+(row&&row.cash<power?'余分不足，请先加币。':'按 K 循环切换炮值。'))
 }catch(e){void settle(e.message)}
}
async function switchWeapon(){
 if(fishing||!ready||busy||stopped||!owned||!row?.cash||document.hidden||weapon>1)return
 busy=true;suspendControls();render()
 try{
   const v=team?await team.weapon():await frame.contentWindow.demonWeapon()
   if(stopped)return
   syncSettings(v)
   window.cabinet?.effect?.('weapon')
   say('已切换武器，当前每发消耗 '+power+' 分。')
 }catch(e){if(!stopped)say(e.message)}
 finally{busy=false;render()}
}
let lastPing=performance.now(),lastTick=performance.now(),idleMs=0,lastStage='',meterMismatchAt=0
function tick(){
 if(soloGuard?.()&&!stopped&&!closing&&!busy){
   void settle('单机会话已断开，已停止并核对余分。')
   return
 }
 if(stopped||!owned)return
 try{
  if(expired&&!busy){void settle('账号状态已变化，已停止游戏。');return}
  if(performance.now()-lastPing>(verifyFailedAt?5000:60000)){
    void verifyActive()
  }
  const s=sample(),sec=Math.floor((performance.now()-start)/1000)
  if(ready&&frame?.contentWindow?.boot?.error)throw Error('场景资源读取失败，已停止游戏并核对余分。')
  if(!ready){
    const boot=frame?.contentWindow?.boot,now=performance.now()
    if(boot?.error)throw Error('资源加载中断，请重新进入。未扣币。')
    const stage=[boot?.received,boot?.complete,boot?.phase,s?.mem,s?.hud].join('/')
    if(stage!==lastStage){lastStage=stage;idleMs=0}
    else if(!document.hidden)idleMs+=Math.min(1000,now-lastTick)
    lastTick=now
    if(idleMs>(fishing?180000:90000)){
      if(fishing)throw Error('鱼乐无穷载入中断，请重新进入。未扣币。')
      sessionStorage.setItem('dcity-compat','1')
      throw Error('游戏长时间没有响应，重新进入将使用兼容模式。未扣币。')
    }
    $('#timer').textContent=sec+' 秒'
    const fetching=boot?.total&&!boot.complete
    const pct=fetching?Math.floor(boot.received*100/boot.total):0
    const stageLabel=fetching?(boot.started?'机台启动中 · 资源 ':'正在准备资源 ')+pct+'%':s?'正在载入游戏画面':boot?.complete?'正在启动原版游戏':'正在准备游戏文件'
    $('#phase').textContent=stageLabel
    $('#bar').style.width=(fetching?pct*.4:s?Math.min(96,55+Math.max(0,s.mem-536870912)/12500000):boot?.complete?44:2)+'%'
    if(s?.loading&&!fetching){
      $('#splash').hidden=true
      status((boot?.phase||'载入游戏中')+' · '+sec+' 秒')
    }
    if(fetching||!s?.hud)return
    if(!valid(s)||s.seats[0]!==0)throw Error('初始机台分数异常，未扣币。')
    if(!preparing&&!document.hidden)void prepareControls()
    return
  }
  if(!busy&&ready){
    const v=team?team.settings():frame.contentWindow.demonSettings()
    if(v.power!==power||v.weapon!==weapon)syncSettings(v)
  }
  if(!busy){
    try{reconcile(s);meterMismatchAt=0}
    catch(e){
      // Guest counters and the seat balance can land on adjacent frames.
      // Freeze inputs and keep the last verified journal until both agree.
      if(!valid(s)||row?.member!==member||row.seat!==chosen||s.deposited!==row.deposited||
         s.spent<row.spent||s.won<row.won||!e.message.startsWith('机台收支'))throw e
      meterMismatchAt||=Date.now()
      if(Date.now()-meterMismatchAt>1800)throw e
      suspendControls();return
    }
  }
  if(verifyFailedAt){suspendControls();return}
  if(autoMode)autoStep()
  if(team){
    if(!expired&&ready&&!closing&&!busy&&row?.cash&&(!document.hidden||autoMode))team.step(frame.contentWindow.demonState(),performance.now(),soloToken)
    else pauseOffline()
  }
 }catch(e){void settle(e.message)}
}
async function deposit(){
 if(stopped||!owned||busy||!ready||document.hidden)return
 const amount=selected
 busy=true;suspendControls();render();say('正在核对机台入分…')
 try{
  await verify()
  await browserLock(async()=>{
   if(stopped||document.hidden||!owned||closing||expired)return
   const before=readBrowser(),s=sample()
   if(![1,10,100,1000,10000].includes(amount)||before<amount)throw Error('浏览币不足或面额无效。')
   if(row)reconcile(s)
   if(!valid(s)||s.seats[0]!== (row?.cash||0))throw Error('请稍候，正在核对机台分数。')
   if(s.seats[0]+amount>999999)throw Error('机台分数过高，请降低投币面额。')
   if(!team)frame.contentWindow.demonCoin(amount)
   const base=row||{id:crypto.randomUUID(),member,seat:chosen,invested:0,cash:0,playing:false,spent:s.spent,won:s.won,deposited:s.deposited}
   save({...base,pending:{kind:'deposit',before,amount}})
   writeBrowser(before-amount)
   if(team)await team.deposit(amount)
   else{input('O',true);await sleep(180);input('O',false)}
   for(let i=0;i<50&&!stopped;i++){
     const cur=sample()
     // Credit may also change from an in-flight shot. Use independent
     // cumulative input, expenditure and award counters for confirmation.
     if(valid(cur)&&cur.deposited-s.deposited===amount){
       const projected=base.cash+amount-(cur.spent-s.spent)+(cur.won-s.won)
       if(projected===cur.seats[0]){
         save({...base,invested:base.invested+amount,cash:base.cash+amount,deposited:cur.deposited})
         reconcile(cur)
         window.cabinet?.effect?.('coin')
         say('已到账 '+amount+' 分。'+(row.cash<power?'请降低炮值或继续加币。':'可以发炮或继续加币。'));return
       }
     }
     await sleep(80)
   }
   if(!stopped)throw Error('未确认投币，正在退回浏览币。')
  })
 }catch(e){if(row?.pending||expired){busy=false;await settle(e.message)}else say(e.message)}
 finally{busy=false;render()}
}
function press(k,automatic=false){
 if(k==='L'&&!automatic&&autoMode)return
 if(!owned||stopped||busy||!ready||document.hidden&&!automatic||expired||verifying||verifyFailedAt||meterMismatchAt||!row?.cash||held.has(k))return
 if(k==='L'){
   if(row.cash<power)return
   fireAttempt=true;fireTime=performance.now()
 }
 const b=$('[data-k='+k+']');if(!b)return
 held.set(k,performance.now());b.classList.add('down')
 input(k,true);render()

}
function release(k,force=false){
 if(k==='L'&&autoMode&&!force)return
 if(!held.has(k))return
 const delta=performance.now()-held.get(k)
 if(k==='L'&&!force&&delta<140){
   const start=held.get(k)
   setTimeout(()=>{if(held.get(k)===start)release(k,true)},140-delta);return
 }
 held.delete(k);$('[data-k='+k+']').classList.remove('down')
 input(k,false);render()
}
// The cabinet drives the trigger between wallet reconciliation ticks.
// Only the cabinet meters determine costs and awards.
let wakeLock=null,wakePending=false,retryWake=0
const needsLight=()=>!!autoMode&&!document.hidden&&owned&&ready&&!expired&&!closing&&!stopped&&!leaving
async function updateLight(){
 if(!needsLight()){
   clearTimeout(retryWake)
   const lock=wakeLock;wakeLock=null
   if(lock)await lock.release().catch(()=>{})
   return
 }
 if(wakePending||wakeLock||!navigator.wakeLock?.request)return
 wakePending=true
 try{
   const lock=await navigator.wakeLock.request('screen')
   if(!needsLight()){await lock.release();return}
   wakeLock=lock
   lock.addEventListener('release',()=>{
     if(wakeLock!==lock)return
     wakeLock=null
     if(needsLight())retryWake=setTimeout(updateLight,1500)
   },{once:true})
 }catch{/* Battery saver and device policy can deny the request. */}
 finally{wakePending=false}
}
let lastBackground=0
function backgroundStep(){
 const now=Date.now()
 if(now-lastBackground<100&&now>=lastBackground)return
 lastBackground=now
 tick()
}
function backgroundMode(){
 frame?.contentWindow?.demonBackground?.(document.hidden&&autoMode&&!closing&&!stopped?backgroundStep:null)
 void updateLight()
}
function stopAuto(){
 if(!autoMode)return
 autoMode=0
 backgroundMode()
 release('L',true)
 render()
}
function autoStep(){
 if(!autoMode)return
 if(expired||stopped||!ready||!owned||closing||leaving||!row?.cash||row.cash<power)return stopAuto()
 if(busy||verifyFailedAt||meterMismatchAt||document.querySelector('dialog[open]:not(#offlineBox)')){release('L',true);return}
 // Re-arm a stalled cabinet latch only after several unchanged meter samples.
 if(held.has('L')&&performance.now()-Math.max(fireTime,changedAt)>3000){release('L',true);return}
 if(!held.has('L'))press('L',true)
}
function cycleAuto(){
 if($('#autoFire').disabled)return
 const next=(autoMode+1)%(fishing?2:4)
 if(autoMode&&!next)stopAuto()
 else release('L',true)
 autoMode=next
 backgroundMode()
 if(!next)window.cabinet?.effect?.('auto')
 autoStep()
 render()
 if(fishing){say(autoMode?'自动发炮中，点「停止」恢复手动。':'已恢复手动发炮。');return}
 say(['自动发炮已关闭。','原机长按，点「普通」切换高速。','高速连按 3×，再点切换超高速。','超高速连按 10×，实际射速受机台限制。再点关闭。'][autoMode])
}
function releaseAll(){stopAuto();suspendControls()}
function suspendControls(){pauseOffline();for(const k of [...held.keys()])release(k,true)}
function finish(title,detail){
 $('#splash').hidden=true;$('#result').hidden=false
 $('#heading').textContent=title;$('#detail').textContent=detail
 $('#exit').disabled=true;status('已结束')
}
let closing=false
function destroy(){
 if(stopped)return
 releaseAll();clearInterval(timer);stopped=true
 frame?.remove();frame=null;ready=false
}
let parked=null,leaving=false
function resetOffer(){
 clearInterval(parked?.timer)
 parked=null
 $('#resume').hidden=$('#keep').hidden=true
 $('#again').disabled=false
 $('#again').textContent='重新进入'
 $('#exit').disabled=true
 $('#exit').textContent='结算并退出 ×'
}
function discard(message){
 resetOffer()
 destroy()
 owned=false
 releasing()
 status('已结束')
 if(message)say(message)
 render()
}
function park(cash){
 const offer=parked={cash,until:Date.now()+60000,resuming:false}
 const update=()=>{
   const sec=Math.ceil((offer.until-Date.now())/1000)
   if(sec<=0){discard('机台已释放。浏览币已退回，可重新进入。');return}
   $('#keep').textContent='原机保留 '+sec+' 秒 · '+(cash?'续玩将重新扣除 '+cash+' 币':'恢复后可重新投币')
 }
 offer.timer=setInterval(update,500)
 $('#resume').textContent=cash?'用 '+cash+' 币续玩':'返回空机'
 $('#resume').disabled=false
 $('#resume').hidden=$('#keep').hidden=false
 $('#again').textContent='重开空机'
 $('#exit').disabled=false
 $('#exit').textContent='释放机台 ×'
 say('本局已退币。重开空机会重新加载游戏。')
 status('已结算 · 原机暂停')
 update()
}
async function resume(){
 const offer=parked
 if(!offer||offer.resuming||leaving||document.hidden||!owned||stopped)return
 const cash=offer.cash
 const check=()=>{
   const state=sample()
   if(expired||parked!==offer||leaving||Date.now()>=offer.until||document.hidden||!owned||stopped||
      !state?.hud||!valid(state)||state.seats[0]!==cash||
      localStorage.getItem(journal)!==null)throw Error('原机状态已改变')
 }
 offer.resuming=true
 clearInterval(offer.timer)
 $('#resume').disabled=$('#again').disabled=$('#exit').disabled=true
 $('#keep').textContent='正在核对原机分数…'
 try{
   await verify()
   check()
   if(!await frame.contentWindow.demonResume())throw Error('原机没有响应')
   // The original transaction has already been refunded. Only a new,
   // explicitly priced action may fund the matching frozen guest credit.
   await browserLock(()=>{
     check()
     const before=readBrowser()
     if(before<cash)throw Error('浏览币不足')
     if(cash){
       const base={id:crypto.randomUUID(),member,seat:chosen,invested:0,cash:0,playing:false}
       save({...base,pending:{kind:'deposit',before,amount:cash}})
       writeBrowser(before-cash)
       const {spent,won,deposited}=sample()
       save({...base,invested:cash,cash,spent,won,deposited})
     }
   })
   resetOffer()
   $('#result').hidden=true
   $('#exit').disabled=false
   fireTime=changedAt=0;fireAttempt=false
   closing=busy=false;ready=true;team?.resume?.()
   timer=setInterval(tick,110)
   status('浏览器运行中',true)
   if(cash)window.cabinet?.effect?.('coin')
   say(cash?'已投入 '+cash+' 个浏览币。已恢复原机。':'空机已就绪，可投币。')
   render()
 }catch{
   let message='未能续玩。上局已结算，可重开空机。'
   if(row)try{await returnMachine(id);row=null}catch{message='浏览币待核对，请重新进入。'}
   discard(message)
 }
}
async function settle(reason='',hide=false,allowResume=false){
 if(stopped||!owned||closing&&!hide)return
 closing=true;busy=true;releaseAll();team?.finishAll?.();render()
 try{
   if(!hide&&!row?.pending&&row&&fireAttempt){
    say('正在核对最后一炮和奖励…')
    const until=performance.now()+3500
    while(!stopped&&performance.now()<until&&performance.now()-Math.max(fireTime,changedAt)<1200){
     await sleep(90);if(!stopped)reconcile(sample())
    }
   }
   if(stopped)return
   if(!reason&&row&&!row.pending)reconcile(sample())
 }catch(e){reason=e.message}
 if(stopped)return
 const invested=row?.invested||0,cash=row?.cash
 let frozen=false
 clearInterval(timer)
 if(allowResume&&!leaving&&!hide&&!reason&&invested&&ready&&!row.pending){
   try{
     const state=sample()
     frozen=state?.hud&&valid(state)&&state.seats[0]===cash&&frame.contentWindow.demonPause?.()===true
   }catch{}
 }
 ready=false
 if(!frozen)destroy()
 try{
   const returned=await returnMachine(id)??0
   if(returned&&!hide)window.cabinet?.effect?.('return')
   row=null
   say(reason||'浏览币已核对。重新进入会启动一台空机。')
   finish(invested?'本局已结算':'已退出游戏',invested?'投入 '+invested+' 币　退回 '+returned+' 币\n本局净收益 '+(returned>invested?'+':'')+(returned-invested)+' 币':reason||'未产生游戏消耗。')
   if(frozen&&!leaving&&returned===cash)park(cash)
 }catch(e){finish('退币待核对',e.message);say('请保留本页数据，重新进入会自动补退。')}
 finally{if(!parked){destroy();owned=false;releasing()}render()}
}
{
 const b=$('[data-k=L]'),k='L'
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);press(k)}
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>release(k)
 b.onclick=e=>{if(e.detail===0){press(k);setTimeout(()=>release(k),180)}}
}
for(const b of document.querySelectorAll('[data-amount]'))b.onclick=()=>{
 if(busy||stopped)return
 selected=Number(b.dataset.amount);render()
}
$('#lower').onclick=()=>adjustPower(power-1)
$('#raise').onclick=()=>adjustPower(power+1)
$('#power').onchange=e=>{adjustPower(Number(e.target.value));e.target.blur()}
$('#weapon').onclick=switchWeapon
$('#autoFire').onclick=cycleAuto
window.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]'))return
 if(e.ctrlKey||e.altKey||e.metaKey||!/^Key[KLS]$/.test(e.code))return
 e.preventDefault()
 if(e.repeat)return
 if(e.code==='KeyK')adjustPower(power%maxPower+1)
 else if(e.code==='KeyS')void switchWeapon()
 else press(e.code[3])
})
window.addEventListener('keyup',e=>{if(/^KeyL$/.test(e.code))release(e.code[3])})
function releaseManual(){
 for(const k of [...held.keys()])if(k!=='L'||!autoMode)release(k,true)
}
window.addEventListener('blur',releaseManual)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){releaseManual();if(!autoMode)pauseOffline();team?.away?.()}
 backgroundMode()
})
document.addEventListener('freeze',()=>{suspendControls()})
document.addEventListener('resume',()=>{backgroundMode();void verifyActive()})
window.addEventListener('pagehide',()=>{
 leaving=true
 try{localStorage.setItem('ucg-machine-exit',crypto.randomUUID())}catch{}
 if(parked){discard();return}
 if(!stopped&&owned)void settle('',true)
 else releasing()
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
$('#deposit').onclick=deposit
$('#refund').onclick=()=>{if(!busy)void settle('',false,true)}
$('#resume').onclick=resume
$('#exit').onclick=()=>{
 if(parked&&!parked.resuming)discard('机台已释放，浏览币已退回。')
 else if(!busy)void settle()
}
$('#again').onclick=()=>location.reload()
// The device lock covers manual play only, including load errors.
let soloGuard=null,soloToken
async function withSoloSession(run){
 const gate=window.cabinet.offline
 if(!gate?.startSolo)return run()
 say('正在进入单机…')
 const info=await gate.startSolo()
 soloToken=info.token
 let until=Date.now()+70000,pinging=false,next=Date.now()+15000
 async function heartbeat(){
   if(pinging||Date.now()<next||!until||leaving)return
   next=Date.now()+15000
   pinging=true
   try{
     const r=await gate({op:'soloPing',token:info.token})
     until=r.active?Date.now()+70000:0
   }catch{next=Date.now()+3500}
   finally{pinging=false}
 }
 soloGuard=()=>{
   if(Date.now()>=until)return true
   if(Date.now()>=next)void heartbeat()
   return false
 }
 const pulse=setInterval(heartbeat,15000)
 try{
   if(leaving)return
   await run()
 }finally{
   clearInterval(pulse)
   soloGuard=null;soloToken=undefined
   if(!localStorage.getItem(journal)){
     try{await gate.endSolo()}
     catch{say('单机退出待核对，回到选座页后自动重试。')}
   }
 }
}

async function init(){
 await window.cabinet.offline?.recovery
 await verify()
 if(!navigator.locks)throw Error('浏览器不支持钱包锁，请使用新版 Edge 或 Chrome。')
 await navigator.locks.request(id+'-session',{ifAvailable:true},async lock=>{
  if(!lock){window.cabinet.machine.cancel();finish('机台已在另一页运行','请先在原标签页退出或释放机台，再重新进入。');say('当前页面不会投币或退币。');return}
  const recovered=await returnMachine(id)
  await withSoloSession(async()=>{
  owned=true;render()
  if(recovered!==undefined)say('已恢复上次交易，退回 '+recovered+' 币。')
  status('正在加载')
  frame=await window.cabinet.machine.mount()
  if(stopped||closing||leaving){frame.remove();return}
  timer=setInterval(tick,110)
  await departure
  })
 })
}
enableTouch({down:()=>press('L'),up:()=>release('L'),stop:suspendControls,steer:(k,on)=>on?press(k):release(k,true)})
init().catch(e=>{window.cabinet.machine?.cancel();finish('暂时无法启动',e.message);say('请保留浏览器数据后重试。')})




