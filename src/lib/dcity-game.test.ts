import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {serveDcity} from './dcity-assets.server.ts'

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
   const team=await scope.teamControls({demonState:()=>state,document:{querySelectorAll:()=>[]}},player)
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
 const scope:any={...shared,member:owner,chosen:3,ready:true,owned:true,fireAttempt:true,stopped:false,busy:false,closing:false,expired:false,selected:100,document:{hidden:false},power:10,row:null,journal:key,performance,crypto,
   frame:{contentWindow:{demonState:()=>state}},say(){},render(){},releaseAll(){},release(){},verify:async()=>{},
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
   const querySelector=(k:string)=>nodes[k]??={value:'10',style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){}}
   const addEventListener=(name:string,cb:Function)=>(events[name]??=[]).push(cb)
   const emit=async(name:string,event={})=>{for(const cb of events[name]||[])cb(event);await turn()}
   const state={seats:[0,0,0,0],deposited:0,spent:0,won:0,hud:true}
   const document={querySelector,getElementById:(id:string)=>querySelector('#'+id),querySelectorAll:()=>[],hidden:false,addEventListener}
   const settings=()=>({power:10,weapon:0})
   let amount=0,tick:Function|undefined
   const frame={remove(){},contentWindow:{demonState:()=>structuredClone(state),demonSetup:settings,demonSettings:settings,demonCoin:(n:number)=>{amount=n},demonInput:(k:string,down:boolean)=>{if(k==='O'&&down){state.seats[0]+=amount;state.deposited+=amount}}}}
   const window={addEventListener,cabinet:{slot:0,owner:'member',account:async()=>'member',machine:{mount:async()=>frame,cancel(){}}}}
   const context:any={localStorage,window,document,navigator:{locks},performance,crypto,BALANCE_KEY:balance,location:{pathname:'/api/dcity/index.html'},
     readBrowser:()=>Number(db.get(balance)),writeBrowser:(n:number)=>db.set(balance,String(n)),browserLock:(fn:Function)=>Promise.resolve(fn()),
     setInterval:(f:Function)=>{tick=f;return 1},clearInterval(){},setTimeout:(fn:Function)=>queueMicrotask(()=>fn()),enableTouch(){}}
   const wallet={...context}
   vm.runInNewContext(readFileSync('public/shared/machine-return.js','utf8').replace(/^import .*/,'').replaceAll('export function','function'),wallet)
   context.returnMachine=wallet.returnMachine
   vm.runInNewContext(files('game.js').replace(/^import .*$/gm,''),context)
   await turn()
   tick?.()
   await turn()
   return {nodes,document,emit}
 }
 const first=await page()
 await first.nodes['#deposit'].onclick()
 assert.equal(db.get(balance),'1500')
 const other=await page()
 assert.match(other.nodes['#heading'].textContent,/另一页/)
 assert.equal(db.get(balance),'1500')
 first.document.hidden=true
 await first.emit('visibilitychange')
 assert.equal(db.get(balance),'1500')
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
