import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {randomUUID} from 'node:crypto'

const script=readFileSync(new URL('../../public/arcade-mahjong/wlcc-wallet.js',import.meta.url),'utf8')
async function flush(){for(let i=0;i<80;i++)await Promise.resolve()}
function setup(balance:number,options:{memberBalance?:number;entries?:Map<string,string>;server?:any;holdRegistration?:boolean;loseReserveAck?:boolean}={}){
 const entries=options.entries||new Map([['game-adventure-coin-balance',String(balance)]])
 const server=options.server||{balance:options.memberBalance??0,accepted:new Set<string>(),reserves:new Map<string,string>(),activations:new Map<string,string>()}
 let pulses=0,clock=1000,failClaimSave=false,registrationReleased=!options.holdRegistration,reserveAckLost=!!options.loseReserveAck,accountCalls=0,reserveCalls=0
 const deferred:Array<()=>void>=[],intervals:Array<()=>void>=[],events:Record<string,()=>void>={}
 const member=options.memberBalance===undefined?null:{id:'member',coinBalance:server.balance}
 const status={textContent:'',style:{display:''}}
 const window:Record<string,any>={__arcadeGame:{loaded:true,paused:false,pulsePaidCoin(){pulses++}},addEventListener:(name:string,fn:()=>void)=>{events[name]=fn},dispatchEvent(){}}
 const storage={getItem:(key:string)=>entries.get(key)??null,setItem:(key:string,value:string)=>{if(failClaimSave&&key.startsWith('raiden-weekly-claim:')&&JSON.parse(value).state==='done'){failClaimSave=false;throw Error('simulated storage failure')}entries.set(key,value)}}
 const fetch=async(url:string,options?:{body:string})=>{
  if(url==='/api/member'){accountCalls++;return{ok:true,json:async()=>({member})}}
  const body=JSON.parse(options!.body)
  if(body.action==='visit')return{ok:true,json:async()=>({ok:true})}
  if(body.action==='coin-stock')return{ok:true,json:async()=>({tickets:[...server.reserves.keys()]})}
  if(body.action==='coin-reserve'){
   reserveCalls++
   let tickets=body.tickets.filter((id:string)=>server.reserves.has(id))
   if(!tickets.length){const count=Math.min(server.balance,body.tickets.length);if(!count)return{ok:false,status:409,json:async()=>({error:'网站游戏币不足'})};server.balance-=count;tickets=body.tickets.slice(0,count);for(const id of tickets)server.reserves.set(id,body.device)}
   if(reserveAckLost){reserveAckLost=false;throw Error('lost reserve acknowledgement')}
   return{ok:true,json:async()=>({tickets,balance:server.balance})}
  }
  if(body.action==='coin-activate'){server.activations.set(body.ticket,body.requestId);server.reserves.delete(body.ticket);return{ok:true,json:async()=>({ticket:body.ticket})}}
  if(body.action==='coin'){
   server.accepted.add(body.requestId)
   if(!registrationReleased)await new Promise<void>(resolve=>deferred.push(resolve))
   return{ok:true,json:async()=>({ticket:body.requestId})}
  }
  return{ok:true,json:async()=>({destination:'browser',amount:1000,receipt:'award'})}
 }
 runInNewContext(script,{AbortSignal,window,localStorage:storage,crypto:{randomUUID},navigator:{},document:{hidden:false,getElementById:()=>status,querySelector:()=>null},fetch,Date:{now:()=>clock},setTimeout(){return 0},setInterval(fn:()=>void){intervals.push(fn);return 0},CustomEvent:class{}})
 return{window,entries,server,status,pulses:()=>pulses,accountCalls:()=>accountCalls,reserveCalls:()=>reserveCalls,failFinalClaimSave:()=>{failClaimSave=true},release:async()=>{registrationReleased=true;deferred.splice(0).forEach(fn=>fn());await flush()},start:async()=>{events.load();await flush()},tick:async(ms=250)=>{for(let t=0;t<ms;t+=250){clock+=250;intervals.forEach(fn=>fn());await flush()}}}
}

test('WLCC guest coin enters locally without requesting a member coin receipt',async()=>{
 const t=setup(3);await t.start();await t.window.requestRaidenCoin();
 assert.equal(t.entries.get('game-adventure-coin-balance'),'2');assert.equal(t.pulses(),1);assert.equal(t.server.accepted.size,0);
 await t.tick(1000);assert.equal(t.pulses(),1);assert.equal(t.server.accepted.size,0);
});

test('browser-only never reserves member tickets on empty browser',async()=>{const t=setup(0,{memberBalance:1500});await t.start();await t.tick(10000);await t.window.requestRaidenCoin();assert.equal(t.server.balance,1500);assert.equal(t.pulses(),0);assert.equal(t.reserveCalls(),0)});
