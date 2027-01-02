import { coinLimit } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server'
import { sha256 } from './member-auth.server'

const month = 30 * 86400000
export class VipError extends Error {}
export const muDay = (now: number) => new Date(now + 8 * 3600000).toISOString().slice(0,10)
export type MuMember = { scope: string; id: string }
const schemas = [
 'CREATE TABLE IF NOT EXISTS mu_vip_codes (digest TEXT PRIMARY KEY, tier INTEGER NOT NULL CHECK(tier IN (2,3)), owner TEXT, redeemed INTEGER, expires INTEGER)',
 'CREATE INDEX IF NOT EXISTS mu_vip_owner ON mu_vip_codes(owner,tier,expires)',
 'CREATE TABLE IF NOT EXISTS mu_support (owner TEXT PRIMARY KEY, player_id TEXT, player_name TEXT, recorded INTEGER)',
 'CREATE TABLE IF NOT EXISTS mu_imports (owner TEXT PRIMARY KEY, ticket TEXT, until_ms INTEGER)'
]
let ready: Promise<void> | undefined
export function initMu(db: DatabaseLike) {
 return ready ??= (async()=>{for(const sql of schemas)await db.prepare(sql).run()})().catch(e=>{ready=undefined;throw e})
}
const buyPrefix='mu:vip1:'
// Keep the previous daily key across the gem change to prevent double payouts.
const dayKey=(day:string)=>'mu:bless:'+day
async function vip1(db:DatabaseLike,id:string){
 const row=await db.prepare("SELECT MAX(reason) AS expiry FROM member_coin_transactions WHERE member_id=? AND idempotency_key LIKE 'mu:vip1:%' AND amount=-1000").bind(id).first<{expiry:string|null}>()
 return Number(row?.expiry?.split('|')[0])||0
}
export async function muStatus(db:DatabaseLike,coins:DatabaseLike,user:MuMember){
 await initMu(db)
 const now=Date.now(),day=muDay(now)
 const code=await db.prepare('SELECT tier,expires FROM mu_vip_codes WHERE owner=? AND expires>? ORDER BY tier DESC,expires DESC LIMIT 1').bind(user.scope,now).first<{tier:number;expires:number}>()
 const expiry=code?.expires??await vip1(coins,user.id)
 const tier=code?.tier??(expiry>now?1:0)
 return {tier,expiry,day}
}
const gundamPets = [[416,"守护天使",0,1,"减伤，8格自动拾取金币和宝石"],[417,"小恶魔",0,1,"提高伤害，8格自动拾取金币和宝石"],[418,"独角兽",0,1,"骑乘，8格自动拾取金币和宝石"],[419,"彩云兽",0,1,"骑乘、增伤、减伤，8格自动拾取金币和宝石"],[7120,"圣诞驯鹿",100,1,"8格自动拾取金币和宝石"],[6784,"恶魔",100,1,"伤害 +40%，攻速 +10，8格自动拾取金币和宝石"],[6785,"守护精灵",100,1,"减伤 30%，生命 +50，8格自动拾取金币和宝石"],[6800,"熊猫",100,1,"经验 +50%，防御 +50，8格自动拾取金币和宝石"],[6826,"小独角兽",100,1,"金币 +50%，防御成功率 +50，8格自动拾取金币和宝石"],[6843,"小骷髅",100,1,"经验 +30%，伤害 +20%，攻速 +10，8格自动拾取金币和宝石"],[6757,"红狼",500,1,"骑乘，8格自动拾取金币和宝石"],[7126,"黑狼",1000,1,"骑乘，伤害 +30%，8格自动拾取金币和宝石"],[7127,"蓝狼",1000,1,"骑乘，减伤 30%，8格自动拾取金币和宝石"],[7128,"金狼",3000,1,"骑乘，伤害 +30%，减伤 30%，8格自动拾取金币和宝石"]] as const
type PetMember={coin_balance:number;is_vip:number;vip_until_ms?:number|string|null}
function goldMember(m:PetMember){
 return Number(m.is_vip)===1 && (m.vip_until_ms==null || Number(m.vip_until_ms)>Date.now())
}
function petMemberFields(){
 return process.env.VPS_ENV==='production'?'coin_balance,is_vip,vip_until_ms':'coin_balance,is_vip'
}
// Use the member ledger under the same account lock as the website balance.
// The fixed-width first field tracks the MU delta; amount tracks the website delta.
async function pocketBalance(tx:DatabaseLike,id:string){
 const w=await tx.prepare("SELECT COALESCE(SUM(CAST(substr(reason,1,12) AS BIGINT)),0) AS balance FROM member_coin_transactions WHERE member_id=? AND idempotency_key LIKE 'mu:zone:%'").bind(id).first<{balance:number}>()
 return Number(w?.balance??0)
}
export async function pocketDelta(tx:DatabaseLike,id:string,receipt:string,delta:number,note:string,webDelta=0){
 const key='mu:zone:'+receipt,reason=(delta<0?'-':'+')+String(Math.abs(delta)).padStart(11,'0')+'|'+note
 const prior=await tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(id,key).first<{amount:number;reason:string}>()
 if(prior){
  if(prior.reason!==reason||Number(prior.amount)!==webDelta)throw new VipError('订单不一致')
  return {duplicate:true,pocketCoins:await pocketBalance(tx,id)}
 }
 const balance=await pocketBalance(tx,id)+delta
 if(balance<0)throw new VipError('宝可梦区余额不足，请先充币')
 if(!Number.isSafeInteger(balance))throw new VipError('超出余额范围')
 const row=await tx.prepare('SELECT coin_balance,is_vip FROM members WHERE id=?').bind(id).first<PetMember>()
 if(!row)throw new VipError('请登录网站账号')
 const coins=Number(row.coin_balance)+webDelta
 if(coins<0)throw new VipError('网站会员币不足')
 if(webDelta>0&&coins>coinLimit(Number(row.is_vip)===1))throw new VipError('网站余额将超出上限，请减少退币数量')
 if(webDelta)await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(coins,id).run()
 await tx.prepare('INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES(?,?,?,?,?)').bind(id,webDelta,coins,reason,key).run()
 return {duplicate:false,pocketCoins:balance}
}
async function pocketTransfer(coins:DatabaseLike,id:string,b:any){
 if(!coins.transaction||b.realm!=='pocket'||!['in','out'].includes(b.direction)||!Number.isSafeInteger(b.amount)||b.amount<=0||b.amount>9999999||typeof b.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(b.requestId))throw new VipError('转账信息无效')

 const change=b.direction==='in'?b.amount:-b.amount,key='mu:pocket:'+b.requestId
 const note=change>0?'宝可梦区充币':'宝可梦区退币'
 return coins.transaction(async tx=>{
  const row=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(id).first<PetMember>()
  if(!row)throw new VipError('请登录网站账号')
  const result=await pocketDelta(tx,id,key,change,note,-change)
  const coins=Number(row.coin_balance)-(result.duplicate?0:change)
  return {...result,coins}
 })
}
export async function muWallet(db:DatabaseLike,coins:DatabaseLike,user:MuMember){
 const status=await muStatus(db,coins,user)
 const row=await coins.prepare('SELECT '+petMemberFields()+' FROM members WHERE id=?').bind(user.id).first<PetMember>()
 if(!row)throw new VipError('请重新登录')
 const used=await coins.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(user.id,dayKey(status.day)).first()

 return {...status,pocketCoins:await pocketBalance(coins,user.id),gundamPets:goldMember(row)?gundamPets:[],coins:Number(row.coin_balance),usedToday:!!used}
}
let key:Promise<CryptoKey>|undefined
async function saveFiles(raw:string){
 const box=JSON.parse(raw)
 if(box.magic!=='MUSAV1'||box.algorithm!=='AES-GCM-256')throw Error()
 const enc=new TextEncoder()
 key??=crypto.subtle.importKey('raw',enc.encode('MU_ONLINE_SOLO_CLASSIC_097K_WASM_VAULT_KEY'),'PBKDF2',false,['deriveKey']).then(k=>crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode('MU_SOLO_SALT097K'),iterations:10000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['decrypt']))
 const decode=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(box.iv)},await key,decode(box.payload))
 return JSON.parse(new TextDecoder().decode(data))
}
// Check the submitted save delta. The daily limit and wallet are authoritative on the server.
async function checkDebit(body:any){
 try{
  if(!/^[a-zA-Z0-9_-]{1,10}$/.test(body.role))throw Error()
  const before=await saveFiles(body.before),after=await saveFiles(body.after)
  const file='char_'+body.role+'.dat'
  const bytes=Uint8Array.from(atob(before[file]),c=>c.charCodeAt(0))
  if(![1336,1472,1492,1540,1576,1604,1632,1652,4856,4860].includes(bytes.length)||String.fromCharCode(...bytes.slice(19,30)).split('\0')[0]!==body.role)throw Error()
  const shared=Object.hasOwn(before,'gems.dat')
  const bank=shared?Uint8Array.from(atob(before['gems.dat']),c=>c.charCodeAt(0)):bytes
  if(shared&&bank.length!==20)throw Error()
  const v=new DataView(bank.buffer),offset=(shared?0:1316)+(body.action==='life'?12:16),count=v.getUint32(offset,true)
  if(count<body.qty||count>(shared?499995:99999))throw Error()
  v.setUint32(offset,count-body.qty,true)
  before[shared?'gems.dat':file]=btoa(String.fromCharCode(...bank))
  if(JSON.stringify(before)!==JSON.stringify(after))throw Error()
 }catch{throw new VipError('兑换宝石不足或存档校验失败')}
}
async function checkPetPurchase(body:any){
 const pet=gundamPets.find(row=>row[0]===body.pet)
 if(!pet||body.price!==pet[2]||body.realm!=='pocket'||!/^[a-zA-Z0-9_-]{1,10}$/.test(body.role))throw new VipError('商品已变更，请重新打开商店')
 try{
  const prev=await saveFiles(body.before),next=await saveFiles(body.after)
  const file='char_'+body.role+'.dat', bytes=Uint8Array.from(atob(prev[file]),c=>c.charCodeAt(0))
  const v=new DataView(bytes.buffer)
  if(bytes.length<1336||String.fromCharCode(...bytes.slice(19,30)).split('\0')[0]!==body.role||
     bytes[1028]!==0||Math.max(Math.abs(bytes[1029]-145),Math.abs(bytes[1030]-128))>5||
     v.getUint16(30,true)<pet[3])throw Error()
  const slot=body.slot??8
  if(!Number.isInteger(slot)||(slot!==8&&(slot<12||slot>=76)))throw Error()
  const offset=88+slot*10
  if(bytes.slice(offset,offset+10).some(x=>x!==255))throw Error()
  const serial=body.requestId.slice(0,8)
  const id=pet[0]
  bytes.set([id&255,0,255,0,0,0,0,(id&256)>>1,0,((id>>9)<<4)|13],offset)
  v.setUint32(offset+3,parseInt(serial,16),false)
  prev[file]=btoa(String.fromCharCode(...bytes))
  if(JSON.stringify(prev)!==JSON.stringify(next))throw Error()
 }catch{throw new VipError('购买校验失败，请靠近自由高达并检查主背包空间')}
 return pet
}
export async function muAction(db:DatabaseLike,coins:DatabaseLike,user:MuMember,body:any){
 const {scope,id}=user
 if(body.action==='market')return (await import('./mu-market.server')).marketAction(db,id,body,saveFiles,coins)
 if(body.action==='pocketTransfer')return pocketTransfer(coins,id,body)
 if(body.action==='hire'&&body.op==='raidSend'){
  try{
   const file='char_'+body.role+'.dat'
   const decode=async(raw:string)=>Uint8Array.from(atob((await saveFiles(raw))[file]),c=>c.charCodeAt(0))
   const [a,z]=await Promise.all([decode(body.before),decode(body.after)])
   if(a.length!==4860||z.length!==4860||[a,z].some(x=>String.fromCharCode(...x.slice(19,30)).split('\0')[0]!==body.role))throw Error()
   for(const gem of [205,206]){
    const count=(x:Uint8Array)=>{
     let n=0
     for(let i=208;i<848;i+=10)if(x[i]===gem&&(x[i+7]&128)&&!(x[i+9]&240)&&!(x[i+1]&120))n++
     return n
    }
    if(count(a)-count(z)!==10)throw Error()
   }
   body.actor=btoa(String.fromCharCode(...z))
  }catch{throw new VipError('未能验证主背包的祝福与灵魂扣款')}
 }
 if(body.action==='hire')return (await import('./mu-hire.server')).hireAction(db,scope,body)
 await initMu(db)
 if(body.action==='import'||body.action==='cancelImport'){
  if(typeof body.ticket!=='string'||!/^[0-9a-f-]{36}$/.test(body.ticket))throw new VipError('导入请求无效')
  if(body.action==='cancelImport'){
   await db.prepare('DELETE FROM mu_imports WHERE owner=? AND ticket=?').bind(scope,body.ticket).run()
   return {ok:true}
  }
  if(!(await muStatus(db,coins,user)).tier)throw new VipError('账号存档需要 VIP1 或以上')
  const now=Date.now()
  const r=await db.prepare('INSERT INTO mu_imports(owner,ticket,until_ms) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET ticket=excluded.ticket,until_ms=excluded.until_ms WHERE mu_imports.until_ms<=?').bind(scope,body.ticket,now+300000,now).run()
  if(!r.meta.changes)throw new VipError('每个账号 5 分钟内只能导入一次')
  return {ok:true}
 }
 if(body.action==='support'){
  if(![body.id,body.name].every(v=>typeof v==='string'&&v.trim()&&v.length<=40&&!/[\x00-\x1f]/.test(v)))throw new VipError('请填写网站 ID 和名称')
  const member=await coins.prepare('SELECT player_number FROM members WHERE id=?').bind(id).first<{player_number:number}>()
  if(!member||String(member.player_number)!==body.id.trim())throw new VipError('请填写当前登录账号的网站 ID')
  await db.prepare('INSERT INTO mu_support(owner,player_id,player_name,recorded) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET player_id=excluded.player_id,player_name=excluded.player_name,recorded=excluded.recorded').bind(scope,body.id.trim(),body.name.trim(),Date.now()).run()
  return {ok:true}
 }
 if(body.action==='code'){
  if(typeof body.code!=='string'||!/^MU[23]-[0-9A-F]{32}$/.test(body.code))throw new VipError('正式兑换码格式错误')
  const hash=await sha256(body.code)
  if(!db.transaction)throw Error('transaction unavailable')
  await db.transaction(async tx=>{
   const now=Date.now()
   const row=await tx.prepare('SELECT tier,owner FROM mu_vip_codes WHERE digest=?').bind(hash).first<{tier:number;owner:string|null}>()
   if(!row||row.owner)throw new VipError('兑换码无效或已使用')
   const current=await tx.prepare('SELECT tier,expires FROM mu_vip_codes WHERE owner=? AND expires>? ORDER BY tier DESC,expires DESC LIMIT 1').bind(scope,now).first<{tier:number;expires:number}>()
   if(current&&current.tier>row.tier)throw new VipError('不能降级兑换')
   const expiry=(current?.tier===row.tier?current.expires:now)+month
   const r=await tx.prepare('UPDATE mu_vip_codes SET owner=?,redeemed=?,expires=? WHERE digest=? AND owner IS NULL').bind(scope,now,expiry,hash).run()
   if(!r.meta.changes)throw new VipError('兑换码已使用')
  })
  return {ok:true}
 }
 const {action,requestId,qty,day}=body
 if(!['buy','creation','life','bless','pet'].includes(action)||typeof requestId!=='string'||!/^[0-9a-f-]{36}$/.test(requestId))throw new VipError('请求无效')
 if(action==='pet'){
  const [index,name,price]=await checkPetPurchase(body)
  if(!coins.transaction)throw Error('transaction unavailable')
  const key='mu:pet:'+requestId,reason='MU宠物|'+index+'|'+name+'|'+body.role

  return coins.transaction(async tx=>{
   const m=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING '+petMemberFields()).bind(id).first<PetMember>()
   if(!m)throw new VipError('请重新登录')
   const prior=await tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(id,key).first<{amount:number;reason:string}>()
   if(prior){
    if(prior.reason!==reason||Number(prior.amount)!==-price)throw new VipError('订单不一致')
    return {ok:true,duplicate:true,pocketCoins:await pocketBalance(tx,id)}
   }
   if(body.source!=='pocket')throw new VipError('原订单未扣币，已取消。请先充币再购买')
   const note=reason+'|'+body.slot
   const previous=await tx.prepare('SELECT reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(id,'mu:zone:'+key).first()
   if(!previous&&!goldMember(m))throw new VipError('高达宠物商店仅限金名账号')
   return {ok:true,...await pocketDelta(tx,id,key,-price,note)}
  })
 }
 const buy=action==='buy'
 const status=await muStatus(db,coins,user)
 if(!buy){
  if(!Number.isInteger(qty)||qty<1||qty>10||!/^\d{4}-\d\d-\d\d$/.test(day))throw new VipError('每次可兑换 1 至 10 颗')
  if(['creation','life'].includes(action))await checkDebit(body)
 }
 const op=buy?buyPrefix+requestId:dayKey(day)
 if(!coins.transaction)throw Error('transaction unavailable')
 return coins.transaction(async tx=>{
  const member=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(id).first<{coin_balance:number; is_vip:number}>()
  if(!member)throw new VipError('请重新登录')
  const old=await tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(id,op).first<{amount:number;reason:string}>()
  if(old){
   if(!buy&&(old.reason!==(action==='bless'?'MU祝福|':action==='life'?'MU生命|':'MU创造|')+requestId||![qty*1000,...(action==='creation'?[10000]:[])].includes(Number(old.amount))))throw new VipError('今天已经兑换过，请明天再来')
   return {ok:true,duplicate:true}
  }
  if(!buy&&qty!==1)throw new VipError('每天限兑换一次，每次最多 1 颗')
  if(action==='bless')throw new VipError('兑换已改为创造宝石，请刷新游戏')
  const now=Date.now()
  if(buy&&status.tier>1)throw new VipError('不能降级兑换')
  if(!buy&&(status.tier!==(action==='life'?2:3)||status.expiry<=now))throw new VipError('VIP等级与兑换宝石不匹配')
  if(!buy&&day!==muDay(now))throw new VipError('日期已变化，请重新兑换')
  const amount=buy?-1000:action==='creation'?10000:1000
  const balance=Number(member.coin_balance)+amount
  if(amount>0&&balance>coinLimit(member.is_vip===1))throw new VipError('会员币空间不足')
  if(balance<0)throw new VipError('会员币不足')
  const reason=buy?(Math.max(now,await vip1(tx,id))+month)+'|MU VIP1 30天':(action==='life'?'MU生命|':'MU创造|')+requestId
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,id).run()
  await tx.prepare('INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,?,?)').bind(id,amount,balance,reason,op).run()
  return {ok:true}
 })
}
