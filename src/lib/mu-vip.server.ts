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
export async function muWallet(db:DatabaseLike,coins:DatabaseLike,user:MuMember){
 const status=await muStatus(db,coins,user)
 const row=await coins.prepare('SELECT coin_balance FROM members WHERE id=?').bind(user.id).first<{coin_balance:number}>()
 if(!row)throw new VipError('请重新登录')
 const used=await coins.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(user.id,dayKey(status.day)).first()
 return {...status,coins:Number(row.coin_balance),usedToday:!!used}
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
export async function muAction(db:DatabaseLike,coins:DatabaseLike,user:MuMember,body:any){
 const {scope,id}=user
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
 if(!['buy','creation','life','bless'].includes(action)||typeof requestId!=='string'||!/^[0-9a-f-]{36}$/.test(requestId))throw new VipError('请求无效')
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
