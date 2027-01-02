import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dispatch,type Order,type Room,type Solo} from './dcity-orders.ts'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const plan={seat:-1,limit:50000,power:10,minutes:10,target:60000}
function game(){
 const orders:Order[]=[],rooms:Room[]=[],solos:Solo[]=[]
 let now=100000
 return {orders,advance:(ms:number)=>now+=ms,
   send:(owner:string,cmd:any):any=>dispatch(orders,owner,cmd,now,false,rooms,owner+'玩家',solos)}
}
const host=()=>({room:crypto.randomUUID(),op:'take',seat:0,free:[1,2,3],idle:0})
test('manual lock is exclusive but does not prevent matching, requeue or enrollment',()=>{
 const {send,advance,orders}=game(),id=crypto.randomUUID(),token=crypto.randomUUID()
 const start={op:'soloStart',token}
 send('a',start);send('a',start)
 assert.equal(send('a',{op:'enroll',id,...plan}).phase,'waiting')
 assert.throws(()=>send('a',{...start,token:crypto.randomUUID()}))
 send('a',{op:'soloEnd',token:crypto.randomUUID()})
 assert.equal(send('a',host()).seats.length,0)
 advance(70000)
 assert.ok(send('a',{op:'soloPing',token}).active)
 const h=host(),[r]=send('b',h).seats
 assert.equal(r.limit,plan.limit)
 send('b',{op:'close',room:h.room,results:[{lease:r.lease,spent:10,won:0,cash:49990,elapsedMs:4000}]})
 advance(80000)
 const [next]=send('c',host()).seats
 assert.equal(next.limit,49990)
 assert.equal(next.elapsedMs,4000)
 advance(11000)
 assert.equal(send('a',{op:'soloPing',token}).active,false)
 assert.equal(send('c',{op:'report',lease:next.lease,cash:49980,spent:10,won:0}).active,true)
 assert.equal(orders.length,1)
})
test('legacy paused ticket resumes once in the same order while owner plays',()=>{
 const {send,orders}=game(),id=crypto.randomUUID()
 send('a',{op:'enroll',id,...plan})
 orders[0].phase='paused'
 send('a',{op:'soloStart',token:crypto.randomUUID(),id})
 assert.equal(send('a',{op:'status',id}).phase,'waiting')
 assert.equal(send('b',host()).seats.length,1)
 assert.equal(send('c',host()).seats.length,0)
 assert.equal(orders.length,1)
 assert.equal(orders[0].id,id)
})
test('manual start and end never spend a reservation or interrupt a live seat',async()=>{
 const {send,orders}=game(),db=new Map()
 let coins=51000
 const scope:any={crypto,readBrowser:()=>coins,writeBrowser:(n:number)=>coins=n,
   navigator:{locks:{request:(_:string,fn:Function)=>fn()}},browserLock:(fn:Function)=>fn(),
   localStorage:{getItem:(k:string)=>db.get(k),setItem:(k:string,v:string)=>db.set(k,v),removeItem:(k:string)=>db.delete(k)}}
 vm.runInNewContext(readFileSync('private/dcity/offline.js','utf8').replace(/^import .*/,'').replaceAll('export function','function'),scope)
 const wallet=scope.ledger('a',async(c:any)=>send('a',c))
 const p=await wallet.transact('enroll',{...plan,weapon:1,seat:2})
 const [r]=send('b',host()).seats
 const report={op:'report',lease:r.lease,cash:50250,spent:100,won:350,elapsedMs:8000}
 send('b',report)
 const first=await wallet.startSolo()
 assert.equal(scope.readBrowser(),1000)
 assert.equal(orders[0].lease,r.lease)
 assert.equal(orders[0].rounds,undefined)
 assert.ok(send('a',{op:'soloPing',token:first.token}).active)
 coins-=500 // manual play spends only unreserved funds
 assert.equal(send('b',{...report,elapsedMs:16000}).active,true)
 await wallet.endSolo();await wallet.endSolo()
 assert.equal(scope.readBrowser(),500)
 assert.equal(wallet.load().id,p.id)
 assert.equal(orders.length,1)
 assert.equal(orders[0].lease,r.lease)
 assert.equal((await wallet.transact('status')).state.elapsedMs,16000)
 const second=await wallet.startSolo()
 assert.equal(send('b',{...report,elapsedMs:600000}).active,true)
 await wallet.transact('cancel',null,p.id)
 assert.equal(send('b',{...report,elapsedMs:600000,done:true}).active,false)
 assert.equal(orders[0].rankGain,250)
 assert.ok(send('a',{op:'soloPing',token:second.token}).active)
 await wallet.transact('status');await wallet.transact('status')
 assert.equal(scope.readBrowser(),50750)
 const newTicket=await wallet.transact('enroll',plan)
 assert.equal(newTicket.state.phase,'waiting')
 assert.equal(scope.readBrowser(),750)
 await wallet.endSolo()
 assert.equal(scope.readBrowser(),750)
 assert.equal(orders.length,2)
 assert.equal(send('c',host()).seats[0].limit,50000)
})
test('newest active compatible room takes a random seat once, no replacement players',()=>{
 const {send,advance,orders}=game(),a=host(),b=host()
 send('a',a);advance(100);send('b',b)
 const p={...plan,op:'enroll',id:crypto.randomUUID()}
 send('guest',p);send('guest',p)
 assert.equal(orders.length,1)
 assert.deepEqual(send('a',{...a,idle:100}).seats,[])
 const [r]=send('b',b).seats
 assert.ok([1,2,3].includes(r.seat))
 assert.equal(r.name,'guest玩家')
 assert.equal(r.id,undefined)
 assert.equal(r.owner,undefined)
 assert.equal(send('a',a).seats.length,0)
 assert.equal(send('guest',{op:'status',id:p.id}).assigned,r.seat)
 assert.throws(()=>send('a',{op:'status',id:p.id}))
 const report={op:'report',spent:10,won:0,cash:49990,lease:r.lease}
 assert.equal(send('a',report).active,false)
 assert.throws(()=>send('b',{...report,cash:50000}))
 assert.equal(send('b',report).active,true)
 assert.equal(send('b',{...report,won:10010,cash:60000}).active,false)
 assert.equal(send('guest',{op:'status',id:p.id}).phase,'finished')
})
test('random weapon rolls once per match and keeps its preset between rooms',t=>{
 const {send}=game(),id=crypto.randomUUID(),status=()=>send('guest',{op:'status',id})
 const roll=t.mock.method(Math,'random',()=>0.1)
 send('guest',{...plan,id,op:'enroll',seat:2,weapon:-1})
 for(const weapon of [0,1]){
   roll.mock.mockImplementation(()=>weapon?0.9:0.1)
   const h=host()
   const [seat]=send('host',h).seats
   assert.equal(seat.weapon,weapon)
   assert.equal(status().assignedWeapon,weapon)
   assert.equal(status().weapon,-1)
   send('host',{op:'report',lease:seat.lease,spent:10,won:10,cash:50000})
   assert.equal(status().assignedWeapon,weapon)
   send('host',{op:'close',room:h.room,results:[]})
   assert.equal(status().assignedWeapon,undefined)
   assert.equal(status().weapon,-1)
 }
 assert.equal(roll.mock.callCount(),2)
})
test('unlimited play survives long rounds and requeue but respects the target and last shot',()=>{
 for(const target of [0,60000]){
   const {send}=game(),id=crypto.randomUUID(),h=host()
   send('guest',{...plan,target,minutes:0,op:'enroll',id})
   const [first]=send('host',h).seats
   const score={lease:first.lease,spent:10,won:10,cash:50000,elapsedMs:240*60000}
   assert.equal(send('host',{op:'report',...score}).active,true)
   send('host',{op:'close',room:h.room,results:[score]})
   assert.equal(send('guest',{op:'status',id}).phase,'waiting')
   const [next]=send('next',host()).seats
   assert.equal(next.minutes,0)
   if(!target)assert.equal(send('next',{op:'report',lease:next.lease,spent:49995,won:0,cash:5,elapsedMs:55000}).active,true)
   const final=target?{spent:10,won:10010,cash:60000}:{spent:50000,won:0,cash:0}
   assert.equal(send('next',{op:'report',lease:next.lease,elapsedMs:60000,...final}).active,false)
   assert.equal(send('guest',{op:'status',id}).phase,'finished')
 }
})
test('specific seats, cancellation, timeout, conflicts, no self match',()=>{
 const {send,advance}=game(),h=host(),p={...plan,id:crypto.randomUUID(),op:'enroll',seat:2}
 send('a',p)
 assert.equal(send('a',h).seats.length,0)
 assert.equal(send('a',{...p,id:crypto.randomUUID()}).phase,'conflict')
 assert.equal(send('b',{...host(),free:[1]}).seats.length,0)
 assert.equal(send('a',{op:'cancel',id:p.id}).phase,'cancelled')
 const second={...p,id:crypto.randomUUID()}
 send('a',second)
 const [r]=send('c',host()).seats
 assert.equal(r.seat,2)
 advance(31000)
 assert.equal(send('a',{op:'status',id:second.id}).phase,'waiting')
 assert.equal(send('a',{op:'cancel',id:second.id}).phase,'cancelled')
 const third={...p,id:crypto.randomUUID()}
 send('a',third);advance(86400000*30)
 assert.equal(send('a',{op:'status',id:third.id}).phase,'waiting')
 const [late]=send('d',host()).seats
 assert.equal(late.seat,2)
 assert.equal(late.limit,plan.limit)
 assert.equal(late.minutes,0)
})
test('pre-upgrade time limits cannot close an active reservation or revive a paid ticket',()=>{
 const {orders,send,advance}=game(),id=crypto.randomUUID()
 send('a',{...plan,id,op:'enroll'})
 const order=orders[0]
 order.minutes=1;order.until=1
 const [seat]=send('b',host()).seats
 assert.equal(seat.minutes,0)
 order.minutes=2
 const progress={op:'report',lease:seat.lease,elapsedMs:3*86400000,spent:10,won:20,cash:50010}
 assert.equal(send('b',progress).active,true)
 assert.equal(order.minutes,0)
 advance(32*86400000)
 const state=send('a',{op:'status',id})
 assert.equal(state.phase,'waiting')
 assert.equal(state.rankGain,10)
 advance(32*86400000)
 assert.equal(send('c',host()).seats[0].limit,50010)
 send('a',{op:'cancel',id})
 advance(32*86400000)
 assert.equal(send('a',{op:'status',id}).phase,'cancelled')
 assert.equal(send('d',host()).seats.length,0)
})
test('a machine ending its seat cannot finish an order early',()=>{
 for(const minutes of [0,10]){
   const {send}=game(),id=crypto.randomUUID()
   send('a',{...plan,minutes,id,op:'enroll'})
   for(const op of ['report','close']){
     const h=host(),[s]=send('b',h).seats
     const result={lease:s.lease,spent:10,won:0,cash:s.limit-10,elapsedMs:3200,done:true}
     send('b',op==='report'?{op,...result}:{op,room:h.room,results:[result]})
     assert.equal(send('a',{op:'status',id}).phase,'waiting')
   }
   const [next]=send('c',host()).seats
   assert.equal(next.limit,49980)
   assert.equal(next.elapsedMs,6400)
 }
})
test('only reaching the target or spending the balance automatically ends an order',()=>{
 for(const [spent,won,elapsed] of [[10,0,60000],[10,10050,20],[50000,0,3]]){
   const {send,advance}=game(),ticket={...plan,minutes:1,op:'enroll',id:crypto.randomUUID()}
   send('a',ticket)
   const [r]=send('b',host()).seats
   const cmd={op:'report',lease:r.lease,cash:50000,spent:0,won:0}
   send('b',cmd)
   for(let i=0;i<elapsed;i+=10000){
     advance(Math.min(10000,elapsed-i))
     if(i+10000<elapsed)send('b',cmd)
   }
   const stillPlaying=elapsed===60000
   assert.equal(send('b',{...cmd,spent,won,cash:50000+won-spent}).active,stillPlaying)
   assert.equal(send('a',{op:'status',id:ticket.id}).phase,stillPlaying?'playing':'finished')
 }
})
test('reserve the entire available balance and recover exactly once after a lost acknowledgement',async()=>{
 const {send}=game(),db=new Map()
 let coins=50000,miss=true
 const scope:any={crypto,readBrowser:()=>coins,writeBrowser:(n:number)=>coins=n,
  navigator:{locks:{request:(_:string,fn:Function)=>fn()}},browserLock:(fn:Function)=>fn(),
  localStorage:{getItem:(k:string)=>db.get(k),setItem:(k:string,v:string)=>db.set(k,v)}}
 vm.runInNewContext(readFileSync('private/dcity/offline.js','utf8').replace(/^import .*/,'').replaceAll('export function','function'),scope)
 const wallet=scope.ledger('a',async(cmd:any)=>{
   const result=send('a',cmd)
   if(miss){miss=false;throw Error('lost')}
   return result
 })
 await assert.rejects(wallet.transact('enroll',{...plan,limit:50001}),/不足/)
 await assert.rejects(wallet.transact('enroll',plan),/lost/)
 assert.equal(scope.readBrowser(),0)
 await wallet.transact('status')
 const [r]=send('b',host()).seats
 await wallet.transact('cancel')
 send('b',{op:'report',lease:r.lease,cash:49990,spent:10,won:0,elapsedMs:600000,done:true})
 await wallet.transact('status');await wallet.transact('status')
 assert.equal(scope.readBrowser(),49990)
 coins=9999999
 await assert.rejects(wallet.transact('enroll',{...plan,limit:500001,target:0}),/500000/)
 assert.equal(scope.readBrowser(),9999999)
 await wallet.transact('enroll',{...plan,limit:500000,target:500010})
 assert.equal(scope.readBrowser(),9499999)
 const [r2]=send('b',host()).seats
 send('b',{op:'report',lease:r2.lease,cash:500010,spent:10,won:20,elapsedMs:600000,done:true})
 const partial=await wallet.transact('status')
 assert.equal(partial.paid,false)
 assert.equal(scope.readBrowser(),9999999)
 coins-=50
 await wallet.transact('status');await wallet.transact('status')
 assert.equal(coins,9999959)
})

