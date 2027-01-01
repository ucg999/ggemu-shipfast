import {browserLock,readBrowser,writeBrowser} from '/shared/jzcf-wallet-journal.js'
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

const phases={waiting:'等待空位',paused:'单机中，已暂停匹配',manual:'单机前已结算',playing:'参战中',finished:'已离场',expired:'等待超时',interrupted:'场次中断',cancelled:'已撤回',conflict:'已有其他报名'}
function weaponLabel(p){
 const label=n=>n===1?'武器Ⅱ':'武器Ⅰ'
 if(p.weapon!==-1)return label(p.weapon)
 return '随机武器'+(p.state?.assignedWeapon!=null?' → '+label(p.state.assignedWeapon):'')
}
const describe=p=>(p.seat===-1?'随机'+(p.state?.assigned!=null?' → '+(p.state.assigned+1)+'P':''):(p.seat+1)+'P')+' · 带入 '+p.limit+' 币 · 炮值 '+p.power+
  ' · '+weaponLabel(p)+(p.minutes?' · '+p.minutes+' 分钟':' · 时长不限')+(p.target?' · 达 '+p.target+' 币退出':'')
export function ledger(owner,send){
 const key='dcity-offline-v1:'+owner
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
       const {seat,limit,power,weapon,minutes,target,nickname}=p
       plan={seat,limit,power,weapon:weapon??0,minutes,target,nickname}
     }
     if(op==='enroll'||op==='resume'){
       if(op==='enroll'&&localStorage.getItem(session))throw Error('单机结束后再报名')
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
     let state=await send(p.state?{id:p.id,op:op==='cancel'?'cancel':'status'}:{...p,op:'enroll'})
     if(op==='cancel'&&!p.state&&state.phase==='waiting')state=await send({op,id:p.id})
     if(state.limit!==p.limit||state.seat!==p.seat||state.power!==p.power||(state.weapon??0)!==(p.weapon??0)||!Object.hasOwn(phases,state.phase))throw Error('请核对报名记录')
     p.state=state
     if(state.phase==='manual')p.restore=true
     save(p)
     if(!['waiting','playing','paused'].includes(state.phase)){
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
 // Only the tab holding the machine lock may begin or restore a solo session.
 async function endSolo(){
   const token=localStorage.getItem(session)
   if(!token)return
   await send({op:'soloEnd',token})
   let p=await transact('status')
   if(p?.restore&&p.paid)p=await transact('resume',null,p.id)
   if(localStorage.getItem(session)===token)localStorage.removeItem(session)
   if(p?.restore)return '离线设置已保留，请回选座页核对带入金额和余额。'
   if(p?.state?.phase==='waiting')return '离线匹配已恢复，预留 '+(p.limit+p.state.won-p.state.spent)+' 币。'
   if(p?.state?.phase==='playing')return '已恢复离线参战。'
 }
 async function startSolo(){
   if(localStorage.getItem(session))await endSolo()
   const p=await transact('status')
   const token=crypto.randomUUID()
   localStorage.setItem(session,token)
   try{
     await send({op:'soloStart',token,id:p?.id})
     const updated=await transact('status')
     if(updated?.state?.phase==='manual'&&!updated.paid)throw Error('钱包空间不足，请先领取离线余币')
     return {token,phase:updated?.state?.phase,returned:updated?.returned}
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
 const key='dcity-offline-close-v1:'+owner
 async function close(data){
   const raw=JSON.stringify(data)
   try{localStorage.setItem(key,raw)}catch{}
   const result=await request(data)
   if(localStorage.getItem(key)===raw)localStorage.removeItem(key)
   return result
 }
 return async data=>{
   if(data.op==='close')return close(data)
   if(['take','status','cancel','enroll','soloStart'].includes(data.op)){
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
 box.id='offlineBox'
 box.innerHTML=`<div class="ofTop"><h2>离线参战</h2><button type="button" id="ofClose" aria-label="关闭">×</button></div>
 <div class="ofInfo" role="status"></div>
 <form id="ofForm">
 <div class="ofGrid">
 <label>指定座位<select name="seat"><option value="-1">随机</option><option value="0">1P</option><option value="1">2P</option><option value="2">3P</option><option value="3">4P</option></select></label>
 <label>带入币（最多 50 万）<input required name="limit" inputmode="numeric" type="number" min="1" max="500000" value="1000"></label>
 <label>每炮消耗<input required name="power" inputmode="numeric" type="number" min="1" max="1000" value="10"></label>
 <label>武器<select name="weapon"><option value="0">武器Ⅰ</option><option value="1">武器Ⅱ</option><option value="-1">随机</option></select></label>
 <div><label for="ofMinutes">时长（分钟）</label>
 <div class="ofTime"><input id="ofMinutes" name="minutes" inputmode="numeric" type="number" min="1" max="180" placeholder="—">
 <button id="ofUnlimited" type="button" aria-pressed="false" aria-label="时长不限">不限</button></div></div>
 <label>目标余额（币）<input name="target" inputmode="numeric" type="number" min="1" placeholder="不限"></label>
 <div id="ofBalance"></div>
 </div>
 <p>入场一次投入全部带入币，余额不足一炮时用余币发射。达到目标、用完币或到时即退出。手动单机时暂停匹配，已参战则先结算退币，退出单机后按原设置恢复。</p>
 <button id="ofSubmit">预留并报名</button>
 </form>
 <div class="ofActions"><button id="ofRefresh">刷新战况</button><button id="ofCancel">撤回报名</button></div>
 <button id="ofRetry" hidden>按原设置恢复报名</button>
 <p class="ofFine">随机座位只选空位，随机武器每场抽一次。24 小时未匹配自动取消。用原账号在本浏览器重进选座页领回余分和奖励。请保留浏览器数据。</p>`
 document.body.append(box)
 const $=s=>box.querySelector(s),form=$('form'),info=$('.ofInfo')
 const minutes=$('#ofMinutes'),unlimited=$('#ofUnlimited')
 let savedMinutes=minutes.value||'10'
 function updateTime(){
   const free=minutes.value===''&&!minutes.validity.badInput
   unlimited.setAttribute('aria-pressed',String(free))
   if(!free&&minutes.validity.valid)savedMinutes=minutes.value
 }
 minutes.oninput=updateTime
 unlimited.onclick=()=>{
   minutes.value=unlimited.getAttribute('aria-pressed')==='true'?savedMinutes:''
   updateTime()
 }
 updateTime()
 let busy=false,shown='',timer
 function paint(p){
   const current=p&&!p.paid,phase=p?.state?.phase
   const retry=!!(p?.paid&&p.restore&&!wallet.hasSession())
   $('#ofRetry').hidden=!retry||p.limit>500000
   if(retry){
     for(const k of ['seat','limit','power','weapon','minutes','target']){
       form.elements.namedItem(k).value=String((k==='minutes'||k==='target')&&!p[k]?'':p[k]??0)
     }
     updateTime()
   }
   shown=p?.id||''
   let status=phase==='waiting'&&p.state.rounds?'等待下一场':phases[phase]
   if(phase==='finished'){
     const cash=p.limit+p.state.won-p.state.spent
     if(p.target&&cash>=p.target)status='已达到目标余额'
     else if(!cash)status='带入币已用完'
     else if(p.minutes&&p.state.remainingMs===0)status='参战时长已到'
   }
   open.textContent=retry?'离线 · 待恢复':current?'离线 · '+(status||'待核对'):'离线参战'
   $('.ofActions').hidden=!current
   $('#ofCancel').hidden=phase&&!['waiting','paused'].includes(phase)
   form.hidden=!!current
   $('#ofBalance').textContent='可用 '+readBrowser()+' 币'
   if(!p){info.textContent='设好条件后可以直接关闭页面。';return}
   const state=p.state
   const last=state?.last,seconds=Math.ceil((state?.remainingMs||0)/1000)
   info.textContent=(state?.name?state.name+' · ':'')+describe(p)+'\n'+(state?status+' · 累计消耗 '+state.spent+' · 奖励 '+state.won+
     ' · '+(p.paid?'已退 ':'余分 ')+(p.limit+state.won-state.spent):'待确认，请刷新战况')+
     (last?'\n第 '+state.rounds+' 场已结算 · '+(last.seat+1)+'P · 净收益 '+(last.won-last.spent)+' · 余 '+last.cash+' 币\n本次报名累计上榜 '+state.rankGain+' 币':'')+
     (current&&p.minutes&&state?'\n剩余参战时间 '+Math.floor(seconds/60)+' 分 '+seconds%60+' 秒':'')+
     (current&&p.returned!=null?'\n已退 '+p.returned+' 币，钱包腾出空间后再领剩余部分。':'')+
     (phase==='waiting'&&!last?'\n已报名，可以离开。进入单机将暂停匹配。':'')+
     (phase==='paused'?'\n保留预留币，退出单机后继续匹配。':'')+
     (retry?(p.limit>500000?'\n请把带入金额改为 50 万以内再报名。':'\n原报名需 '+p.limit+' 币。余额足够时可恢复，也可修改设置后重新报名。'):'')
 }
 async function sync(op='status',plan){
   if(busy)return
   busy=true
   for(const b of box.querySelectorAll('button:not(#ofClose)'))b.disabled=true
   try{
     const p=await transact(op,plan,['cancel','resume'].includes(op)?shown:null)
     paint(p)
     if(p?.paid&&op==='cancel')open.textContent='离线 · 已退 '+(p.limit+p.state.won-p.state.spent)
   }catch(e){paint(load());info.textContent=e.message+'，请刷新战况重试。'}
   finally{
     busy=false
     for(const b of box.querySelectorAll('button'))b.disabled=false
   }
 }
 form.onsubmit=e=>{
   e.preventDefault()
   const plan=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,k==='nickname'?v.trim():Number(v)]))
   if(!Number.isSafeInteger(plan.target)||plan.power>plan.limit||plan.target&&plan.target<=plan.limit){
     info.textContent='炮值不能超过带入币，目标余额须高于带入币。';return
   }
   void sync('enroll',plan)
 }
 $('#ofClose').onclick=()=>box.close()
 $('#ofRetry').onclick=()=>sync('resume')
 $('#ofRefresh').onclick=()=>sync()
 $('#ofCancel').onclick=()=>sync('cancel')
 open.onclick=()=>{
   form.elements.namedItem('seat').value='-1'
   box.showModal();void sync()
   clearInterval(timer)
   timer=setInterval(()=>{if(!document.hidden&&load()&&!load().paid)void sync()},3000)
 }
 box.onclose=()=>clearInterval(timer)
 open.hidden=false
 paint(load())
 send.startSolo=wallet.startSolo
 send.endSolo=wallet.endSolo
 if(wallet.hasSession()){
   send.recovery=navigator.locks.request('dcity-session',{ifAvailable:true},async lock=>{
     if(lock&&wallet.hasSession()){
       const {returnMachine}=await import('/shared/machine-return.js?v=dcity1')
       await returnMachine('dcity')
       await wallet.endSolo()
     }
     await sync()
   }).catch(()=>{info.textContent='单机退出待核对，请重进选座页重试。'})
 }else if(load()&&!load().paid)void sync()
 return send
}

