import {preparePair} from './seats.js'

// Sample only the arena. The HUD, wallet and player controls are not targets.
export function motion(previous,pixels,width=80,height=45){
 const bins=new Float32Array(10*5)
 if(!previous)return []
 for(let y=3;y<height-5;y++){
   for(let x=1;x<width-1;x++){
     const i=(y*width+x)*4
     const delta=Math.abs(previous[i]-pixels[i])+Math.abs(previous[i+1]-pixels[i+1])+Math.abs(previous[i+2]-pixels[i+2])
     if(delta>85)bins[Math.floor(y/9)*10+Math.floor(x/8)]+=Math.min(2,delta/150)
   }
 }
 return Array.from(bins,(score,i)=>({score,x:(i%10+.5)/10,y:(Math.floor(i/10)+.5)/5})).filter(p=>p.score>6)
}

export function targetAngle(targets,seat,yaw){
 const origin=(seat+.5)/4
 let best=-Infinity,angle=null
 for(const point of targets){
   const dx=(point.x-origin)*16/9,dy=1-point.y
   const aim=Math.atan2(dx,dy)*180/Math.PI
   const score=point.score/(.7+Math.hypot(dx,dy))-.16*Math.abs(aim-yaw)
   if(score>best){best=score;angle=aim}
 }
 return angle
}

