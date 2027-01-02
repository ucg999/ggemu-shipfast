import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {serveDcity} from './dcity-assets.server.ts'
import {dispatch,type Solo} from './dcity-orders.ts'

const files=(file:string)=>readFileSync('private/dcity/'+file,'utf8')
const member=async()=>({id:'player-4'})
test('private game, assets and seat controls share the account gate',async()=>{
 for(const name of ['index.html','session','team.js','sound.js','seats.js','data/map.json','engine/boxedwine.wasm','data/wine-core.zip']){
  const req=new Request('https://ucg999.com/api/dcity/'+name,{method:'HEAD'})
  assert.equal((await serveDcity(req,async()=>null)).status,401)
  const ok=await serveDcity(req,member)
  assert.equal(ok.status,200,name)
  assert.equal(ok.headers.get('Cross-Origin-Embedder-Policy'),'require-corp')
  assert.match(ok.headers.get('cache-control')||'',/no-store/)
 }
 for(const name of ['duo.html','serve.py','data/other.zip','data/r2/anything.bin','game.js.br']){
   assert.equal((await serveDcity(new Request('https://ucg999.com/api/dcity/'+name),member)).status,404)
 }
 assert.doesNotMatch(files('game.js'),/test-grant|\b50000\b|writeBrowser\(50000\)|127\.0\.0\.1/)
})
test('only matched offline seats play, using their own budget and exit limits',async()=>{
 const api:any={},canvas={getContext:()=>null},events:any[]=[],labels:any[]=[]
 const scope:any={document:{hidden:false,createElement:()=>({...canvas,setAttribute(){},remove(){},append:(...nodes:any[])=>labels.push(...nodes)}),querySelector:()=>({append:(...nodes:any[])=>labels.push(...nodes)})},
   crypto,console,performance,setTimeout:()=>1,clearTimeout(){},preparePair:async()=>api,window:{cabinet:{}}}
 vm.runInNewContext(files('team.js').replace(/^import .*$/gm,'').replaceAll('export function','function').replace('export async','async'),scope)
 const turn=()=>new Promise(resolve=>setImmediate(resolve))
 for(let player=0;player<4;player++){
   const state={seats:[0,0,0,0],meters:Array.from({length:4},()=>({deposited:500,spent:900,won:400}))}
   const [a,b,c]=[0,1,2,3].filter(n=>n!==player),funded:any[]=[],keys=new Set(),shots=new Set()
   state.seats[player]=500
   const pending=[{seat:a,weapon:1,limit:25000,minutes:1,target:0},{seat:b,limit:23,minutes:0,target:0},{seat:c,limit:1000,target:1200,minutes:0}]
   let allow=false
   scope.window.cabinet.offline=async(cmd:any)=>{
     events.push(cmd)
     if(cmd.op==='take')return {seats:allow?pending.splice(0).map(o=>({...o,power:10,name:o.seat===a?'超长👩‍🚀名字测试':'测试',lease:o.seat})):[]}
     return {active:!cmd.done}
   }
   const powers=[10,10,10,10]
   api.set=(n:number,v:number)=>{assert.notEqual(n,player);powers[n]=v}
   const weapons=[0,0,0,0]
   api.settings=(n:number)=>({weapon:weapons[n],power:powers[n]})
   api.action=(n:number,v:number)=>{if(!v){weapons[n]^=1;return}funded.push([n,v]);state.seats[n]+=v;state.meters[n].deposited+=v}
   api.input=(n:number,k:string,d:boolean)=>{
     assert.notEqual(n,player)
     if(d&&k==='L')shots.add(n)
     if(d)keys.add(n+k);else keys.delete(n+k)
   }
   let now=performance.now()
   scope.performance={now:()=>now}
   const team=await scope.teamControls({demonState:()=>state,demonArena:()=>({
     angles:[0,0,0,0],targets:[0,1,2,3].map(i=>({x:160+i*320,y:330})),
   })},player)
   team.step(state,now);await turn()
   assert.deepEqual(funded,[])
   allow=true
   team.step(state,now+=2100);await turn()
   assert.deepEqual(funded,[[a,25000],[b,23],[c,1000]])
   for(let i=1;i<90;i++){team.step(state,now+=110);await turn()}
   assert.equal(weapons[a],1)
   assert.equal(weapons[player],0)
   assert.equal(weapons[b],0)
   // One partial counter update must not eject the player.
   state.meters[a].won+=10
   team.step(state,now+=110);await turn()
   state.seats[a]+=10
   team.step(state,now+=110);await turn()
   assert.equal(events.some(e=>e.done),false)
   // Fire the final 3, then resume at 10 if a delayed payout arrives.
   state.seats[b]=3;state.meters[b].spent+=20
   team.step(state,now+=110);await turn()
   assert.equal(powers[b],3)
   state.seats[b]=0;state.meters[b].spent+=3
   team.step(state,now+=110);await turn()
   state.seats[b]+=20;state.meters[b].won+=20
   team.step(state,now+=450);await turn()
   assert.equal(powers[b],10)
   team.step(state,now+=1400);await turn()
   assert.equal(events.some(e=>e.done),false)
   team.pause()
   team.step(state,now+=20000);await turn()
   team.step(state,now+=110);await turn()
   assert.equal(events.some(e=>e.done),false)
   assert.ok(events.filter(e=>e.op==='report').at(-1).elapsedMs<15000)
   weapons[a]=3
   team.step(state,now+=110);await turn()
   assert.equal(weapons[a],3)
   weapons[a]=0
   team.step(state,now+=110);await turn()
   assert.equal(weapons[a],1)
   assert.equal(shots.size,3)
   assert.ok(labels.some(n=>n.textContent==='测试'))
   assert.ok(labels.some(n=>n.textContent==='超长👩‍🚀名'))
   state.seats[a]=15000;state.meters[a].spent+=10010
   state.seats[b]=0;state.meters[b].spent+=20
   state.seats[c]=1210;state.meters[c].spent+=10;state.meters[c].won+=220
   team.step(state,now+=110);await turn()
   assert.equal(funded.length,3)
   assert.equal([...keys].some(k=>String(k).startsWith(String(b))||String(k).startsWith(String(c))),false)
   team.step(state,now+=1300);await turn()
   team.pause()
   assert.equal(keys.size,0)
   assert.equal(state.seats[player],500)
   team.finishAll();await turn()
   assert.deepEqual(events.filter(x=>x.done).map(x=>x.cash),[0,1210])
   const closes=events.filter(x=>x.op==='close')
   assert.equal(closes.length,1)
   assert.equal(closes[0].results.length,1)
   assert.equal(closes[0].results[0].cash,15000)
   assert.equal(closes[0].results[0].done,false)
   events.length=0
 }
})
test('the cabinet applies live settings and stops before returning the final counters',async()=>{
 let now=1000,weapon=0,power=10,fire=0,joined=false
 const events:any[]=[]
 const meter={deposited:0,spent:0,won:0}
 const state={seats:[0,0],meters:[{},meter]}
 const api={
   settings:()=>({weapon,power}),set:(_:number,value:number)=>{power=value},input(){},
   action:(_:number,value:number)=>{
     if(!value)weapon^=1
     else{meter.deposited+=value;state.seats[1]+=value}
   }
 }
 const offline=async(c:any)=>{
   events.push(c)
   if(c.op==='take'){
     if(joined)return {seats:[]}
     joined=true
     return {seats:[{seat:1,lease:'one',name:'玩家',limit:1000,power:10,minutes:0,target:0}]}
   }
   if(c.done)return {active:false}
   if(c.revision===1)return {active:true,release:true}
   return {active:true,settings:{revision:1,power:25,weapon:1,speed:3,target:2000,duration:120000}}
 }
 const scope:any={crypto,console,performance:{now:()=>now},window:{cabinet:{offline}},preparePair:async()=>api,
   document:{hidden:false,createElement:()=>({setAttribute(){},remove(){},append(){}}),querySelector:()=>({append(){}})}}
 vm.runInNewContext(files('team.js').replace(/^import .*$/gm,'').replaceAll('export function','function').replace('export async','async'),scope)
 const team=await scope.teamControls({demonState:()=>state,demonArena:()=>({angles:[0,0],targets:[{x:480,y:330}]}),
   demonTrigger:(_:number,mode:number)=>{fire=mode}},0)
 const step=async(ms:number)=>{team.step(state,now+=ms);await new Promise(resolve=>setImmediate(resolve))}
 await step(2100);await step(100);await step(100)
 assert.deepEqual([weapon,power,fire,meter.deposited],[1,25,3,1000])
 state.seats[1]-=25;meter.spent+=25
 await step(2000)
 assert.equal(fire,0)
 await step(100)
 state.seats[1]+=50;meter.won+=50
 await step(1300);await step(2000)
 assert.equal(fire,0)
 assert.deepEqual(events.filter(e=>e.done).map(e=>[e.cash,e.won,e.spent]),[[1025,50,25]])
})
test('money and receipts use only the selected seat, including tab closure and duplicate recovery',async()=>{
 const owner='player-4',state={seats:[9990,8900,17000,0],meters:Array.from({length:4},()=>({spent:0,won:0,deposited:0}))}
 const db=new Map<string,string>(),ranks:any[]=[]
 const key='dcity-wasm-wallet-v1',balance='game-adventure-coin-balance'
 const storage={getItem:(k:string)=>db.get(k)??null,setItem:(k:string,v:string)=>db.set(k,v),removeItem:(k:string)=>db.delete(k)}
 const shared:any={window:{CoinNetRank:{record:(...r:any[])=>ranks.push(r)}},location:{pathname:'/api/dcity/index.html'},localStorage:storage,browserLock:(fn:Function)=>Promise.resolve(fn()),readBrowser:()=>Number(db.get(balance)||0),writeBrowser:(v:number)=>db.set(balance,String(v))}
 vm.runInNewContext(readFileSync('public/shared/machine-return.js','utf8').replace(/^import .*/,'').replaceAll('export function','function'),shared)
 const effects:string[]=[]
 shared.window.cabinet={effect:(kind:string)=>effects.push(kind)}
 const g=files('game.js')
 const part=(start:string,end:string)=>g.slice(g.indexOf(start),g.indexOf(end,g.indexOf(start)+1))
 const scope:any={...shared,member:owner,seatCount:4,fishing:false,chosen:3,ready:true,owned:true,autoMode:0,fireAttempt:true,weapon:0,stopped:false,busy:false,closing:false,expired:false,selected:100,document:{hidden:false},power:10,row:null,journal:key,performance,crypto,
   frame:{contentWindow:{demonState:()=>state}},say(){},render(){},releaseAll(){},suspendControls(){},release(){},verify:async()=>{},
   team:{deposit:async(n:number)=>{state.seats[3]+=n;state.meters[3].deposited+=n}}}
 vm.runInNewContext(part('function save(next)','function render()')+part('function sample()','function syncSettings(')+part('async function deposit()','function press('),scope)
 db.set(balance,'500')
 await scope.deposit()
 assert.equal(db.get(balance),'400')
 state.seats[0]+=10000
 state.meters[0].won+=10000
 scope.reconcile(scope.sample())
 assert.deepEqual(effects,['coin'])
 state.seats[3]=120
 state.meters[3].spent=10;state.meters[3].won=30
 scope.reconcile(scope.sample())
 await scope.deposit()
 assert.equal(db.get(balance),'300')
 assert.deepEqual(effects,['coin','fire','win','coin'])
 assert.equal(scope.row.cash,220)
 state.seats[3]=40000
 assert.throws(()=>scope.reconcile(scope.sample()),/机台收支/)
 const id=scope.row.id
 await shared.returnMachine('dcity')
 await shared.returnMachine('dcity')
 assert.equal(db.get(balance),'520')
 assert.deepEqual(ranks,[[owner,id,200,220]])
 assert.equal(db.has(key),false)
 for(const [kind,before,actual] of [['deposit',520,420],['deposit',520,520],['refund',420,420],['refund',420,520]]){
   db.set(balance,String(actual))
   db.set(key,JSON.stringify({id:crypto.randomUUID(),cash:kind==='deposit'?0:100,invested:100,pending:{kind,amount:100,before}}))
   await shared.returnMachine('dcity')
   assert.equal(db.get(balance),'520')
   assert.equal(db.has(key),false)
 }
})


