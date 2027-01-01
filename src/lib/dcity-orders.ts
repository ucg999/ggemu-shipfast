// Only the issuing browser holds the wallet receipt. Each cabinet sees a
// fresh lease and a starting balance, and reports counts for that game only.
type Plan={seat:number,power:number,limit:number,minutes:number,target:number,weapon?:number}
type Score={lease:string,spent:number,won:number,cash:number,done:boolean,elapsedMs?:number}
export type Order=Plan & {id:string,owner:string,name:string,phase:string,created:number,until:number,
  host:string,lease:string,spent:number,won:number,started:number,assigned?:number,assignedWeapon?:number,room?:string,
  priorSpent?:number,priorWon?:number,usedMs?:number,roundMs?:number,rounds?:number,rankGain?:number,
  last?:{seat:number,spent:number,won:number,cash:number,elapsedMs:number}}
type Command=Plan & Score & {op:string,id:string,room:string,free:number[],idle:number,results:Score[],token:string}
export type Solo={owner:string,token:string,until:number}
export type Room={id:string,owner:string,seen:number,active:number,free:number[],rehearsal:boolean,closed?:boolean}
const int=(n:number,low:number,high:number)=>Number.isSafeInteger(n)&&n>=low&&n<=high
const seat=(n:number)=>int(n,0,3)
const uuid=(id:string)=>typeof id==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
const open=(r:Order)=>['waiting','playing','paused'].includes(r.phase)
const plan=(r:Plan)=>({seat:r.seat,power:r.power,weapon:r.weapon??0,limit:r.limit,minutes:r.minutes,target:r.target})
const balance=(r:Order)=>r.limit+r.won-r.spent
const remaining=(r:Order)=>Math.max(0,r.minutes*60000-(r.usedMs||0)-(r.roundMs||0))
const stop=(r:Order)=>balance(r)===0||(r.target>0&&balance(r)>=r.target)||(r.minutes>0&&!remaining(r))
const summary=(r:Order)=>({...plan(r),name:r.name,assigned:r.assigned,assignedWeapon:r.assignedWeapon,phase:r.phase,spent:r.spent,won:r.won,
  until:r.until,started:r.started,remainingMs:remaining(r),last:r.last,rounds:r.rounds||0,rankGain:r.rankGain||0})
