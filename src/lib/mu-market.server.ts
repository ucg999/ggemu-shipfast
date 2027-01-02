import type { DatabaseLike } from './postgres-d1.server'
import { VipError, pocketDelta } from './mu-vip.server'
import { snapshot } from './mu-hire.server'

const schema=[
 'CREATE TABLE IF NOT EXISTS mu_market (id TEXT PRIMARY KEY, seller TEXT NOT NULL, hero TEXT NOT NULL, title TEXT NOT NULL, actor TEXT NOT NULL, item TEXT NOT NULL, serial TEXT NOT NULL, currency TEXT NOT NULL, price INTEGER NOT NULL, created BIGINT NOT NULL, expires BIGINT NOT NULL, state TEXT NOT NULL, buyer TEXT, purchase TEXT UNIQUE, recipient TEXT)',
 'CREATE INDEX IF NOT EXISTS mu_market_open ON mu_market(state,expires,seller)',
 'CREATE INDEX IF NOT EXISTS mu_market_serial ON mu_market(seller,serial)',
 'CREATE TABLE IF NOT EXISTS mu_market_mail (id TEXT PRIMARY KEY, owner TEXT NOT NULL, hero TEXT NOT NULL, item TEXT, currency TEXT, amount INTEGER NOT NULL, reason TEXT NOT NULL, created BIGINT NOT NULL, claim TEXT, delivered INTEGER DEFAULT 0)',
 'CREATE INDEX IF NOT EXISTS mu_market_inbox ON mu_market_mail(owner,hero,delivered,created)'
]
let ready:Promise<void>|undefined
function check(ok:unknown,msg='交易参数不正确'):asserts ok{if(!ok)throw new VipError(msg)}
type Offer={id:string;seller:string;hero:string;title:string;actor:string;item:string;price:number;currency:string;expires:number;state:string;buyer:string;purchase:string;recipient:string}
type Open=(data:string)=>Promise<Record<string,string>>
const uuid=(s:unknown)=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s)
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const encode=(x:Uint8Array)=>btoa(String.fromCharCode(...x))
function validateItem(x:Uint8Array){
 const i=x[0]+((x[7]&128)<<1)+((x[9]>>4)<<9)
 const section=i<512?i>>5:Math.floor((i-512)/480),level=(x[1]>>3)&15
 check(x.length===10&&x.slice(3,7).some(Boolean)&&(section<=12||[424,425,428,429,461,462,464,470].includes(i)||(i===430&&level>=6&&level<=9)),'该物品不能上架')
 return i+'-'+encode(x.slice(3,7))
}
async function proof(b:any,open:Open){
 try{
  const [a,z]=await Promise.all([open(b.before),open(b.after)])
  if(b.op==='post'){
   const name='char_'+b.role+'.dat',before=bytes(a[name]),after=bytes(z[name])
   check([before,after].every(x=>x.length===4860&&String.fromCharCode(...x.slice(19,30)).split('\0')[0]===b.role))
   check(Number.isInteger(b.slot)&&b.slot>=12&&b.slot<76)
   const at=88+b.slot*10,x=before.slice(at,at+10)
   check(encode(x)===b.item&&after.slice(at,at+10).every(v=>v===255))
   return {serial:validateItem(x),actor:snapshot(z[name]).slice(0,1744)}
  }
  const old=bytes(a['gems.dat']),next=bytes(z['gems.dat'])
  check(old.length===20&&next.length===20)
  const offset=b.currency==='bless'?4:8
  check(new DataView(old.buffer).getUint32(offset,true)-new DataView(next.buffer).getUint32(offset,true)===b.price)
 }catch{throw new VipError('存档扣款校验失败，请重新查看交易市场')}
}
export async function marketAction(db:DatabaseLike,owner:string,b:any,open:Open,coins:DatabaseLike=db){
 check(b.realm==='pocket'&&owner&&typeof b.role==='string'&&/^[a-zA-Z0-9_-]{1,10}$/.test(b.role)&&db.transaction)
 const {op,role,id,price,currency,token}=b,now=Date.now()
 await (ready??=(async()=>{for(const sql of schema)await db.prepare(sql).run()})().catch(e=>{ready=undefined;throw e}))
 if(op==='stands'){
  const rows=await db.prepare("SELECT id,seller,title,actor,expires FROM mu_market WHERE state='open' AND expires>? ORDER BY created,id LIMIT 80").bind(now).all<Offer>()
  const seen=new Set<string>()
  return {stands:rows.results.filter(r=>!seen.has(r.seller)&&seen.add(r.seller)).slice(0,8).map(r=>({id:r.id,title:r.title,actor:r.actor,expires:Number(r.expires)}))}
 }
 if(op==='browse'){
  const offset=Math.max(0,Number(b.offset)|0)
  const rows=await db.prepare("SELECT id,seller,title,item,currency,price,expires FROM mu_market WHERE state='open' AND expires>? ORDER BY created DESC,id LIMIT 201 OFFSET ?").bind(now,offset).all<Offer>()
  return {more:rows.results.length>200,rows:rows.results.slice(0,200).map(({seller,item,...r})=>{
   const x=bytes(item);x.fill(0,3,7)
   return {...r,item:encode(x),mine:seller===owner,expires:Number(r.expires)}
  })}
 }
 check(uuid(id)||op==='inbox')
 if(op==='post'||op==='buy')check(['coin','bless','soul'].includes(currency)&&Number.isInteger(price)&&price>=1&&price<=(currency==='coin'?999999:999))
 const verified=op==='post'||op==='buy'&&currency!=='coin'?await proof(b,open):undefined
 // Commit the reservation before touching the wallet. Both balance changes
 // share a member transaction. Recover interrupted deliveries from its receipt.
 async function settle(r:Offer,recover:boolean){
  check(coins.transaction)
  const receipt='mu:market:'+r.id
  const paid=await coins.transaction(async wallet=>{
   for(const member of [r.buyer,r.seller].sort()){
    check(await wallet.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING id').bind(member).first(),'账号不可用')
   }
   const current=await db.prepare('SELECT state,purchase FROM mu_market WHERE id=?').bind(r.id).first<Offer>()
   if(current?.purchase!==r.purchase||current.state!=='pending')return current?.purchase===r.purchase&&current.state==='sold'
   if(recover){
    const found=await wallet.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(r.buyer,'mu:zone:'+receipt+':out').first()
    if(!found){
     await db.prepare("UPDATE mu_market SET state='open',buyer=NULL,purchase=NULL,recipient=NULL WHERE id=? AND purchase=? AND state='pending'").bind(r.id,r.purchase).run()
     return false
    }
   }
   await pocketDelta(wallet,r.buyer,receipt+':out',-r.price,'MU 市场购买')
   await pocketDelta(wallet,r.seller,receipt+':in',r.price,'MU 摆摊收入')
   return true
  })
  if(!paid)return false
  await db.transaction!(async tx=>{
   const sold=await tx.prepare("UPDATE mu_market SET state='sold' WHERE id=? AND purchase=? AND state='pending' RETURNING id").bind(r.id,r.purchase).first()
   if(!sold)return
   const item=bytes(r.item)
   crypto.getRandomValues(item.subarray(3,7));item[3]|=128
   await tx.prepare("INSERT INTO mu_market_mail(id,owner,hero,item,amount,reason,created) VALUES(?,?,?,?,1,'购买成功',?)").bind(r.id,r.buyer,r.recipient,encode(item),now).run()
  })
  return true
 }
 if(op==='inbox'){
  const pending=await db.prepare("SELECT * FROM mu_market WHERE (buyer=? OR seller=?) AND state='pending' LIMIT 10").bind(owner,owner).all<Offer>()
  for(const row of pending.results)await settle(row,true)
 }
 if(op==='buy'&&currency==='coin'){
  check(uuid(token))
  const row=await db.transaction(async tx=>{
   const r=await tx.prepare('SELECT * FROM mu_market WHERE id=?').bind(id).first<Offer>()
   check(r&&r.seller!==owner&&r.price===price&&r.currency===currency,'不能购买本人商品或价格已变化')
   if(r.purchase===token&&r.buyer===owner&&r.recipient===role)return r
   check(r.state==='open'&&Number(r.expires)>now,'商品已售出或已下架')
   await tx.prepare("UPDATE mu_market SET state='pending',buyer=?,purchase=?,recipient=? WHERE id=?").bind(owner,token,role,id).run()
   return {...r,buyer:owner,purchase:token,recipient:role,state:'pending'}
  })
  if(row.state!=='sold'){
   try{check(await settle(row,false),'订单已取消，请重试')}
   catch(e){if(!await settle(row,true))throw e}
  }
  return {ok:true}
 }
 return db.transaction(async tx=>{
  async function mail(key:string,to:string,hero:string,item:string|null,kind:string|null,n:number,reason:string){
   await tx.prepare('INSERT INTO mu_market_mail(id,owner,hero,item,currency,amount,reason,created) VALUES(?,?,?,?,?,?,?,?)').bind(key,to,hero,item,kind,n,reason,now).run()
  }
  if(op==='claim'||op==='ack'){
   check(uuid(token))
   const delivery=await tx.prepare('UPDATE mu_market_mail SET claim=?,delivered=CASE WHEN delivered=1 THEN 1 ELSE ? END WHERE id=? AND owner=? AND hero=? AND (claim=? OR (claim IS NULL AND ?=0)) RETURNING item,currency,amount,delivered').bind(token,op==='ack'?1:0,id,owner,role,token,op==='ack'?1:0).first()
   check(delivery,'已在其他设备领取，请回原设备完成结算')
   return delivery
  }
  if(op==='post'||op==='cancel'||op==='inbox'){
   // Authenticated owner. SQLite BEGIN IMMEDIATE serializes listings.
   const stale=await tx.prepare("UPDATE mu_market SET state='expired' WHERE seller=? AND state='open' AND expires<=? RETURNING id,item,hero").bind(owner,now).all<Offer>()
   for(const r of stale.results)await mail(r.id,owner,r.hero,r.item,null,1,'到期退回')
   if(op==='inbox'){
    const rows=await tx.prepare('SELECT id,item,currency,amount,reason FROM mu_market_mail WHERE owner=? AND hero=? AND delivered=0 ORDER BY created,id LIMIT 50').bind(owner,role).all()
    return {mail:rows.results}
   }
   if(op==='cancel'){
    const row=await tx.prepare("UPDATE mu_market SET state='cancelled' WHERE id=? AND seller=? AND state='open' RETURNING hero,item").bind(id,owner).first<Offer>()
    check(row,'商品已售出或已下架')
    await mail(id,owner,row.hero,row.item,null,1,'主动下架')
    return {ok:true}
   }
   check(verified&&typeof b.title==='string'&&/^[一-鿿A-Za-z0-9_-]{1,10}$/.test(b.title))
   if(await tx.prepare('SELECT id FROM mu_market WHERE id=? AND seller=?').bind(id,owner).first())return {ok:true}
   const items=await tx.prepare("SELECT hero,expires FROM mu_market WHERE seller=? AND state IN ('open','pending')").bind(owner).all<Offer>()
   check(items.results.length<10,'摊位最多上架 10 件')
   const first=items.results[0]
   check(!first||first.hero===role,'请用开摊角色上架')
   check(!await tx.prepare("SELECT id FROM mu_market WHERE seller=? AND serial=? AND state IN ('open','pending','sold')").bind(owner,verified.serial).first(),'该物品已经上架或售出')
   await tx.prepare("INSERT INTO mu_market(id,seller,hero,title,actor,item,serial,currency,price,created,expires,state) VALUES(?,?,?,?,?,?,?,?,?,?,?,'open')").bind(id,owner,role,b.title,verified.actor,b.item,verified.serial,currency,price,now,first?.expires??now+7*86400000).run()
   return {ok:true}
  }
  check(op==='buy'&&uuid(token))
  const r=await tx.prepare('SELECT * FROM mu_market WHERE id=?').bind(id).first<Offer>()
  check(r&&r.seller!==owner&&r.price===price&&r.currency===currency,'不能购买本人商品或价格已变化')
  if(r.purchase===token&&r.buyer===owner)return {ok:true}
  check(Number(r.expires)>now&&r.state==='open','商品已售出或已下架')
  check(currency!=='coin')
  const sold=await tx.prepare("UPDATE mu_market SET state='sold',buyer=?,purchase=? WHERE id=? AND state='open' AND expires>? RETURNING id").bind(owner,token,id,now).first()
  check(sold,'商品已售出或已下架')
  if(currency!=='coin')await mail(crypto.randomUUID(),r.seller,r.hero,null,currency,price,'售出收入')
  const item=bytes(r.item)
  crypto.getRandomValues(item.subarray(3,7));item[3]|=128
  await mail(id,owner,role,encode(item),null,1,'购买成功')
  return {ok:true}
 })
}