test('two consecutive rooms settle once each, carry earnings and time, and pay only once on withdrawal',async()=>{
 const {send,advance}=game(),db=new Map()
 let coins=58000
 const scope:any={crypto,readBrowser:()=>coins,writeBrowser:(n:number)=>coins=n,
   navigator:{locks:{request:(_:string,fn:Function)=>fn()}},browserLock:(fn:Function)=>fn(),
   localStorage:{getItem:(k:string)=>db.get(k),setItem:(k:string,v:string)=>db.set(k,v),removeItem:(k:string)=>db.delete(k)}}
 vm.runInNewContext(readFileSync('private/dcity/offline.js','utf8').replace(/^import .*/,'').replaceAll('export function','function'),scope)
 const wallet=scope.ledger('player',async(c:any)=>send('player',c))
 const original=await wallet.transact('enroll',plan)
 assert.equal(coins,8000)
 const a=host(),b=host()
 const [first]=send('host1',a).seats
 const score={lease:first.lease,spent:200,won:500,cash:50300,elapsedMs:74000}
 send('host1',{op:'report',...score})
 const exit={op:'close',room:a.room,results:[{...score,spent:220,cash:50280,elapsedMs:75000}]}
 send('host2',exit)
 assert.equal((await wallet.transact('status')).state.phase,'playing')
 send('host1',exit)
 send('host1',exit)
 assert.equal(send('host1',{op:'report',...score,done:true}).active,false)
 const result=await wallet.transact('status')
 assert.equal(result.state.phase,'waiting')
 assert.equal(result.state.rounds,1)
 assert.equal(result.state.last.cash,50280)
 assert.equal(result.state.elapsedMs,75000)
 assert.equal(coins,8000)
 advance(3600000)
 assert.equal(send('host1',a).seats.length,0)
 const [second]=send('host2',b).seats
 assert.equal(second.limit,50280)
 assert.equal(second.power,10)
 assert.equal(second.elapsedMs,75000)
 assert.notEqual(first.lease,second.lease)
 send('host1',exit)
 assert.equal((await wallet.transact('status')).state.phase,'playing')
 send('host2',{op:'close',room:b.room,results:[{lease:second.lease,spent:150,won:50,cash:50180,elapsedMs:50000}]})
 const updated=await wallet.transact('status')
 assert.equal(updated.state.rounds,2)
 assert.equal(updated.state.rankGain,280)
 assert.equal(updated.state.elapsedMs,125000)
 assert.equal(updated.state.spent,370)
 assert.equal(updated.state.won,550)
 assert.equal(coins,8000)
 await wallet.transact('cancel',null,original.id)
 await wallet.transact('status')
 assert.equal(coins,58180)
})
test('host departure after a long session keeps the order until the goal or empty balance',()=>{
 for(const [spent,won,elapsedMs] of [[10,0,600000],[100,10100,5000],[50000,0,2000]]){
   const {send}=game(),id=crypto.randomUUID(),h=host()
   send('a',{...plan,op:'enroll',id})
   const [r]=send('host',h).seats
   send('host',{op:'close',room:h.room,results:[{lease:r.lease,spent,won,cash:plan.limit+won-spent,elapsedMs}]})
   const waiting=elapsedMs===600000
   assert.equal(send('a',{op:'status',id}).phase,waiting?'waiting':'finished')
   assert.equal(send('other',host()).seats.length,waiting?1:0)
 }
})
test('disconnect falls back to the last good report; no waiting time is charged and the fixed seat is preserved',()=>{
 const {send,advance}=game(),id=crypto.randomUUID(),h=host()
 send('a',{...plan,op:'enroll',id,seat:2})
 const [r]=send('host',h).seats
 send('host',{op:'report',lease:r.lease,spent:30,won:10,cash:49980,elapsedMs:20000})
 advance(40000)
 const [next]=send('next',host()).seats
 assert.equal(next.limit,49980)
 assert.equal(next.elapsedMs,20000)
 assert.equal(next.seat,2)
 assert.equal(send('host',{op:'report',lease:r.lease,spent:100,won:10,cash:49910}).active,false)
})
test('lost pagehide request is replayed before the next match',async()=>{
 const {send}=game(),id=crypto.randomUUID(),h=host(),db=new Map()
 const scope:any={localStorage:{getItem:(k:string)=>db.get(k),setItem:(k:string,v:string)=>db.set(k,v),removeItem:(k:string)=>db.delete(k)}}
 vm.runInNewContext(readFileSync('private/dcity/offline.js','utf8').replace(/^import .*/,'').replaceAll('export function','function'),scope)
 send('a',{...plan,op:'enroll',id})
 const [r]=send('host',h).seats
 const failing=scope.roomTransport('host',async()=>{throw Error('pagehide')})
 await assert.rejects(failing({op:'close',room:h.room,results:[{lease:r.lease,spent:90,won:0,cash:49910,elapsedMs:6500}]}))
 const retry=scope.roomTransport('host',async(c:any)=>send('host',c))
 const {seats}=await retry(host())
 assert.equal(seats[0].limit,49910)
 assert.equal(db.size,0)
})

