// Only the issuing browser holds the wallet receipt. Each cabinet sees a
// fresh lease and a starting balance, and reports counts for that game only.
type Plan={seat:number,power:number,limit:number,minutes:number,target:number,weapon?:number,speed?:number}
type Score={lease:string,spent:number,won:number,cash:number,done:boolean,elapsedMs?:number}
export type Order=Plan & {id:string,owner:string,name:string,phase:string,created:number,until:number,
  host:string,lease:string,spent:number,won:number,started:number,assigned?:number,assignedWeapon?:number,room?:string,
  revision?:number,cancelUntil?:number,
  priorSpent?:number,priorWon?:number,usedMs?:number,roundMs?:number,rounds?:number,rankGain?:number,
  last?:{seat:number,spent:number,won:number,cash:number,elapsedMs:number}}
type Command=Plan & Score & {revision?:number,op:string,id:string,room:string,free:number[],idle:number,results:Score[],token:string}
export type Solo={owner:string,token:string,until:number}
export type Room={id:string,owner:string,seen:number,active:number,free:number[],rehearsal:boolean,closed?:boolean}
const int=(n:number,low:number,high:number)=>Number.isSafeInteger(n)&&n>=low&&n<=high
const uuid=(id:string)=>typeof id==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
const open=(r:Order)=>['waiting','playing','paused'].includes(r.phase)
const plan=(r:Plan)=>({seat:r.seat,power:r.power,weapon:r.weapon??0,speed:r.speed??0,limit:r.limit,minutes:0,target:r.target})
const balance=(r:Order)=>r.limit+r.won-r.spent
const played=(r:Order)=>(r.usedMs||0)+(r.roundMs||0)
const stop=(r:Order)=>balance(r)===0||(r.target>0&&balance(r)>=r.target)
function validate(c:Plan,count:4|6){
 if(count===6&&(c.weapon??0)!==0)throw Error('此机台仅支持原版炮台')
 if(!int(c.limit,1,500000))throw Error('每次带入最多五十万币')
 if(!int(c.seat,-1,count-1)||!int(c.weapon??0,-1,1)||!int(c.speed??0,0,3)||!int(c.power,1,Math.min(count===6?99:1000,c.limit))||
    !(c.target===0||int(c.target,c.limit+1,Number.MAX_SAFE_INTEGER)))throw Error('请核对报名条件')
}
const summary=(r:Order)=>({...plan(r),revision:r.revision||0,cancelling:!!r.cancelUntil,name:r.name,assigned:r.assigned,assignedWeapon:r.assignedWeapon,phase:r.phase,spent:r.spent,won:r.won,
  until:r.until,started:r.started,elapsedMs:played(r),last:r.last,rounds:r.rounds||0,rankGain:r.rankGain||0})
