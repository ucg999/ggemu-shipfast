(() => {
  const by = id => document.getElementById(id)
  const params = new URLSearchParams(location.search)
  const practice = params.has('hammer') || params.has('pan') || params.has('boss')
  const endpoint = '/api/kitchen-rankings'
  const game = 'coin-kitchen', prefix = 'kitchen-pending-v1:', balanceKey = 'game-adventure-coin-balance'
  const access = window.UcgMemberAccess
  const panel = by('ranking')
  let ready = false, run = null, busy = false, toastTimer, failed = false
  const balance = () => Math.max(0,Math.min(9999999,Math.floor(Number(localStorage.getItem(balanceKey))||0)))
  const lock = (name, fn) => navigator.locks ? navigator.locks.request(name,fn) : Promise.resolve().then(fn)
  function show(text) {
    const el = by('accountTip')
    el.hidden = false
    el.textContent = text
    clearTimeout(toastTimer)
    toastTimer = setTimeout(()=>el.hidden=true,2600)
  }
  function render() {
    const member=access.member
    by('balance').textContent=practice?'练习':ready?balance()+'币':'连接中'
    by('identity').textContent=practice?'练习模式 · 不计榜不发币':!ready?'账号未连接':member?
      (member.displayName||member.username)+' · '+balance()+' 浏览币':'游客 · 剩余 '+UcgCoinTrial.remaining(game)+' 局'
    by('loginKitchen').hidden=!!member||practice
    by('retryKitchen').hidden=ready&&!failed
  }
  async function refresh() {
    try { await access.check(true);ready=true;render();await flush() }
    catch { ready=false;render();show('账号连接失败，请点榜单重试') }
  }
  function begin(){
    if(practice||run)return true
    if(!ready){show('正在连接账号，请稍后再试');void refresh();return false}
    if(!UcgCoinTrial.consume(game))return false
    run={id:crypto.randomUUID(),member:access.member?.id||'',paid:0}
    render()
    if(run.member)enqueue('start',0,0,0)
    else show('游客试玩 · 剩余 '+UcgCoinTrial.remaining(game)+' 局，登录后可上榜赚币')
    return true
  }
  function enqueue(action,cuts,bosses,ms,coins=0){
    if(!run?.member)return
    const key=prefix+run.id
    try{
      const state=JSON.parse(localStorage.getItem(key)||'null')||{paid:run.paid,tasks:[]}
      state.tasks.push({id:run.id,member:run.member,action,cuts,bosses,coins,ms:Math.round(ms)})
      localStorage.setItem(key,JSON.stringify(state))
      void flush()
    }catch{show('浏览器记录失败，请检查存储空间')}
  }
  let pool
  function paintPool(data){
    if(pool&&pool.resetAt===data.resetAt&&pool.remaining<data.remaining)return
    pool=data
    const value=data.remaining.toLocaleString('en-US')
    by('poolNum').textContent=data.remaining?value:'已发完'
    by('poolBar').style.width=(100*data.remaining/data.limit)+'%'
    by('screenNote').textContent=params.has('hammer')?'重锤练习 · 点击画面试连锁击飞':practice?'练习模式 · 不计榜不发币':'免费开局 · 周冠军另奖 1,000 会员币'
    by('poolInfo').textContent='BOSS 奖池剩余 '+value+' / 10,000 浏览币 · 周一 03:00 重置，按拾取顺序发放，发完即止。'
  }
  async function updatePool(){
    try{
      const res=await fetch(endpoint,{cache:'no-store'})
      if(res.ok)paintPool((await res.json()).pool)
    }catch{}
  }
  async function credit(key,task,earned){
    await lock('ggemu-browser-coins',()=>{
      if(access.member?.id!==task.member)throw Error('账号已切换')
      const state=JSON.parse(localStorage.getItem(key))
      if(!state||state.paid>=earned)return
      const before=balance()
      const limit=access.member?.isVip?9999999:999999
      if(before>=limit)throw Error('浏览币已达上限')
      const next=Math.min(limit,before+earned-state.paid)
      localStorage.setItem(balanceKey,String(next))
      if(balance()!==next)throw Error('余额写入失败')
      state.paid=earned
      try{localStorage.setItem(key,JSON.stringify(state))}
      catch(e){localStorage.setItem(balanceKey,String(before));throw e}
      if(run?.id===task.id)run.paid=earned
      window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change',{detail:next}))
      show('浏览币 +'+(next-before))
      render()
    })
  }
  function flush(){
    if(busy)return busy
    busy=drain().finally(()=>{busy=false})
    return busy
  }
  async function drain(){

    if(!access.member)return

    try{
      await lock('kitchen-score-sync',async()=>{
        failed=false
        for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
          try{
            for(;;){
              const task=JSON.parse(localStorage.getItem(key)||'null')?.tasks[0]
              if(!task||task.member!==access.member?.id)break
              const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(task),signal:AbortSignal.timeout(9000)})
              const body=await res.json()
              if(!res.ok||!body.ok)throw Error(body.error||'结算失败')
              if(task.action==='pickup'){
                if(!Number.isSafeInteger(body.earned)||body.earned<0||body.earned>task.coins)throw Error('奖励未确认')
                paintPool(body.pool)
                await credit(key,task,body.earned)
                if(body.earned<task.coins&&!body.pool.remaining)show('本周奖池已发完')
              }
              const state=JSON.parse(localStorage.getItem(key))
              state.tasks.shift()
              if(state.tasks.length)localStorage.setItem(key,JSON.stringify(state))
              else localStorage.removeItem(key)
              if(task.action==='finish'&&task.cuts)show('本局 '+task.cuts+' 个 · 榜单已更新')
            }
          }catch(e){failed=true;show('结算待重试 · 请在榜单中重试')}
        }
      })
    }finally{render()}
  }
  let weekly=true,seq=0
  by('weekTab').onclick=()=>{weekly=true;void load()}
  by('allTab').onclick=()=>{weekly=false;void load()}
  by('claimWeekly').onclick=async()=>{
    const btn=by('claimWeekly')
    btn.disabled=true
    try{
      const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'claim',member:access.member?.id})})
      const data=await res.json()
      if(!res.ok)throw Error(data.error||'领取失败')
      btn.textContent='已领取 1,000 会员币'
      await refresh();await load()
    }catch(e){by('previous').textContent=e.message;btn.disabled=false}
  }
  async function load(){
    const version=++seq
    by('weekTab').classList.toggle('selected',weekly)
    by('allTab').classList.toggle('selected',!weekly)
    by('awardInfo').hidden=!weekly
    const list=by('topCuts')
    list.textContent='读取中…'
    try{
      const res=await fetch(endpoint,{cache:'no-store',signal:AbortSignal.timeout(8000)})
      if(!res.ok)throw Error()
      const data=await res.json()
      if(version!==seq)return
      paintPool(data.pool)
      const rankings=weekly?data.weekly:data.rankings,prize=data.prize
      by('previous').textContent=prize.champion?'上周冠军 · '+prize.champion+'　'+prize.score+' 个':'上周暂无冠军'
      const btn=by('claimWeekly')
      btn.hidden=!prize.eligible||practice
      btn.disabled=prize.paid
      btn.textContent=prize.paid?'已领取 1,000 会员币':'领取 1,000 会员币'
      list.replaceChildren()
      for(const [index,row] of rankings.entries()){
        const li=document.createElement('li'),name=document.createElement('span'),score=document.createElement('b')
        name.textContent=(index+1)+'　'+row.name
        score.textContent=row.value+' 个'
        li.append(name,score);list.append(li)
      }
      if(!rankings.length)list.textContent='暂无成绩，完成一局即可上榜'
    }catch{list.textContent='榜单暂时不可用，请刷新';by('retryKitchen').hidden=false}
  }
  by('rankBtn').onclick=async()=>{
    if(running&&!freeze&&!over)pause()
    panel.showModal();render();await flush();await load()
  }
  by('closeKitchen').onclick=()=>panel.close()
  if(params.has('rank'))addEventListener('load',()=>by('rankBtn').click())
  by('loginKitchen').onclick=async()=>{try{await access.login();await refresh();await load()}catch{}}
  by('retryKitchen').onclick=async()=>{await refresh();await load()}
  addEventListener('ucg-member-access-changed',()=>{ready=true;render()})
  addEventListener('ucg-member-logout',()=>{ready=false;void refresh()})
  addEventListener('online',refresh)
  addEventListener('storage',e=>{if(e.key===balanceKey)render()})
  addEventListener('focus',refresh)
  window.kitchenAccount={
    begin,
    empty:()=>!practice&&pool&&pool.remaining===0&&Date.now()<pool.resetAt,
    collect:(cuts,bosses,ms,coins)=>enqueue('pickup',cuts,bosses,ms,coins),
    finish(cuts,bosses,ms,coins){if(run){enqueue('finish',cuts,bosses,ms,coins);run=null}},
  }
  void refresh();void updatePool()
  addEventListener('focus',updatePool)
  setInterval(()=>{if(!document.hidden)void updatePool()},30000)
})()