test('ordinary, high, ultra and mixed fire modes survive requeue and default legacy orders to ordinary',()=>{
 for(const speed of [undefined,0,1,2,3]){
   const {send}=game(),id=crypto.randomUUID(),room=host()
   assert.equal(send('offline',{...plan,id,speed,op:'enroll'}).speed,speed??0)
   assert.equal(send('first',room).seats[0].speed,speed??0)
   send('first',{op:'close',room:room.room,results:[]})
   assert.equal(send('next',host()).seats[0].speed,speed??0)
 }
 for(const speed of [-1,4,0.1,'1'])assert.throws(()=>game().send('a',{...plan,id:crypto.randomUUID(),speed,op:'enroll'}))
})

test('live edits keep the seat, counters and reservation, then cancel after the last payout',async()=>{
 const {send,orders}=game(),db=new Map()
 let coins=60000,lose=true
 const scope:any={crypto,readBrowser:()=>coins,writeBrowser:(n:number)=>coins=n,
   navigator:{locks:{request:(_:string,fn:Function)=>fn()}},browserLock:(fn:Function)=>fn(),
   localStorage:{getItem:(k:string)=>db.get(k),setItem:(k:string,v:string)=>db.set(k,v)}}
 vm.runInNewContext(readFileSync('private/dcity/offline.js','utf8').replace(/^import .*/,'').replaceAll('export function','function'),scope)
 const wallet=scope.ledger('a',async(c:any)=>{
   const result=send('a',c)
   if(lose&&c.op==='update'){lose=false;throw Error('lost')}
   return result
 })
 const {id}=await wallet.transact('enroll',plan)
 const edit={...plan,seat:1,speed:3,weapon:1,power:30,revision:0}
 await assert.rejects(wallet.transact('update',edit,id),/lost/)
 assert.equal((await wallet.transact('status')).power,30)
 assert.equal(orders.length,1)
 assert.equal(coins,10000)
 const [seat]=send('host',host()).seats
 assert.equal(seat.seat,1)
 const report={op:'report',lease:seat.lease,spent:300,won:700,cash:50400,elapsedMs:65000,revision:1}
 send('host',report)
 const change={...edit,id,op:'update',revision:1,seat:2,minutes:3,weapon:0,speed:2,power:15}
 assert.throws(()=>send('a',{...change,target:50300}),/当前余币/)
 assert.throws(()=>send('a',{...change,limit:40000}),/已预留/)
 assert.throws(()=>send('a',{...change,revision:0}),/已变化/)
 assert.throws(()=>send('b',change),/报名账号/)
 const state=send('a',change)
 assert.equal(state.assigned,1)
 assert.equal(state.seat,2)
 assert.equal(state.elapsedMs,65000)
 assert.deepEqual(send('host',report).settings,{power:15,weapon:0,speed:2,revision:2,target:60000,duration:0})
 assert.equal((await wallet.transact('status')).minutes,0)
 const pending=await wallet.transact('cancel',null,id)
 assert.equal(pending.state.cancelling,true)
 assert.equal(coins,10000)
 assert.equal(send('host',report).release,true)
 assert.throws(()=>send('a',{...change,revision:2}),/正在取消/)
 const final={...report,spent:315,won:750,cash:50435,done:true}
 for(let i=0;i<2;i++)assert.equal(send('host',final).active,false)
 for(let i=0;i<2;i++)assert.equal((await wallet.transact('status')).state.phase,'cancelled')
 assert.equal(orders[0].rankGain,435)
 assert.equal(orders[0].rounds,1)
 assert.equal(coins,60435)
 assert.equal(send('a',{op:'current'}).order,null)
})
test('cancelled seats time out once even if an older cabinet keeps sending reports',()=>{
 const {advance,send}=game(),id=crypto.randomUUID()
 send('a',{op:'enroll',...plan,id})
 const [seat]=send('host',host()).seats
 const cancel={op:'cancel',id}
 send('a',cancel)
 advance(25000)
 send('a',cancel)
 const report={op:'report',lease:seat.lease,spent:20,won:30,cash:50010}
 assert.equal(send('host',report).release,true)
 advance(5100)
 const state=send('a',{op:'status',id})
 assert.equal(state.phase,'cancelled')
 assert.equal(state.rankGain,10)
 assert.equal(send('host',report).active,false)
 assert.equal(send('a',cancel).rounds,1)
})
