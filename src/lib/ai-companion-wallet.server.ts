import type { DatabaseLike } from './postgres-d1.server'
import { AI_COMPANIONS, COMPANION_GAMES, companionSeats } from './ai-companion-catalog.ts'
type Seat = { slot:number; persona:string }
type Body = { action?:string; ticket?:string; page?:string; game?:string; seats?:Seat[]; slot?:number; requestId?:string; source?:string }
type Entry = { game:string; seats:Seat[]; at:number; payment?:'on-entry'|'game-credit' }
const uuid = (value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
export class CompanionError extends Error { code:string;constructor(message:string,code:string){super(message);this.code=code} }
export async function settleAiCompanion(db:DatabaseLike,owner:string,body:Body,now=Date.now()) {
  if(!uuid(body.ticket)||!['hire','activate','continue','close'].includes(body.action||''))throw new CompanionError('陪玩请求无效','INVALID')
  if(!db.transaction)throw Error('陪玩结算暂不可用')
  return db.transaction(async tx=>{
    const account=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance').bind(owner).first<{coin_balance:number}>()
    if(!account)throw Error('账号不存在')
    let balance=Number(account.coin_balance)
    const prefix='ai-companion:v1:'+body.ticket+':'
    const read=async(suffix:string)=>tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(owner,prefix+suffix).first<{amount:number;reason:string}>()
    const insert=async(suffix:string,amount:number,data:unknown)=>tx.prepare('INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES(?,?,?,?,?)').bind(owner,amount,balance,JSON.stringify(data),prefix+suffix).run()
    const row=await read('hire'),closed=await read('close'),entry:Entry|null=row?JSON.parse(row.reason):null
    if(body.action==='hire'){
      const game=COMPANION_GAMES.find(g=>g.id===body.game),seats=body.seats
      if(!game||!Array.isArray(seats)||!seats.length||seats.length>3||seats.some(s=>!s||!companionSeats(game).includes(s.slot)||!AI_COMPANIONS.some(p=>p.id===s.persona))||new Set(seats.map(s=>s.slot)).size!==seats.length||new Set(seats.map(s=>s.persona)).size!==seats.length)throw new CompanionError('陪玩或P位无效','INVALID')
      const sorted=seats.map(s=>({slot:s.slot,persona:s.persona})).sort((a,b)=>a.slot-b.slot)
      if(closed)throw new CompanionError('这局陪玩已结束，请重新邀请','CLOSED')
      if(entry){if(entry.game!==game.id||JSON.stringify(entry.seats)!==JSON.stringify(sorted))throw new CompanionError('原邀请内容不能更换','CONFLICT');return {balance,entry,duplicate:true}}
      // Choosing an identity reserves it for this page. Each P slot is funded
      // manually in-game, including the first entry; never charge twice.
      const created:Entry={game:game.id,seats:sorted,at:now,payment:'game-credit'};await insert('hire',0,created)
      return {balance,entry:created,duplicate:false}
    }
    if(!entry)throw new CompanionError('陪玩邀请不存在','NOT_FOUND')
    if(body.action==='close') {if(!closed)await insert('close',0,{at:now});return {balance,closed:true}}
    if(closed)throw new CompanionError('这局陪玩已经结束','CLOSED')
    if(!uuid(body.page))throw new CompanionError('游戏页面标识无效','INVALID')
    const active=await read('activate')
    if(active&&JSON.parse(active.reason).page!==body.page)throw new CompanionError('邀请已在另一游戏页面使用，请重新邀请','USED')
    if(body.action==='activate') {if(!active)await insert('activate',0,{page:body.page});return {balance,entry}}
    // Old cached clients must not charge an account after the switch to the
    // native, already-inserted credit pool. Only the emulator consumes credits.
    throw new CompanionError('请在游戏机外面投币，陪玩自动使用游戏内余币进场','GAME_CREDIT_MODE')
  })
}