test('website session lock, focus changes, leave, reload recovery and manual refund',async()=>{
 const db=new Map<string,string>(),balance='game-adventure-coin-balance',key='dcity-wasm-wallet-v1'
 db.set(balance,'2500')
 const localStorage={getItem:(k:string)=>db.get(k)??null,setItem:(k:string,v:string)=>db.set(k,v),removeItem:(k:string)=>db.delete(k)}
 let held=false
 const locks={request:async(_k:string,_o:any,fn:Function)=>{
   if(held)return fn(null)
   held=true
   try{return await fn({})}finally{held=false}
 }}
 const turn=()=>new Promise(resolve=>setImmediate(resolve))
 async function page(){
   const nodes:any={},events:Record<string,Function[]>={}
   const querySelector=(k:string)=>k.startsWith('dialog[open]')?null:nodes[k]??={value:'10',style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){}}
   const addEventListener=(name:string,cb:Function)=>(events[name]??=[]).push(cb)
   const emit=async(name:string,event={})=>{for(const cb of events[name]||[])cb(event);await turn()}
   const state={seats:[0,0,0,0],deposited:0,spent:0,won:0,hud:true}
   const document={querySelector,getElementById:(id:string)=>querySelector('#'+id),querySelectorAll:()=>[],hidden:false,addEventListener}
   const settings=()=>({power:10,weapon:0})
   let amount=0,tick:Function|undefined
   const light={held:false,count:0}
   const wakeLock={request:async(kind:string)=>{
     assert.equal(kind,'screen')
     light.held=true;light.count++
     return {addEventListener(){},release:async()=>{light.held=false}}
   }}
   const frame={remove(){},contentWindow:{demonState:()=>structuredClone(state),demonSetup:settings,demonSettings:settings,demonPower:settings,demonWeapon:settings,demonCoin:(n:number)=>{amount=n},demonInput:(k:string,down:boolean)=>{if(k==='O'&&down){state.seats[0]+=amount;state.deposited+=amount}}}}
   const account={check:async()=>'member'}
   const window={addEventListener,cabinet:{slot:0,owner:'member',account:()=>account.check(),machine:{mount:async()=>frame,cancel(){}}}}
   const context:any={localStorage,window,document,navigator:{locks,wakeLock},clearTimeout,performance,crypto,BALANCE_KEY:balance,location:{pathname:'/api/dcity/index.html'},
     readBrowser:()=>Number(db.get(balance)),writeBrowser:(n:number)=>db.set(balance,String(n)),browserLock:(fn:Function)=>Promise.resolve(fn()),
     setInterval:(f:Function)=>{tick=f;return 1},clearInterval(){},setTimeout:(fn:Function)=>queueMicrotask(()=>fn()),enableTouch(){}}
   const wallet={...context}
   vm.runInNewContext(readFileSync('public/shared/machine-return.js','utf8').replace(/^import .*/,'').replaceAll('export function','function'),wallet)
   context.returnMachine=wallet.returnMachine
   vm.runInNewContext(files('game.js').replace(/^import .*$/gm,''),context)
   await turn()
   tick?.()
   await turn()
   return {nodes,document,emit,state,light,account,tick:()=>tick?.()}
 }
 const first=await page()
 await first.nodes['#deposit'].onclick()
 assert.equal(db.get(balance),'1500')
 const auto=first.nodes['#autoFire']
 assert.equal(auto.disabled,false)
 for(const speed of [1,2,3,0,1]){
   auto.onclick()
   assert.equal(auto.dataset.speed,String(speed))
 }
 await first.emit('keydown',{code:'KeyL',preventDefault(){}})
 await first.emit('keyup',{code:'KeyL'})
 assert.equal(auto.dataset.speed,'1')
 first.nodes['#raise'].onclick()
 first.tick()
 assert.equal(auto.dataset.speed,'1')
 await first.nodes['#weapon'].onclick()
 first.tick()
 assert.equal(auto.dataset.speed,'1')
 await first.emit('blur')
 assert.equal(auto.dataset.speed,'1')
 assert.equal(first.light.held,true)
 const requests=first.light.count
 first.document.hidden=true
 await first.emit('visibilitychange')
 first.tick()
 assert.equal(auto.dataset.speed,'1')
 assert.equal(first.light.held,false)
 first.state.spent=10
 first.tick()
 assert.equal(db.get(balance),'1500')
 first.state.seats[0]=990
 first.tick()
 assert.equal(JSON.parse(db.get(key)!).cash,990)
 first.document.hidden=false
 await first.emit('visibilitychange')
 first.tick()
 assert.equal(auto.dataset.speed,'1')
 assert.equal(first.light.held,true)
 assert.equal(first.light.count,requests+1)
 // A single failed account check must not unwind the seat or debit twice.
 const working=first.account.check
 first.account.check=async()=>{throw Error('unavailable')}
 await first.emit('visibilitychange')
 assert.equal(auto.dataset.speed,'1')
 assert.equal(first.nodes['#state'].textContent,'重新连接中')
 first.account.check=working
 await first.emit('online')
 first.tick()
 assert.equal(first.nodes['#state'].textContent,'浏览器运行中')
 assert.equal(auto.dataset.speed,'1')
 first.state.seats[0]=5
 first.state.spent=995
 first.tick()
 assert.equal(auto.disabled,true)
 assert.equal(first.light.held,false)
 assert.equal(auto.dataset.speed,'0')
 assert.equal(db.get(balance),'1500')
 const other=await page()
 assert.match(other.nodes['#heading'].textContent,/另一页/)
 assert.equal(db.get(balance),'1500')
 first.document.hidden=true
 await first.emit('visibilitychange')
 assert.equal(db.get(balance),'1500')
 // A last in-flight award is reconciled without restarting automatic fire.
 first.state.seats[0]=1000
 first.state.won=995
 first.tick()
 assert.equal(auto.dataset.speed,'0')
 await first.emit('pagehide')
 assert.equal(db.get(balance),'2500')
 assert.equal(db.has(key),false)
 const again=await page()
 await again.nodes['#deposit'].onclick()
 again.nodes['#refund'].onclick()
 await turn()
 await again.emit('pagehide')
 assert.equal(db.get(balance),'2500')
 assert.equal(held,false)
 db.set(balance,'1500')
 db.set(key,JSON.stringify({id:crypto.randomUUID(),member:'member',invested:1000,cash:1000}))
 const recovered=await page()
 assert.equal(db.get(balance),'2500')
 await recovered.emit('pagehide')
 assert.equal(db.get(balance),'2500')
})