function record(r:Order,s:Score,now:number){
 if(!int(s.spent,0,Number.MAX_SAFE_INTEGER)||!int(s.won,0,Number.MAX_SAFE_INTEGER))return false
 const spent=(r.priorSpent||0)+s.spent,won=(r.priorWon||0)+s.won
 if(!int(spent,r.spent,Number.MAX_SAFE_INTEGER)||!int(won,r.won,Number.MAX_SAFE_INTEGER)||
    !int(s.cash,0,Number.MAX_SAFE_INTEGER)||(!s.spent&&s.won!==0)||s.cash!==r.limit+won-spent)return false
 r.started||=now
 const elapsed=s.elapsedMs??(now-r.started)
 if(!int(elapsed,0,Number.MAX_SAFE_INTEGER))return false
 r.roundMs=Math.max(r.roundMs||0,elapsed)
 r.spent=spent;r.won=won;r.until=now+30000
 return true
}
function settleRound(r:Order,now:number){
 const cash=balance(r)
 r.last={seat:r.assigned??r.seat,spent:r.spent-(r.priorSpent||0),won:r.won-(r.priorWon||0),cash,elapsedMs:r.roundMs||0}
 r.rankGain=(r.rankGain||0)+Math.max(0,r.last.won-r.last.spent)
 r.rounds=(r.rounds||0)+1
 r.usedMs=(r.usedMs||0)+(r.roundMs||0)
 r.roundMs=0;r.started=0;r.host='';r.lease=''
 delete r.assigned
 delete r.assignedWeapon
 // A cabinet can release its seat. Only the player's limits end the order.
 r.phase=stop(r)?'finished':'waiting'
 r.until=now+86400000
}
export function dispatch(orders:Order[],owner:string,c:Command,now=Date.now(),rehearsal=false,rooms:Room[]=[],name='玩家',solos:Solo[]=[]){
 if(!owner||!c)throw Error('需要登录')
 for(let i=solos.length-1;i>=0;i--)if(solos[i].until<=now)solos.splice(i,1)
 for(const r of orders){
   if(r.phase==='paused'&&!solos.some(s=>s.owner===r.owner)){
     r.phase='waiting';r.until=now+86400000
   }
   if(r.phase==='playing'&&now>=r.until)settleRound(r,r.until)
   if(r.phase==='waiting'&&now>=r.until)r.phase='expired'
 }
 const solo=solos.find(s=>s.owner===owner)
 if(['soloStart','soloPing','soloEnd'].includes(c.op)){
   if(!uuid(c.token))throw Error('单机编号无效')
   if(c.op==='soloEnd'){
     if(solo?.token===c.token){
       solos.splice(solos.indexOf(solo),1)
       for(const r of orders)if(r.owner===owner&&r.phase==='paused'){
         r.phase='waiting';r.until=now+86400000
       }
     }
     return {active:false}
   }
   if(c.op==='soloPing'){
     if(!solo||solo.token!==c.token)return {active:false}
     solo.until=now+90000
     return {active:true}
   }
   if(solo&&solo.token!==c.token)throw Error('另一个设备正在单机游戏')
   const r=orders.find(o=>o.owner===owner&&open(o))
   if(r&&r.id!==c.id)throw Error('请在离线报名的原浏览器进入单机')
   if(r?.phase==='playing'){
     // Settle once using the last accepted meters, and revoke the host lease.
     settleRound(r,now)
     if(!stop(r))r.phase='manual'
   }else if(r?.phase==='waiting')r.phase='paused'
   if(!solo)solos.push({owner,token:c.token,until:now+90000})
   else solo.until=now+90000
   return {active:true}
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
     if(!Array.isArray(c.results)||c.results.length>3)throw Error('场次记录无效')
     for(const r of orders){
       if(r.phase!=='playing'||r.host!==owner||r.room!==c.room)continue
       const row=c.results.find(s=>s?.lease===r.lease)
       if(row)record(r,row,now)
       settleRound(r,now)
     }
     rooms.push({id:c.room,owner,seen:now,active:now,free:[],rehearsal,closed:true})
     return {}
   }
   if(!seat(c.seat)||!Array.isArray(c.free)||c.free.length>3||!c.free.every(seat)||!int(c.idle,0,86400000))throw Error('座位无效')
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
     seats.push({...plan(r),seat:assigned,weapon:r.assignedWeapon,limit:balance(r),remainingMs:remaining(r),name:r.name,lease:r.lease})
   }
   return {seats}
 }
 if(c.op==='report'){
   const r=orders.find(o=>o.lease===c.lease&&o.host===owner)
   if(!r||!uuid(c.lease)||r.phase!=='playing')return {active:false}
   if(!record(r,c,now))throw Error('离线机台收支异常')
   if(c.done||stop(r))settleRound(r,now)
   return {active:r.phase==='playing'}
 }
 if(!uuid(c.id))throw Error('报名编号无效')
 let r=orders.find(o=>o.id===c.id)
 if(r&&r.owner!==owner)throw Error('请使用报名账号')
 if(!r&&c.op==='enroll'){
   if(!int(c.limit,1,500000))throw Error('每次带入最多五十万币')
   if(!int(c.seat,-1,3)||!int(c.weapon??0,-1,1)||!int(c.power,1,Math.min(1000,c.limit))||
     !int(c.minutes,0,180)||!(c.target===0||int(c.target,c.limit+1,Number.MAX_SAFE_INTEGER)))throw Error('请核对报名条件')
   const conflict=!!solo||orders.some(o=>o.owner===owner&&open(o))
   r={...plan(c),id:c.id,owner,name:Array.from(name.trim()).slice(0,24).join('')||'玩家',created:now,phase:conflict?'conflict':'waiting',
     host:'',lease:'',until:now+86400000,spent:0,won:0,started:0}
   orders.push(r)
 }
 if(!r)throw Error('未找到报名记录，请在原浏览器重试')
 if(c.op==='cancel'&&['waiting','paused'].includes(r.phase))r.phase='cancelled'
 if(!['enroll','cancel','status'].includes(c.op))throw Error('操作无效')
 return summary(r)
}