function record(r:Order,s:Score,now:number){
 if(!int(s.spent,0,Number.MAX_SAFE_INTEGER)||!int(s.won,0,Number.MAX_SAFE_INTEGER))return false
 const spent=(r.priorSpent||0)+s.spent,won=(r.priorWon||0)+s.won
 if(!int(spent,r.spent,Number.MAX_SAFE_INTEGER)||!int(won,r.won,Number.MAX_SAFE_INTEGER)||
    !int(s.cash,0,Number.MAX_SAFE_INTEGER)||(!s.spent&&s.won!==0)||s.cash!==r.limit+won-spent)return false
 r.started||=now
 const elapsed=s.elapsedMs??(now-r.started)
 if(!int(elapsed,0,Number.MAX_SAFE_INTEGER))return false
 r.roundMs=Math.max(r.roundMs||0,elapsed)
 r.spent=spent;r.won=won;r.until=Math.min(now+30000,r.cancelUntil??Infinity)
 return true
}
function settleRound(r:Order){
 const cash=balance(r)
 r.last={seat:r.assigned??r.seat,spent:r.spent-(r.priorSpent||0),won:r.won-(r.priorWon||0),cash,elapsedMs:r.roundMs||0}
 r.rankGain=(r.rankGain||0)+Math.max(0,r.last.won-r.last.spent)
 r.rounds=(r.rounds||0)+1
 r.usedMs=(r.usedMs||0)+(r.roundMs||0)
 r.roundMs=0;r.started=0;r.host='';r.lease=''
 delete r.assigned
 delete r.assignedWeapon
 // A cabinet can release its seat. The player's limits or a cancellation end the order.
 r.phase=r.cancelUntil?'cancelled':stop(r)?'finished':'waiting'
 delete r.cancelUntil
 r.until=0
}
export const isSoloCommand=(op:string)=>['soloStart','soloPing','soloEnd'].includes(op)
export function dispatch(orders:Order[],owner:string,c:Command,now=Date.now(),rehearsal=false,rooms:Room[]=[],name='玩家',solos:Solo[]=[],count:4|6=4){
 const seat=(n:number)=>int(n,0,count-1)
 if(!owner||!c)throw Error('需要登录')
 // Six-seat cabinets use the native long press, including legacy mixed orders.
 if(count===6&&(c.op==='enroll'||c.op==='update'))c={...c,speed:0}
 // A manual session owns only the manual device lock, never an offline seat.
 if(isSoloCommand(c.op)){
   for(let i=solos.length-1;i>=0;i--)if(solos[i].until<=now)solos.splice(i,1)
   const solo=solos.find(s=>s.owner===owner)
   if(!uuid(c.token))throw Error('单机编号无效')
   if(c.op==='soloEnd'){
     if(solo?.token===c.token)solos.splice(solos.indexOf(solo),1)
     return {active:false}
   }
   if(c.op==='soloPing'){
     if(!solo||solo.token!==c.token)return {active:false}
     solo.until=now+90000
     return {active:true}
   }
   if(solo&&solo.token!==c.token)throw Error('另一个设备正在单机游戏')
   if(!solo)solos.push({owner,token:c.token,until:now+90000})
   else solo.until=now+90000
   return {active:true}
 }
 for(const r of orders){
   // Resume pre-upgrade reservations in place, even if their owner is online.
   if(count===6&&r.speed)r.speed=0
   if(r.phase==='paused')r.phase='waiting'
   // Waiting never expires. Only a live cabinet lease has a deadline.
   if(r.phase==='waiting')r.until=0
   if(open(r)&&r.minutes){r.minutes=0;r.revision=(r.revision||0)+1}
   if(r.phase==='playing'&&now>=r.until)settleRound(r)
 }
 // Account lookup never creates a wallet receipt on another browser.
 if(c.op==='current'){
   const active=orders.find(r=>r.owner===owner&&open(r))
   const recent=active?null:orders.slice().reverse().find(r=>r.owner===owner&&r.phase!=='conflict')
   return {order:active?{id:active.id,...summary(active)}:null,
     recent:recent?{id:recent.id,...summary(recent)}:null}
 }
 if(c.op==='take'||c.op==='leave'||c.op==='close'){
   if(!uuid(c.room))throw Error('场次无效')
   for(let i=rooms.length-1;i>=0;i--){
     const h=rooms[i]
     if(h.seen+(h.closed?30000:6500)<now){rooms.splice(i,1);continue}
     if(h.owner!==owner||h.id!==c.room)continue
     if(h.closed)return {seats:[]}
     rooms.splice(i,1)
   }
   if(c.op==='leave')return {}
   if(c.op==='close'){
     if(!Array.isArray(c.results)||c.results.length>=count)throw Error('场次记录无效')
     for(const r of orders){
       if(r.phase!=='playing'||r.host!==owner||r.room!==c.room)continue
       const row=c.results.find(s=>s?.lease===r.lease)
       if(row)record(r,row,now)
       settleRound(r)
     }
     rooms.push({id:c.room,owner,seen:now,active:now,free:[],rehearsal,closed:true})
     return {}
   }
   if(!seat(c.seat)||!Array.isArray(c.free)||c.free.length>=count||!c.free.every(seat)||!int(c.idle,0,86400000))throw Error('座位无效')
   const host={id:c.room,owner,seen:now,active:now-c.idle,free:c.free.filter(n=>n!==c.seat),rehearsal}
   rooms.unshift(host)
   rooms.sort((a,b)=>b.active-a.active||b.seen-a.seen)
   const seats=[]
   for(const r of orders){
     if(r.phase!=='waiting')continue
     const best=rooms.find(h=>h.id!==r.room&&(r.seat===-1?h.free.length>0:h.free.includes(r.seat))&&r.owner!==h.owner)
     if(best!==host)continue
     const assigned=r.seat===-1?host.free[Math.floor(Math.random()*host.free.length)]:r.seat
     host.free=host.free.filter(n=>n!==assigned)
     r.assigned=assigned;r.room=c.room;r.priorSpent=r.spent;r.priorWon=r.won
     r.assignedWeapon=r.weapon===-1?Math.floor(Math.random()*2):(r.weapon??0)
     r.host=owner;r.lease=crypto.randomUUID();r.phase='playing';r.until=now+30000
     seats.push({...plan(r),revision:r.revision||0,seat:assigned,weapon:r.assignedWeapon,limit:balance(r),elapsedMs:played(r),name:r.name,lease:r.lease})
   }
   return {seats}
 }
 if(c.op==='report'){
   const r=orders.find(o=>o.lease===c.lease&&o.host===owner)
   if(!r||!uuid(c.lease)||r.phase!=='playing')return {active:false}
   if(!record(r,c,now))throw Error('离线机台收支异常')
   if(c.done||(!r.cancelUntil&&stop(r)))settleRound(r)
   if(r.phase!=='playing')return {active:false}
   if(r.cancelUntil)return {active:true,release:true}
   if(r.revision&&r.revision!==c.revision){
     return {active:true,settings:{revision:r.revision,power:r.power,speed:r.speed??0,
       weapon:r.assignedWeapon??0,target:r.target,duration:0}}
   }
   return {active:true}
 }
 if(!uuid(c.id))throw Error('报名编号无效')
 let r=orders.find(o=>o.id===c.id)
 if(r&&r.owner!==owner)throw Error('请使用报名账号')
 if(!r&&c.op==='enroll'){
   validate(c,count)
   const conflict=orders.some(o=>o.owner===owner&&open(o))
   r={...plan(c),id:c.id,owner,name:Array.from(name.trim()).slice(0,24).join('')||'玩家',created:now,phase:conflict?'conflict':'waiting',
     host:'',lease:'',until:0,spent:0,won:0,started:0}
   orders.push(r)
 }
 if(!r)throw Error('未找到报名记录，请在原浏览器重试')
 if(c.op==='update'&&open(r)){
   if(r.cancelUntil)throw Error('正在取消参战')
   if(c.revision!==(r.revision||0))throw Error('设置已变化，请重新打开面板')
   if(c.limit!==r.limit)throw Error('带入币已预留，不可重复扣币')
   validate(c,count)
   if(c.target&&c.target<=balance(r))throw Error('目标余额必须高于当前余币')
   if(r.phase==='playing'&&c.weapon!==r.weapon)r.assignedWeapon=c.weapon===-1?Math.floor(Math.random()*2):(c.weapon??0)
   Object.assign(r,plan(c))
   r.revision=(r.revision||0)+1
 }
 if(c.op==='cancel'){
   if(r.phase==='waiting')r.phase='cancelled'
   // Keep the lease until the host has stopped firing and reported final counters.
   // A missed reply or an old host must not keep extending this deadline.
   if(r.phase==='playing')r.cancelUntil??=r.until
 }
 if(!['enroll','update','cancel','status'].includes(c.op))throw Error('操作无效')
 return summary(r)
}