test('12 hours of solo heartbeats tolerate missed packets but never play past a lost lease',async()=>{
 let now=1000000,pings=0,failed=false
 const token=crypto.randomUUID(),solos:Solo[]=[]
 const call=(op:string)=>dispatch([],'member',{op,token} as Parameters<typeof dispatch>[2],now,false,[],'member',solos)
 const gate=Object.assign(async(c:{op:string})=>{
   pings++
   if(failed||pings%19===0)throw Error('timeout')
   return call(c.op)
 },{startSolo:async()=>{call('soloStart');return {token}},endSolo:async()=>call('soloEnd')})
 const scope:any={window:{cabinet:{offline:gate}},Date:{now:()=>now},leaving:false,say(){},
   setInterval(){return 1},clearInterval(){},localStorage:{getItem:()=>null},journal:'test'}
 const js=files('game.js')
 vm.runInNewContext(js.slice(js.indexOf('let soloGuard='),js.indexOf('async function init()'))+
   '\nthis.guard=()=>soloGuard()',scope)
 await scope.withSoloSession(async()=>{
   for(let i=0;i<12*60*6;i++){
     now+=10000
     assert.equal(scope.guard(),false)
     await new Promise(resolve=>setImmediate(resolve))
     assert.equal(solos[0].token,token)
   }
   assert.ok(pings>2100)
   failed=true
   for(let i=0;i<8;i++){now+=10000;scope.guard();await new Promise(resolve=>setImmediate(resolve))}
   assert.equal(scope.guard(),true)
 })
 assert.equal(solos.length,0)
})

