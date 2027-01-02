import {browserLock,readBrowser,writeBrowser} from '/shared/jzcf-wallet-journal.js'
const fishGame=typeof location!=='undefined'&&location.pathname.startsWith('/api/ylwq/')
const gameId=fishGame?'ylwq':'dcity'
function transport(owner){
 return async data=>{
   const r=await fetch('./offline',{method:'POST',headers:{'Content-Type':'application/json'},
     credentials:'same-origin',cache:'no-store',keepalive:true,signal:AbortSignal.timeout(5500),
     body:JSON.stringify({...data,owner})})
   const result=await r.json()
   if(!r.ok)throw Error(result.error||'请稍后重试')
   return result
 }
}

const phases={waiting:'等待空位',paused:'等待匹配',manual:'旧版报名已结算',playing:'参战中',finished:'已离场',expired:'等待超时',interrupted:'场次中断',cancelled:'已取消参战',conflict:'已有其他报名'}
const active=state=>['waiting','playing','paused'].includes(state?.phase)
const editable=['seat','power','weapon','speed','target']
const cashOf=s=>s.limit+s.won-s.spent
const coins=n=>n.toLocaleString('zh-CN')+' 币'
function checkState(s,limit,revision=0){
 if(s.limit!==limit||!Object.hasOwn(phases,s.phase)||!Number.isSafeInteger(s.revision??0)||(s.revision??0)<revision||
    ![s.spent,s.won,cashOf(s)].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('请核对报名记录')
}
export function ledger(owner,send){
 const key=gameId+'-offline-v1:'+owner
 const session=key+':solo'
 const load=()=>JSON.parse(localStorage.getItem(key)||'null')
 const save=p=>localStorage.setItem(key,JSON.stringify(p))
 // A short, synchronous before/after record protects both sides of the local
 // coin transfer. No server response can credit a browser without a receipt.
 function apply(p){
   const {before,after,kind}=p.pending
   if(readBrowser()===before)writeBrowser(after)
   if(readBrowser()!==after)throw Error('浏览币已变化，请保留记录核对')
   delete p.pending
   if(kind==='refund')p.returned=(p.returned||0)+after-before
   p.paid=kind==='refund'&&p.returned===p.limit+p.state.won-p.state.spent
   save(p)
 }
 async function transact(op,plan,expected){
   return navigator.locks.request(key,async()=>{
     let p=load()
     if(p?.pending)await browserLock(()=>apply(p))
     if(expected&&expected!==p?.id)throw Error('报名已变化，请重新打开设置')
     if(op==='resume'){
       if(!p?.paid||p.state?.phase!=='manual'||!p.restore)return p
       const {seat,limit,power,weapon,speed,target,nickname}=p
       plan={seat,limit,power,weapon:weapon??0,speed:speed??0,minutes:0,target,nickname}
     }
     if(op==='enroll'||op==='resume'){
       if(p&&!p.paid)throw Error('请先查询上次报名')
       if(plan.limit>500000){
         if(op==='resume')return p
         throw Error('每次最多带入 500000 币')
       }
       await browserLock(()=>{
         const before=readBrowser()
         if(op==='resume'&&before<plan.limit)return
         if(!Number.isSafeInteger(plan.limit)||plan.limit<1||before<plan.limit)throw Error('浏览币不足，请减少带入金额')
         p={...plan,id:crypto.randomUUID(),pending:{kind:'reserve',before,after:before-plan.limit}}
         save(p);apply(p)
       })
     }
     if(!p||p.paid)return p
     // Repeat a lost enrollment acknowledgement with the same ticket.
     const action=['update','cancel'].includes(op)?op:'status'
     let state=await send(p.state?{...plan,id:p.id,op:action}:{...p,op:'enroll'})
     if(op==='cancel'&&!p.state&&active(state))state=await send({op,id:p.id})
     const revision=p.state?.revision||0
     checkState(state,p.limit,revision)
     // A lost update reply or a second browser may have changed the plan.
     // The original reservation and refund journal always stay local.
     if(state.revision>revision){
       for(const k of editable)p[k]=state[k]
     }else if(editable.some(k=>(state[k]??0)!==(p[k]??0)))throw Error('请核对报名记录')
     p.minutes=0
     p.state=state
     if(state.phase==='manual')p.restore=true
     save(p)
     if(!active(state)){
       const cash=p.limit+state.won-state.spent
       if(!Number.isSafeInteger(cash)||cash<0)throw Error('余分异常')
       await browserLock(()=>{
         const before=readBrowser()
         const left=cash-(p.returned||0)
         if(left<0)throw Error('请核对退币记录')
         p.pending={kind:'refund',before,after:Math.min(9999999,before+left)}
         save(p);apply(p)
       })
     }
     return p
   })
 }
 // Offline reservations and refunds have their own journal. Manual sessions
 // must never cancel a lease, re-enroll or move the reserved coins.
 async function endSolo(){
   const token=localStorage.getItem(session)
   if(!token)return
   await send({op:'soloEnd',token})
   if(localStorage.getItem(session)===token)localStorage.removeItem(session)
 }
 async function startSolo(){
   if(localStorage.getItem(session))await endSolo()
   const token=crypto.randomUUID()
   localStorage.setItem(session,token)
   try{
     await send({op:'soloStart',token})
     return {token}
   }catch(e){
     try{await endSolo()}catch{}
     throw e
   }
 }
 return {load,transact,startSolo,endSolo,hasSession:()=>!!localStorage.getItem(session)}
}

// Keep the last complete room snapshot if a browser closes before keepalive
// delivery. Replaying a closed room cannot affect a new seat lease.
export function roomTransport(owner,request){
 const key=gameId+'-offline-close-v1:'+owner
 async function close(data){
   const raw=JSON.stringify(data)
   try{localStorage.setItem(key,raw)}catch{}
   const result=await request(data)
   if(localStorage.getItem(key)===raw)localStorage.removeItem(key)
   return result
 }
 return async data=>{
   if(data.op==='close')return close(data)
   if(['take','current','status','update','cancel','enroll'].includes(data.op)){
     const raw=localStorage.getItem(key)
     if(raw){
       const previous=JSON.parse(raw)
       await request(previous)
       if(localStorage.getItem(key)===raw)localStorage.removeItem(key)
     }
   }
   return request(data)
 }
}
export function setupOffline(owner){
 const send=roomTransport(owner,transport(owner)),wallet=ledger(owner,send),{load,transact}=wallet
 const open=document.querySelector('#offline'),box=document.createElement('dialog')
 const title=document.createElement('strong'),report=document.createElement('small')
 open.replaceChildren(title,report)
 open.setAttribute('aria-haspopup','dialog')
 open.setAttribute('aria-controls','offlineBox')
 const net=n=>(n>0?'+':'')+coins(n)
 function brief(s){
   if(!s)return fishGame?'有玩家投币开局且有空位时加入':'离开页面也能自动打怪'
   const last=s.last?'上场 '+net(s.last.won-s.last.spent)+' · ':''
   const current=s.cancelling?'结算中':s.phase==='playing'?(fishGame?'捕鱼中':'打怪中'):s.phase==='waiting'?(fishGame?'等待玩家开局':'等待入场'):'已结算'
   return current+' · '+last+'累计 '+net(s.won-s.spent)
 }
 box.id='offlineBox'
 box.innerHTML=`<div class="ofTop"><h2>离线参战</h2><button type="button" id="ofClose" aria-label="关闭">×</button></div>
 <div class="ofInfo" role="status"></div>
 <div id="ofNotice" role="status" hidden></div>
 <form id="ofForm">
 <div class="ofGrid">
 <label>指定座位<select name="seat"><option value="-1">随机</option><option value="0">1P</option><option value="1">2P</option><option value="2">3P</option><option value="3">4P</option></select></label>
 <label><span id="ofLimitLabel">带入币（最多 50 万）</span><input required name="limit" inputmode="numeric" type="number" min="1" max="500000" value="1000"></label>
 <label>每炮消耗<input required name="power" inputmode="numeric" type="number" min="1" max="1000" value="10"></label>
 <label>武器<select name="weapon"><option value="-1">随机</option><option value="0">武器Ⅰ</option><option value="1">武器Ⅱ</option></select></label>
 <label>射速<select name="speed"><option value="2">混射（随机）</option><option value="0">普通（长按）</option><option value="1">高速 3×</option><option value="3">超高速 10×</option></select></label>
 <label>目标余额（币）<input name="target" inputmode="numeric" type="number" min="1" placeholder="不限"></label>
 <div id="ofBalance"></div>
 </div>
 <p id="ofHint"></p>
 </form>
 <div class="ofActions"><button type="submit" form="ofForm" id="ofSubmit">预留并报名</button><button id="ofCancel" hidden>取消参战</button><button id="ofNew" hidden>重新报名</button></div>
 <button id="ofRefresh">刷新战况</button>
 <button id="ofRetry" hidden>按原设置恢复报名</button>
 <details><summary>参战和退币规则</summary>
 <p class="ofFine">入场一次投入全部预留币。余币不足一炮时用余币发射。达到目标余额或用完币时自动退出。在线和离线可以同时玩，分开计时和结算。随机座位只选空位${fishGame?'':'，随机武器每场抽一次'}。${fishGame?'离线入场后自动瞄准并发炮。':'混射每 2～5 秒随机切换射速。'}等待和参战均不限时，房主离开后自动等待下一场。请保留浏览器数据，用原账号在报名浏览器重进选座页领回余币。</p></details>`
 document.body.append(box)
 const $=s=>box.querySelector(s),form=$('form'),info=$('.ofInfo')
 if(fishGame){
   const {seat,weapon,power}=form.elements
   seat.add(new Option('5P','4'));seat.add(new Option('6P','5'))
   power.max='99'
   form.elements.speed.closest('label').replaceWith(Object.assign(document.createElement('input'),{type:'hidden',name:'speed',value:'0'}))
   weapon.options[1].defaultSelected=true
   weapon.value='0';weapon.closest('label').hidden=true
 }
 const notice=$('#ofNotice'),submit=$('#ofSubmit'),cancel=$('#ofCancel'),limit=form.elements.namedItem('limit')
 let shown=null,revision=0,dirty=false,busy=false,polling=null,reset=true
 form.oninput=()=>{dirty=true;message()}
 function message(text=''){
   notice.textContent=text;notice.hidden=!text
 }
 function paint(p){
   const s=p?.state,phase=s?.phase,live=active(s),editing=live&&!s.cancelling
   const retry=!!(p?.paid&&p.restore)
   const id=editing||retry?p.id:null
   const previous=shown
   // A background settlement must never turn an update click into a new debit.
   if(reset||live)$('#ofNew').hidden=true
   else if(box.open&&active(previous?.state)&&s&&(p.paid||p.remote))$('#ofNew').hidden=false
   shown=p
   if(reset||id!==(form.dataset.ticket||null)||(!dirty&&revision!==(s?.revision||0))){
     form.dataset.ticket=id||''
     form.reset()
     if(id)for(const k of ['limit',...editable]){
       form.elements.namedItem(k).value=String(k==='target'&&!p[k]?'':p[k]??0)
     }
     revision=s?.revision||0
     dirty=false;reset=false
   }
   if(previous?.id!==p?.id||!editing||!dirty)message()
   if(editing&&revision!==(s.revision||0))message('其他页面已更新设置，请关闭面板后重新打开。')
   const pending=p&&!p.paid&&!p.remote&&!live
   const cash=s?cashOf(s):0
   open.dataset.active=String(live)
   title.textContent=live?(s.cancelling?'正在结算':fishGame&&phase!=='playing'?'已报名，等待入场':'你已参战中')+'（剩余 '+coins(cash)+'）':
     pending?'离线参战 · 待核对':retry?'离线参战 · 待恢复':'离线参战'
   if(live&&open.closest('#stage'))title.textContent=(s.cancelling?'结算中':fishGame&&phase!=='playing'?'等待入场':'离线参战')+' · '+coins(cash)
   report.textContent=p&&!s?'点击核对报名':(s?'离线战报 · ':'')+brief(s)
   open.title=title.textContent+' · '+report.textContent
   $('#ofRetry').hidden=!retry||p.limit>500000
   cancel.hidden=!editing
   form.hidden=submit.hidden=!!pending||!!s?.cancelling||!$('#ofNew').hidden
   submit.textContent=editing?'更新设置':'预留并报名'
   limit.readOnly=editing
   $('#ofLimitLabel').textContent=editing?'已预留（币）':'带入币（最多 50 万）'
   $('#ofBalance').textContent='本机钱包可用 '+coins(readBrowser())
   $('#ofHint').textContent=editing?(phase==='playing'?'座位下场生效，其他设置同步到本场。':'设置将在入场时生效。')+
     '更新不扣币。改带入金额请先取消。':
     fishGame?'报名只预留币。其他玩家投币开局且有空位时才加入，房主退出后结算并等待下一场。':'不限时，可关闭页面或同时在线玩。达到目标或用完币自动退出，随时可取消。'
   if(!p){info.textContent='离线战报 · 暂无参战记录\n有其他玩家开局且有空位时，系统会自动入场'+(fishGame?'捕鱼。':'打怪。');return}
   if(!s){info.textContent='正在确认报名，请刷新战况。';return}
   let status=phases[phase]
   if(phase==='waiting')status=s.rounds?'等待下一场':'等待入场'
   if(phase==='playing')status=s.cancelling?'正在停炮结算':(fishGame?'正在捕鱼 · ':'正在打怪 · ')+(s.assigned+1)+'P'+(fishGame?'':' · '+(s.assignedWeapon===1?'武器Ⅱ':'武器Ⅰ'))
   if(phase==='finished'){
     if(p.target&&cash>=p.target)status='已达到目标余额'
     else if(!cash)status='带入币已用完'
   }
   const lines=[status+' · '+(p.paid?'已退回 ':live?'剩余 ':'结算 ')+coins(cash)]
   lines.push('离线战报 · 累计净收益 '+net(s.won-s.spent))
   lines.push('消耗 '+s.spent+' · 奖励 '+s.won+' · 上榜 '+s.rankGain)
   if(s.last)lines.push('第 '+s.rounds+' 场已结算 · '+(s.last.seat+1)+'P · 净收益 '+(s.last.won-s.last.spent)+' 币')
   if(editing)lines.push('不限时 · '+(p.target?'达到 '+coins(p.target)+' 或用完币退出':'用完币退出')+' · 可手动取消')
   if(phase==='waiting')lines.push(fishGame?'正在等其他玩家投币开局，有空位才加入。等待期间不发炮。':'匹配到其他玩家的空位后自动入场。')
   if(s.cancelling)lines.push('正在核对最后一炮的奖励，请稍候。')
   if(p.remote)lines.push('退币记录请在原报名浏览器查看。')
   if(pending&&p.returned!=null)lines.push('已退回 '+coins(p.returned)+'，钱包腾出空间后再领剩余部分。')
   if(retry)lines.push(p.limit>500000?'请把带入金额改为 50 万以内再报名。':'可按原设置恢复，也可修改设置后重新报名。')
   info.textContent=lines.join('\n')
 }
 async function request(op,plan,ticket){
   // A browser without the original receipt can manage the account's seat,
   // but never saves that seat to its own ledger or credits its wallet.
   const local=load()
   if(ticket?.remote&&active(ticket.state)&&(!local||local.paid)&&op!=='enroll'){
     const state=await send({...plan,op,id:ticket.id})
     checkState(state,ticket.limit,ticket.state.revision||0)
     return {...state,id:ticket.id,state,remote:true}
   }
   if(ticket?.remote&&op!=='status'&&op!=='enroll')throw Error('报名已变化，请重新打开面板')
   const p=await transact(op,plan,['update','cancel','resume'].includes(op)?ticket?.id:null)
   if((!p||p.paid)&&(op==='status'||p?.state?.phase==='conflict')){
     const {order,recent}=await send({op:'current'})
     if(order){
       checkState(order,order.limit)
       return {...order,state:order,remote:true}
     }
     if(recent&&recent.id!==p?.id&&!p?.restore){
       checkState(recent,recent.limit)
       return {...recent,state:recent,remote:true}
     }
     if(ticket?.remote&&!active(ticket.state)&&!p)return ticket
   }
   return p
 }
 async function sync(op='status',plan){
   if(busy)return
   if(op==='status'&&polling)return
   const ticket=shown
   if(op!=='status'){
     busy=true
     for(const el of box.querySelectorAll('button:not(#ofClose),input,select'))el.disabled=true
   }
   try{
     if(polling)await polling.catch(()=>{})
     if(op==='enroll'&&active(shown?.state))throw Error('已有参战记录，请直接更新设置')
     const task=request(op,plan,ticket)
     if(op==='status')polling=task
     const p=await task
     if(op==='update'||op==='enroll'||op==='resume')reset=true
     paint(p)
     if(op==='update'&&active(p?.state)&&!p.state.cancelling)message('设置已更新，未重复扣币。')
   }catch(e){
     if(!ticket?.remote)paint(load())
     message(e.message+' 请刷新战况重试。')
   }finally{
     if(op==='status')polling=null
     else{
       busy=false
       for(const el of box.querySelectorAll('button,input,select'))el.disabled=false
     }
   }
 }
 form.onsubmit=e=>{
   e.preventDefault()
   if(busy||form.hidden)return
   const plan=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,Number(v)]))
   if(fishGame)plan.speed=0
   plan.minutes=0
   if(!Number.isSafeInteger(plan.target)||plan.power>plan.limit||plan.target&&plan.target<=plan.limit){
     message('炮值不能超过带入币，目标余额须高于带入币。');return
   }
   if(active(shown?.state))void sync('update',{...plan,revision})
   else void sync('enroll',plan)
 }
 $('#ofClose').onclick=()=>box.close()
 $('#ofNew').onclick=()=>{reset=true;paint(shown)}
 $('#ofRetry').onclick=()=>sync('resume')
 $('#ofRefresh').onclick=()=>sync()
 cancel.onclick=()=>{
   if(confirm('确定取消离线参战？结算后的余币将退回原报名浏览器。'))void sync('cancel')
 }
 open.onclick=()=>{
   reset=true;message();paint(shown)
   box.showModal();box.scrollTop=0;void sync()
 }
 send.enterGame=()=>{
   document.querySelector('#stage').append(open)
   open.classList.add('showReport')
   setTimeout(()=>open.classList.remove('showReport'),6500)
   paint(shown);refresh()
 }
 open.hidden=false
 paint(load())
 if(location.hash==='#offline')open.click()
 const refresh=()=>{if(open.isConnected&&!document.hidden)void sync()}
 const changed=e=>{if(e.key===gameId+'-offline-v1:'+owner)refresh()}
 window.addEventListener('storage',changed)
 window.addEventListener('online',refresh)
 document.addEventListener('visibilitychange',refresh)
 let nextRefresh=0
 const timer=setInterval(()=>{
   if(!open.isConnected){
     clearInterval(timer)
     window.removeEventListener('storage',changed)
     window.removeEventListener('online',refresh)
     document.removeEventListener('visibilitychange',refresh)
   }else if((active(shown?.state)||shown&&!shown.paid&&!shown.remote)&&
      (box.open||shown?.state?.cancelling||Date.now()>=nextRefresh)){
     nextRefresh=Date.now()+9000
     refresh()
   }
 },3000)
 send.startSolo=wallet.startSolo
 send.endSolo=wallet.endSolo
 if(wallet.hasSession()){
   send.recovery=navigator.locks.request(gameId+'-session',{ifAvailable:true},async lock=>{
     if(lock&&wallet.hasSession()){
       const {returnMachine}=await import('/shared/machine-return.js?v=dcity1')
       await returnMachine(gameId)
       await wallet.endSolo()
     }
     await sync()
   }).catch(()=>{info.textContent='单机退出待核对，请重进选座页重试。'})
 }else void sync()
 return send
}