export async function teamControls(w,player,progress){
 const api=await preparePair(w,progress)
 const canvas=document.createElement('canvas')
 canvas.width=80;canvas.height=45
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 let prior=null,last=0,scan=0,targets=[],queue=Promise.resolve()
 // The original coin and weapon keys share one selector. Only one native
 // transaction can own that selector at a time, including a player's top-up.
 function enqueue(task){
   const result=queue.then(task)
   queue=result.catch(()=>{})
   return result
 }
 function set(b,turn,fire){
   if(turn!==b.turn){
     if(b.turn)api.input(b.n,b.turn<0?'A':'D',false)
     if(turn)api.input(b.n,turn<0?'A':'D',true)
     b.turn=turn
   }
   if(b.fire!==fire){api.input(b.n,'L',fire);b.fire=fire}
 }
 function pause(){
   last=0;prior=null;targets=[]
   for(const b of records.values())set(b,0,false)
 }
 function watch(){
   try{
     const views=w.document.querySelectorAll('#canvas,#boxedwine-webgl-canvas-0')
     for(const view of views){
       if(view.width!==1280||view.height!==800)continue
       ctx.drawImage(view,0,0,1280,720,0,0,80,45)
       const pixels=ctx.getImageData(0,0,80,45).data
       if(!pixels.some((c,i)=>i%4!==3&&c>48))continue
       targets=motion(prior,pixels);prior=pixels;return
     }
   }catch{/* Some WebGL surfaces do not preserve the previous frame. */}
   targets=[]
 }
 // A seat is funded once. The native cabinet can accept 500000 per credit.
 const nativeCredit=500000
 const records=new Map(),room=crypto.randomUUID()
 const send=window.cabinet.offline
 let polling=false,nextPoll=0,activity=performance.now(),closed=false,online=false
 const label=document.createElement('div')
 const graphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null
 label.className='ofSeats'
 document.querySelector('#stage').append(label)
 function draw(){
   for(const b of records.values()){
     if(!b.ready||b.finished){
       b.badge?.remove();b.badge=null
       b.total?.remove();b.total=null
       continue
     }
     if(b.limit>b.loaded||b.cash>999999){
       if(!b.total){
         b.total=document.createElement('span')
         b.total.className='ofTotal seat'+b.n
         label.append(b.total)
       }
       if(b.total.textContent!==String(b.cash))b.total.textContent=String(b.cash)
     }else if(b.total){b.total.remove();b.total=null}
     if(b.badge)continue
     const badge=document.createElement('div'),name=document.createElement('bdi')
     badge.className='ofPlayer seat'+b.n
     const chars=graphemes?Array.from(graphemes.segment(b.name),part=>part.segment):Array.from(b.name)
     name.textContent=chars.slice(0,4).join('')
     badge.setAttribute('aria-label',b.name+' '+(b.n+1)+'P')
     badge.append(name);label.append(badge);b.badge=badge
   }
 }
 function end(b){
   if(b.finished)return
   set(b,0,false)
   b.finished=true
   draw()
 }
 function hold(b,now){
   set(b,0,false)
   if(b.ready&&!b.finished)b.pausedAt??=now
 }
 function playTime(b,now){
   return b.ready?Math.max(0,Math.floor((b.pausedAt??now)-b.start)):0
 }
 function score(b){
   const {lease,cash,spent,won}=b
   return {lease,cash,spent,won,elapsedMs:playTime(b,performance.now())}
 }
 function report(b,done=false){
   if(!done&&b.sending)return
   b.sending=true
   b.next=performance.now()+2000
   const snapshot={...score(b),done}
   if(done)b.pendingFinal=snapshot
   void send({op:'report',...snapshot}).then(r=>{
     if(done)b.pendingFinal=null
     b.ack=performance.now()
     if(!r.active&&!b.finished)end(b)
   }).catch(e=>console.warn('离线同步失败',e)).finally(()=>{b.sending=false})
 }
 function finish(b,reason){
   if(b.finished)return
   end(b);report(b,true)
 }
 function measure(b,state){
   const raw=state?.meters?.[b.n],cash=state?.seats?.[b.n]
   if(!raw||!b.base)return false
   const m={deposited:raw.deposited-b.base.deposited,spent:raw.spent-b.base.spent,won:raw.won-b.base.won}
   if(m.deposited!==b.loaded||!Number.isSafeInteger(cash)||cash<0||cash>0xffffffff||
     !Number.isSafeInteger(m.spent)||!Number.isSafeInteger(m.won)||m.spent<b.spent||m.won<b.won||
     cash!==b.loaded+m.won-m.spent)return false
   if(m.spent>b.spent)window.cabinet.effect?.('bot')
   b.cash=cash+(b.limit-b.loaded)
   b.spent=m.spent;b.won=m.won
   return true
 }
 function join(plan){
   const n=plan.seat
   if(![0,1,2,3].includes(n)||n===player||records.has(n)||!Number.isSafeInteger(plan.limit)||plan.limit<1)return
   const b={...plan,n,weapon:plan.weapon??0,duration:plan.remainingMs??plan.minutes*60000,loaded:0,yaw:0,turn:0,fire:false,until:0,aim:0,expires:0,cash:plan.limit,spent:0,won:0,ack:performance.now()}
   records.set(n,b)
   supply(b)
 }
 // Native weapon changes use the same selector as coin entry. Serialize both,
 // and leave a temporary special weapon alone until the cabinet restores it.
 async function equip(b){
   if(closed||b.finished)return
   const current=api.settings(b.n).weapon
   if(current<2&&current!==b.weapon){
     await api.action(b.n,0)
     if(closed||b.finished)return
     const actual=api.settings(b.n).weapon
     if(actual<2&&actual!==b.weapon)throw Error('武器切换失败')
   }
   api.set(b.n,Math.min(b.power,b.cash))
 }
 function supply(b){
   if(b.loading||b.finished||b.loaded>=b.limit)return
   set(b,0,false)
   b.loading=true
   void enqueue(async()=>{
     if(b.finished)return
     const n=b.n
     if(closed||document.hidden)return finish(b,'本场暂停')
     const state=w.demonState()
     b.base??={...state.meters[n]}
     if(!measure(b,state))return finish(b,'入场读数异常')
     if(b.duration&&playTime(b,performance.now())>=b.duration)return finish(b,'时间到')
     if(b.target&&b.cash>=b.target)return finish(b,'已达目标')
     // No wallet access here. Only transfer funds already assigned to this seat.
     const credit=Math.min(nativeCredit-state.seats[n],b.limit-b.loaded)
     if(credit<=0)return
     api.set(n,Math.min(b.power,b.cash))
     await api.action(n,credit)
     b.loaded+=credit
     for(let i=0;i<24&&!b.finished&&!closed;i++){
       if(measure(b,w.demonState())){
         await equip(b)
         if(closed||b.finished)return
         if(!b.ready){
           b.ready=true
           b.start=performance.now()
         }
         draw();report(b)
         return
       }
       await new Promise(r=>setTimeout(r,75))
     }
     finish(b,'未确认入场')
   }).catch(e=>{console.warn('离线入场失败',e);finish(b,'入场失败')}).finally(()=>{b.loading=false})
 }
 function poll(now){
   if(polling||now<nextPoll)return
   nextPoll=now+2000
   const free=[0,1,2,3].filter(n=>n!==player&&!records.has(n))
   if(!free.length)return
   polling=true;online=true
   const idle=Math.max(0,Math.min(86400000,Math.round(now-activity)))
   void send({op:'take',room,seat:player,free,idle}).then(r=>{
     if(closed)return
     for(const plan of r.seats)join(plan)
   }).catch(e=>{console.warn('离线匹配失败',e);nextPoll=performance.now()+4500}).finally(()=>polling=false)
 }
 function step(state,now){
   poll(now)
   const elapsed=last?Math.min(240,now-last):0
   last=now
   let watched=false
   for(const b of records.values()){
     if(!b.ready||b.finished||b.loading)continue
     // Native counters can be written on separate frames. Freeze input until
     // the cash and counters agree, without reporting an unverified result.
     if(!measure(b,state)){
       hold(b,now)
       b.invalidSince??=now
       if(now-b.invalidSince>=6000)finish(b,'读数异常')
       continue
     }
     b.invalidSince=null
     if(now-b.ack>8500){
       hold(b,now)
       if(now>=b.next)report(b)
       continue
     }
     if(b.pausedAt!=null){
       b.start+=now-b.pausedAt
       b.pausedAt=null
     }
     // Release the trigger at the first stop condition. Let outstanding shots
     // reach the cabinet counters before returning the balance.
     const reason=b.duration&&playTime(b,now)>=b.duration?'时间到':
       b.target&&b.cash>=b.target?'已达目标':b.cash===0?'已用完':''
     // A last shot can pay out after the balance dips below one shot.
     if(!reason)b.stopping=''
     else if(!b.stopping){set(b,0,false);b.stopping=reason;b.closeAt=now+1200}
     if(b.stopping){
       if(now>=b.closeAt)finish(b,b.stopping)
       continue
     }
     if(b.loaded<b.limit&&state.seats[b.n]<b.power){supply(b);continue}
     if(now>=b.next)report(b)
     if(!watched&&now>=scan){watch();scan=now+320;watched=true}
     try{
       const current=api.settings(b.n)
       if(current.weapon<2&&current.weapon!==b.weapon){
         set(b,0,false);b.loading=true
         void enqueue(()=>equip(b)).catch(()=>finish(b,'武器异常')).finally(()=>{b.loading=false})
         continue
       }
       const stake=Math.min(b.power,b.cash)
       if(current.power!==stake)api.set(b.n,stake)
     }
     catch{finish(b,'炮台异常');continue}
     b.yaw=Math.max(-79,Math.min(79,b.yaw+elapsed*b.turn*.145))
     if(now>b.until){
       b.aim=targetAngle(targets,b.n,b.yaw)??(Math.sin(now/1350+b.n*1.9)*49+(1.5-b.n)*14)
       b.until=now+450+Math.random()*420
       b.expires=now+360+Math.random()*340
     }
     const diff=b.aim-b.yaw
     set(b,Math.abs(diff)>12?Math.sign(diff):0,Math.abs(diff)<28&&now<b.expires)
   }
   draw()
 }
 function away(){
   if(online){online=false;void send({op:'leave',room}).catch(()=>{})}
   for(const b of records.values())if(b.ready&&!b.finished)report(b)
 }
 function finishAll(){
   if(closed)return
   closed=true;pause()
   const results=[]
   for(const b of records.values()){
     if(b.finished){
       if(b.pendingFinal)results.push(b.pendingFinal)
       continue
     }
     try{if(b.ready)measure(b,w.demonState())}catch{}
     results.push({...score(b),done:!!b.stopping})
     end(b)
   }
   // Separate host departure from seat completion. Always close the room,
   // including any seat assigned by a poll whose reply is still in flight.
   online=false
   void send({op:'close',room,results}).catch(e=>console.warn('场次结算待重试',e))
 }
 return {
   pause(){
     pause()
     const now=performance.now()
     for(const b of records.values())hold(b,now)
   },step,finishAll,
   resume(){closed=false;nextPoll=0;activity=performance.now()},
   settings:()=>api.settings(player),
   power(value){api.set(player,value);return api.settings(player)},
   input(k,down){if(down)activity=performance.now();api.input(player,k,down)},
   deposit:amount=>enqueue(()=>{activity=performance.now();return api.action(player,amount)}),
   weapon:()=>enqueue(async()=>{await api.action(player,0);return api.settings(player)})
 }
}