test('offline targeting needs a visible monster and a confirmed, non-horizontal cannon',()=>{
 const scope:any={Math:Object.create(Math)}
 vm.runInNewContext(files('team.js').split('export async function teamControls')[0].replace(/^import .*$/gm,'').replaceAll('export function','function'),scope)
 const bot={n:1,turn:0,fire:false,spent:0}
 const target={x:480,y:360}
 const aim=(yaw:number|null,targets=[target])=>scope.decideShot({...bot},{angles:[0,yaw],targets},1000)
 assert.equal(aim(null)[1],false)
 assert.equal(aim(0,[])[1],false)
 assert.equal(aim(0,[{x:1200,y:580}])[1],false)
 assert.equal(aim(0,[{x:480,y:665}])[1],false)
 assert.equal(aim(0)[1],true)
 for(const angle of [-90,-76,-59,59,76,90]){
   const [turn,fire]=aim(angle)
   assert.equal(turn,-Math.sign(angle))
   assert.equal(fire,false)
 }
 assert.equal(scope.decideShot({...bot,turn:1},{angles:[0,0],targets:[target]},1000)[1],false)
 const arena={angles:[0,0],targets:[target]}
 for(const [speed,rate] of [[0,1],[1,2],[3,3]]){
   const b={...bot,speed,rate:0}
   assert.equal(scope.decideShot(b,arena,0)[1],true)
   assert.equal(b.rate,rate)
 }
 let i=0
 scope.Math.random=()=>[0,0,.5,.5,.999,.999,.1,0][i++]
 const mixed={...bot,speed:2,rate:0}
 for(const [now,rate] of [[0,1],[1999,1],[2000,2],[5499,2],[5500,3],[10496,3],[10497,1]]){
   assert.equal(scope.decideShot(mixed,arena,now)[1],true)
   assert.equal(mixed.rate,rate)
 }
 assert.equal(i,8)
})

