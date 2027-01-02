import type { DatabaseLike } from './postgres-d1.server'
import { VipError } from './mu-vip.server'

const ttl=125000, interval=600000
let ready:Promise<void>|undefined
function init(db:DatabaseLike){
 return ready??=(async()=>{
  await db.prepare(`CREATE TABLE IF NOT EXISTS mu_hires (
   id TEXT PRIMARY KEY, owner TEXT NOT NULL, role TEXT NOT NULL, title TEXT NOT NULL,
   portrait TEXT NOT NULL, actor TEXT NOT NULL, listed INTEGER NOT NULL, updated BIGINT NOT NULL,
   renter TEXT UNIQUE, lease TEXT, until_ms BIGINT NOT NULL DEFAULT 0, paid_at BIGINT NOT NULL DEFAULT 0,
   UNIQUE(owner,role))`).run()
  await db.prepare('CREATE TABLE IF NOT EXISTS mu_hire_growth (owner TEXT NOT NULL, role TEXT NOT NULL, job INTEGER NOT NULL, base INTEGER NOT NULL, initial BIGINT NOT NULL, level INTEGER NOT NULL, xp BIGINT NOT NULL, PRIMARY KEY(owner,role))').run()
  await db.prepare('CREATE TABLE IF NOT EXISTS mu_hire_rewards (id TEXT PRIMARY KEY, owner TEXT NOT NULL, role TEXT NOT NULL, gem INTEGER NOT NULL, earned BIGINT NOT NULL, claim TEXT, expires BIGINT DEFAULT 0)').run()
  await db.prepare('CREATE TABLE IF NOT EXISTS mu_raid_receipts (token TEXT PRIMARY KEY, owner TEXT NOT NULL, result TEXT NOT NULL, stamp BIGINT NOT NULL)').run()
  await db.prepare('CREATE INDEX IF NOT EXISTS mu_raid_expiry ON mu_raid_receipts(stamp)').run()
  if(typeof process!=='undefined'&&process.env.VPS_ENV!=='production')await db.prepare('DROP INDEX IF EXISTS mu_one_raid').run()
  await db.prepare('CREATE TABLE IF NOT EXISTS mu_raids (id TEXT PRIMARY KEY, seed INTEGER NOT NULL, bless INTEGER NOT NULL, soul INTEGER NOT NULL, started BIGINT NOT NULL, dispatch TEXT UNIQUE)').run()
  await db.prepare('CREATE TABLE IF NOT EXISTS mu_raid_ticket (owner TEXT NOT NULL, id TEXT NOT NULL, token TEXT UNIQUE, role TEXT, seed INTEGER, expires BIGINT, PRIMARY KEY(owner,id))').run()
  await db.prepare('CREATE INDEX IF NOT EXISTS mu_hire_inbox ON mu_hire_rewards(owner,role,earned)').run()
 })().catch(e=>{ready=undefined;throw e})
}
function ensure(ok:unknown,message='雇佣信息无效'):asserts ok{if(!ok)throw new VipError(message)}
export function snapshot(raw:string){
 ensure(typeof raw==='string' && raw.length===6480)
 const src=Uint8Array.from(atob(raw),c=>c.charCodeAt(0))
 const v=new DataView(src.buffer)
 ensure(src.length===4860 && v.getUint16(30,true)>0 && v.getUint16(30,true)<=1000 && src[32]>>4<=3 && (src[32]&15)<=2)
 ensure([48,52,56,60].every(i=>v.getUint32(i,true)<=1000000))
 // Only combat data is shared. Never send account names, bag contents or currency.
 const out=new Uint8Array(4860)
 out.set(src.slice(30,33),30)
 out.set(src.slice(40,44),40)
 out.set(src.slice(48,208),48)
 for(let i=88;i<208;i+=10)if(out[i]!==255||out[i+9]!==255)out.fill(0,i+3,i+7)
 out.fill(255,208,848)
 out.set(src.slice(848,1028),848)
 out.set([0,145,128,0],1028)
 out.set(src.slice(1044,1094),1044)
 out.fill(255,1098,1306)
 out.set(src.slice(4856),4856)
 return btoa(String.fromCharCode(...out))
}
function stats(save:string){
 const b=Uint8Array.from(atob(save),c=>c.charCodeAt(0)),v=new DataView(b.buffer)
 return {job:b[32]>>4,level:v.getUint16(30,true),values:[48,52,56,60,68,76].map(i=>v.getUint32(i,true))}
}
type Contract={id:string;role:string;owner:string;actor:string;title:string;portrait:string;until_ms:number;paid_at:number}
export async function hireAction(db:DatabaseLike,owner:string,b:any){
 ensure(b.realm==='pocket'&&typeof b.role==='string'&&/^[A-Za-z0-9_-]{1,10}$/.test(b.role))
 await init(db)
 const now=Date.now(),role=b.role,op=b.op
 if(typeof op==='string'&&op.startsWith('raid'))return raidAction(db,owner,b,now)
 if(op==='locks'){
  const rows=await db.prepare('SELECT role,title,until_ms,listed FROM mu_hires WHERE owner=? AND listed IN (1,2)').bind(owner).all<{role:string;title:string;until_ms:number;listed:number}>()
  const growth=await db.prepare('SELECT role,job,base,initial,level,xp FROM mu_hire_growth WHERE owner=?').bind(owner).all()
  return {growth:growth.results,locks:rows.results.map(r=>({role:r.role,title:r.title,raid:r.listed===2,busy:Number(r.until_ms)>now}))}
 }
 if(op==='list'){
  const page=Math.max(0,Math.min(10000,Number(b.page)|0))
  const rows=await db.prepare('SELECT id,owner,role,title,portrait,actor,until_ms FROM mu_hires WHERE listed=1 ORDER BY updated DESC,id LIMIT 7 OFFSET ?').bind(page*6).all<Contract>()
  const mine=await db.prepare('SELECT id FROM mu_hires WHERE owner=? AND role=? AND listed=1').bind(owner,role).first()
  return {listed:!!mine,more:rows.results.length>6,rows:rows.results.slice(0,6).map(r=>({id:r.id,title:r.title,portrait:r.portrait,mine:r.owner===owner,busy:Number(r.until_ms)>now,...stats(r.actor)}))}
 }
 if(op==='publish'){
  ensure(typeof b.title==='string'&&/^[一-鿿A-Za-z0-9_-]{1,10}$/.test(b.title))
  ensure(typeof b.portrait==='string'&&b.portrait.length<165000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(b.portrait))
  const actor=snapshot(b.actor)
  const result=await db.prepare(`INSERT INTO mu_hires (id,owner,role,title,portrait,actor,listed,updated) VALUES (?,?,?,?,?,?,1,?)
   ON CONFLICT(owner,role) DO UPDATE SET title=excluded.title,portrait=excluded.portrait,actor=excluded.actor,listed=1,updated=excluded.updated WHERE mu_hires.listed<>2 AND mu_hires.until_ms<=?`).bind(crypto.randomUUID(),owner,role,b.title,b.portrait,actor,now,now).run()
  ensure(result.meta.changes,'出战中，结束后可更新形象')
  await db.prepare('DELETE FROM mu_hire_growth WHERE owner=? AND role=?').bind(owner,role).run()
  return {ok:true}
 }
 if(op==='remove'){
  const removed=await db.prepare('UPDATE mu_hires SET listed=0 WHERE listed=1 AND owner=? AND role=? AND until_ms<=?').bind(owner,role,now).run()
  ensure(removed.meta.changes,'该角色正在受雇，结束后可撤回')
  return {ok:true}
 }
 if(op==='inbox'){
  const token=crypto.randomUUID()
  const row=await db.prepare(`UPDATE mu_hire_rewards SET claim=?,expires=? WHERE id=(SELECT id FROM mu_hire_rewards WHERE owner=? AND role=? ORDER BY earned,id LIMIT 1) AND expires<=? RETURNING id,gem`).bind(token,now+60000,owner,role,now).first<{id:string;gem:number}>()
  return row?{...row,token}:{}
 }
 if(op==='ack'){
  await db.prepare('DELETE FROM mu_hire_rewards WHERE owner=? AND role=? AND id=? AND claim=?').bind(owner,role,b.id,b.token).run()
  return {ok:true}
 }
 ensure(!!db.transaction && typeof b.id==='string' && /^[a-f0-9-]{36}$/.test(b.id))
 return db.transaction(async tx=>{
  if(op==='reserve'){
   await tx.prepare('UPDATE mu_hires SET renter=NULL,lease=NULL WHERE renter=? AND until_ms<=?').bind(owner,now).run()
   const token=crypto.randomUUID()
   const row=await tx.prepare(`UPDATE mu_hires SET renter=?,lease=?,until_ms=?,paid_at=0 WHERE id=? AND owner<>? AND listed=1 AND until_ms<=? AND NOT EXISTS (SELECT 1 FROM mu_hires WHERE renter=?) RETURNING title,actor`).bind(owner,token,now+60000,b.id,owner,now,owner).first<{title:string;actor:string}>()
   ensure(row,'角色已被雇佣或你已有雇员')
   return {...row,token}
  }
  ensure(typeof b.token==='string'&&['start','pulse','stop'].includes(op))
  const row=await tx.prepare('UPDATE mu_hires SET until_ms=until_ms WHERE id=? AND renter=? AND lease=? AND until_ms>? RETURNING owner,role,paid_at,actor').bind(b.id,owner,b.token,now).first<Contract>()
  ensure(row,'雇佣已结束')
  let paid=Number(row.paid_at)
  if(!paid && op==='start')paid=now
  ensure(paid||op==='stop','尚未出战')
  if(paid&&b.growth&&(op==='pulse'||op==='stop')){
   const {level,xp}=b.growth
   const raw=Uint8Array.from(atob(row.actor),c=>c.charCodeAt(0)),v=new DataView(raw.buffer)
   const previous=v.getUint16(30,true),prior=v.getUint32(40,true)
   const threshold=(n:number)=>Math.floor((4294967295*.95/64000000)*(n**3-(n>=400?(n-1)**3:0)))
   const lower=level<400?threshold(level-1):0
   if(Number.isInteger(level)&&level>=previous&&level<=1000&&Number.isInteger(xp)&&xp>=lower&&xp<=threshold(level)&&(level>previous||xp>prior)){
    v.setUint16(30,level,true);v.setUint32(40,xp,true)
    await tx.prepare('UPDATE mu_hires SET actor=? WHERE id=?').bind(btoa(String.fromCharCode(...raw)),b.id).run()
    await tx.prepare('INSERT INTO mu_hire_growth(owner,role,job,base,initial,level,xp) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner,role) DO UPDATE SET level=excluded.level,xp=excluded.xp').bind(row.owner,row.role,raw[32],previous,prior,level,xp).run()
   }
  }
  if(paid && now-paid>=interval){
   paid+=interval
   await tx.prepare('INSERT INTO mu_hire_rewards(id,owner,role,gem,earned) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),row.owner,row.role,crypto.getRandomValues(new Uint8Array(1))[0]%2+13,paid).run()
  }
  if(op==='stop')await tx.prepare('UPDATE mu_hires SET renter=NULL,lease=NULL,until_ms=0,paid_at=0 WHERE id=?').bind(b.id).run()
  else await tx.prepare('UPDATE mu_hires SET paid_at=?,until_ms=? WHERE id=?').bind(paid,now+ttl,b.id).run()
  return {ok:true}
 })
}

const maps=[0,1,2,3,4,6,7,8,10,17,18,19,20,21,22]
type Raid={id:string;role:string;owner:string;actor:string;title:string;seed:number;bless:number;soul:number;started:number;dispatch:string}
const random=(n:number)=>crypto.getRandomValues(new Uint32Array(1))[0]%n
function locationOf(r:Raid,now:number){
 const hours=Math.floor((now-Number(r.started))/3600000)
 let state=r.seed>>>0
 const order=maps.slice()
 for(let i=order.length-1;i>0;i--){
  state=(Math.imul(state,1664525)+1013904223)>>>0
  const j=(state>>>8)%(i+1)
  ;[order[i],order[j]]=[order[j],order[i]]
 }
 const seed=(r.seed+hours*7919)%2147483646+1
 return {seed,map:order[hours%order.length],next:Number(r.started)+(hours+1)*3600000}
}
const raidSQL='SELECT h.id,h.owner,h.role,h.actor,h.title,r.seed,r.bless,r.soul,r.started,r.dispatch FROM mu_hires h JOIN mu_raids r ON h.id=r.id WHERE h.listed=2'
async function raidAction(db:DatabaseLike,owner:string,b:any,now:number){
 const {role,op}=b
 ensure(db.transaction)
 if(op==='raidStatus'){
  const rows=await db.prepare(raidSQL.replace('h.actor,','')+' AND h.owner=? ORDER BY r.started,h.id').bind(owner).all<Raid>()
  return {raids:rows.results.map(r=>({role:r.role,title:r.title,bless:r.bless,soul:r.soul,dispatch:r.dispatch,...locationOf(r,now)}))}
 }
 return db.transaction(async tx=>{
  if(op==='raidSend'){
   ensure(/^[a-f0-9-]{36}$/.test(b.dispatch)&&/^[一-鿿A-Za-z0-9_-]{1,10}$/.test(b.title))
   const actor=snapshot(b.actor)
   if(await tx.prepare('SELECT token FROM mu_raid_receipts WHERE owner=? AND token=?').bind(owner,b.dispatch).first())return {ok:true}
   const prev=await tx.prepare(raidSQL+' AND h.owner=? AND h.role=?').bind(owner,role).first<Raid>()
   if(prev){ensure(prev.dispatch===b.dispatch,'该角色已派出');return {ok:true}}
   const row=await tx.prepare(`INSERT INTO mu_hires(id,owner,role,title,portrait,actor,listed,updated) VALUES(?,?,?,?,'',?,2,?)
    ON CONFLICT(owner,role) DO UPDATE SET actor=excluded.actor,title=excluded.title,listed=2,updated=excluded.updated WHERE mu_hires.listed=0 AND mu_hires.until_ms<=? RETURNING id`).bind(crypto.randomUUID(),owner,role,b.title,actor,now,now).first<{id:string}>()
   ensure(row,'请先撤回雇佣')
   await tx.prepare('INSERT INTO mu_raid_receipts(token,owner,result,stamp) VALUES(?,?,?,?)').bind(b.dispatch,owner,'sent',now).run()
   await tx.prepare('INSERT INTO mu_raids(id,seed,bless,soul,started,dispatch) VALUES(?,?,10,10,?,?)').bind(row.id,random(2000000000),now,b.dispatch).run()
   return {ok:true}
  }
  if(op==='raidWorld'){
   ensure(Number.isInteger(b.map))
   const rows=await tx.prepare(raidSQL.replace('h.actor,','')+' AND h.owner<>? ORDER BY h.id').bind(owner).all<Raid>()
   const world=[]
   for(const r of rows.results){
    const pos=locationOf(r,now)
    if(world.length>=32)break
    if(pos.map!==b.map)continue
    const look=await tx.prepare('SELECT actor FROM mu_hires WHERE id=? AND listed=2').bind(r.id).first<{actor:string}>()
    if(!look)continue
    const current=await tx.prepare('SELECT token FROM mu_raid_ticket WHERE owner=? AND id=? AND role=? AND seed=? AND expires>?').bind(owner,r.id,role,pos.seed,now).first<{token:string}>()
    const token=current?.token||crypto.randomUUID()
    await tx.prepare('INSERT INTO mu_raid_ticket(owner,id,token,role,seed,expires) VALUES(?,?,?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET token=excluded.token,role=excluded.role,seed=excluded.seed,expires=excluded.expires').bind(owner,r.id,token,role,pos.seed,now+180000).run()
    world.push({...pos,id:r.id,token,title:r.title,combat:look.actor.slice(0,1744)})
   }
   return {world,now}
  }
  ensure(['raidRecall','raidWin','raidLoss'].includes(op))
  const recall=op==='raidRecall'
  const id=recall?(await tx.prepare('SELECT id FROM mu_hires WHERE owner=? AND role=? AND listed=2').bind(owner,role).first<{id:string}>())?.id:b.id
  ensure(typeof id==='string','角色已返回')
  if(!recall){
   ensure(typeof b.token==='string'&&/^[a-f0-9-]{36}$/.test(b.token))
   const done=await tx.prepare('SELECT result FROM mu_raid_receipts WHERE owner=? AND token=?').bind(owner,b.token).first<{result:string}>()
   if(done&&done.result!=='sent')return JSON.parse(done.result)
  }
  const row=await tx.prepare('UPDATE mu_raids SET seed=seed WHERE id=? RETURNING seed').bind(id).first()
  ensure(row,'抢劫已结束')
  const r=await tx.prepare(raidSQL+' AND h.id=?').bind(id).first<Raid>()
  ensure(r)
  let bless=0,soul=0
  if(recall)ensure(r.owner===owner&&r.role===role)
  else{
   ensure(r.owner!==owner)
   const ticket=await tx.prepare('DELETE FROM mu_raid_ticket WHERE owner=? AND id=? AND role=? AND token=? AND seed=? AND expires>? RETURNING id').bind(owner,id,role,b.token,locationOf(r,now).seed,now).first()
   ensure(ticket,'劫匪已换位，本次不结算')
   if(op==='raidLoss'){
    const gems=b.gems??[b.gem]
    ensure(Array.isArray(gems)&&gems.length>=1&&gems.length<=5&&gems.every((g:unknown)=>g===13||g===14))
    for(const gem of gems)if(gem===13)r.bless++;else r.soul++
   }else{
    const n=Math.min(r.bless+r.soul,3+random(3))
    for(let i=0;i<n;i++)if(random(r.bless+r.soul)<r.bless){r.bless--;bless++}else{r.soul--;soul++}
    const oldMap=locationOf(r,now).map
    do{r.seed=random(2000000000)}while(locationOf({...r,started:now},now).map===oldMap)
    r.started=now
   }
  }
  async function deliver(account:string,name:string,a:number,z:number){
   for(let i=0;i<a+z;i++)await tx.prepare('INSERT INTO mu_hire_rewards(id,owner,role,gem,earned) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),account,name,i<a?13:14,now).run()
  }
  await deliver(owner,role,bless,soul)
  if(recall||r.bless+r.soul<3){
   await deliver(r.owner,r.role,r.bless,r.soul)
   await tx.prepare('UPDATE mu_hires SET listed=0 WHERE id=?').bind(id).run()
   await tx.prepare('DELETE FROM mu_raid_ticket WHERE id=?').bind(id).run()
   await tx.prepare('DELETE FROM mu_raids WHERE id=?').bind(id).run()
  }else await tx.prepare('UPDATE mu_raids SET bless=?,soul=?,seed=?,started=? WHERE id=?').bind(r.bless,r.soul,r.seed,r.started,id).run()
  const result={ok:true,bless,soul}
  if(!recall){
   await tx.prepare('INSERT INTO mu_raid_receipts(token,owner,result,stamp) VALUES(?,?,?,?)').bind(b.token,owner,JSON.stringify(result),now).run()
  }
  return result
 })
}