test('new offline signups default to a random weapon and mixed fire',()=>{
 const source=files('offline.js')
 assert.match(source,/<select name="weapon"><option value="-1">随机/)
 assert.match(source,/<select name="speed"><option value="2">混射/)
})

test('frame clock spaces native holds, 3x and 10x presses independently, without delayed shots',()=>{
 const source=files('guest.js')
 const scope:any={}
 vm.runInNewContext(source.slice(source.indexOf('function makeTriggers()'),source.indexOf('// Cabinet sends textured quads')),scope)
 const t=scope.makeTriggers()
 let now=0
 const edges=[[],[],[]] as number[][]
 const held=[false,false,false]
 const write=(seat:number)=>(on:boolean)=>{
   assert.notEqual(on,held[seat])
   if(on)edges[seat].push(now)
   held[seat]=on
 }
 for(let seat=0;seat<3;seat++)t.set(seat,seat+1,write(seat),0)
 for(now=1;now<3600;now++)t.frame(now)
 assert.deepEqual(edges[0],[0,1401,2802])
 assert.equal(edges[1].length,30)
 assert.equal(edges[2].length,100)
 t.set(1,0,write(1),now)
 now=9500;t.frame(now)
 assert.equal(edges[2].length,101)
 assert.equal(edges[1].length,30)
 for(let seat=0;seat<3;seat++)t.set(seat,0,write(seat),now)
 t.frame(10000)
 assert.deepEqual(held,[false,false,false])
 assert.equal(edges[2].length,101)
})

test('monster cues require stable sprites and match a disappearance to a recent award',()=>{
 const source=files('sound.js'),scope:any={}
 vm.runInNewContext(source.slice(source.indexOf('function monsterCues()'),source.indexOf('const monsterCue=')),scope)
 const cue=scope.monsterCues()
 const see=(at:number,n:number)=>cue({at,targets:Array(n).fill({size:175})},at)?.join(':')
 assert.equal(see(100,3),undefined)
 assert.equal(see(200,3),'spawn:175')
 for(let t=300;t<=1300;t+=100)assert.equal(see(t,3),undefined)
 assert.equal(see(1400,2),undefined)
 assert.equal(see(1500,3),undefined)
 cue(null,1550,true)
 assert.equal(see(1600,3),undefined)
 assert.equal(see(1700,2),undefined)
 assert.equal(see(1800,2),'defeat:175')
 assert.equal(see(1900,2),undefined)
 assert.equal(see(4500,0),undefined)
})

test('the inert guest opens its original audio once after HUD readiness, without mapped keys',()=>{
 const js=files('guest.js'),events:number[][]=[]
 const scope:any={hud:false,performance,Module:{_boxedwineEmscriptenMouseButton:(...args:number[])=>events.push(args)},window:{}}
 vm.runInNewContext(js.slice(js.indexOf('let wakeAt='),js.indexOf('window.demonInput=')),scope)
 scope.window.demonEnableAudio()
 assert.equal(events.length,0)
 scope.hud=true
 scope.window.demonEnableAudio()
 scope.window.demonEnableAudio()
 assert.deepEqual(events,[[1,0,4,4,0],[0,0,4,4,0]])
 scope.Module.boxedwineAudio={devices:new Map()}
 vm.runInNewContext('wakeAt=-Infinity',scope)
 scope.window.demonEnableAudio()
 assert.equal(events.length,2)
 assert.match(files('warm.js'),/audioFreq=22050/)
})

test('YLWQ toggles manual and auto without cycling through Dcity speed presets',()=>{
 const source=files('game.js')
 for(const fishing of [true,false]){
   const scope:any={fishing,autoMode:0,$:()=>({disabled:false}),release(){},stopAuto(){},backgroundMode(){},render(){},autoStep(){},say(){},window:{cabinet:{}}}
   vm.runInNewContext(source.slice(source.indexOf('function cycleAuto()'),source.indexOf('function releaseAll()')),scope)
   for(const value of fishing?[1,0,1,0]:[1,2,3,0]){
     scope.cycleAuto()
     assert.equal(scope.autoMode,value)
   }
 }
})
