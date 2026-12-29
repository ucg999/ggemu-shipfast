import { coinLimit } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server'

export const KOF97_STAKES = [1, 10, 50, 100] as const
export const KOF97_MODE = 'boss-rush-v3'
const fighters = new Set(['kyo','benimaru','daimon','terry','andy','joe','ryo','robert','yuri','leona','ralf','clark','athena','kensou','chin','chizuru','mai','king','kim','chang','choi','yashiro','shermie','chris','yamazaki','mary','billy','iori','shingo','kyo94'])
export const KOF97_OROCHI_FIGHTERS=[...fighters,'orochi-iori','orochi-leona','orochi-yashiro','orochi-shermie','orochi-chris']
type Body = { action?:string; ticket?:string; fighter?:string; outcome?:string; frames?:number; mode?:string; clears?:number; stake?:number; opponent?:string }
type Row = { amount:number; reason:string }
type Entry = { at:number; fighter:string; stake:number; order:number[] }
type Progress = { clears:number; frames:number }
export function kof97Multiplier(clears:number) { return [0,1,2,3,5,8,10][clears] ?? 0 }
export function kof97Order() {
  const order=[0,1,2,3,4]
  for(let i=4;i>0;i--){const max=2**32-(2**32%(i+1));let value:number;do{value=crypto.getRandomValues(new Uint32Array(1))[0]}while(value>=max);const j=value%(i+1);[order[i],order[j]]=[order[j],order[i]]}
  return [...order,5]
}
function orochiOrder(){const order=KOF97_OROCHI_FIGHTERS.slice();for(let i=order.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[order[i],order[j]]=[order[j],order[i]]}return order}
export async function settleKof97(db:DatabaseLike, memberId:string, body:Body, now=Date.now()) {
  if (!/^[a-f0-9-]{36}$/.test(body.ticket||'')) throw Error('挑战标识无效')
  if (!['start','progress','continue','finish','orochi-start','orochi-progress','orochi-finish'].includes(body.action||'')) throw Error('操作无效')
  if (!db.transaction) throw Error('结算服务暂不可用')
  return db.transaction(async tx=>{
    const owner=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(memberId).first<{coin_balance:number; is_vip:number}>()
    if(!owner)throw Error('账号不存在')
    const balance=Number(owner.coin_balance),prefix='kof97:v3:',startKey=prefix+'start:'+body.ticket,endKey=prefix+'end:'+body.ticket
    const receipt=async(key:string)=>tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(memberId,key).first<Row>()
    const entryRow=await receipt(startKey),end=await receipt(endKey)
    const entry:Entry|null=entryRow?JSON.parse(entryRow.reason):null
    const insert=async(amount:number,after:number,reason:unknown,key:string)=>tx.prepare('INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,?,?)').bind(memberId,amount,after,JSON.stringify(reason),key).run()
    if(body.action?.startsWith('orochi-')){
      const original=end?JSON.parse(end.reason):null
      if(!entry||Number(entryRow!.amount)!==-entry.stake||original?.outcome!=='win'||original?.clears!==6)throw Error('需先通关六连战、击败大蛇后解锁')
      const bonusPrefix=prefix+'orochi:'+body.ticket+':',bonusStart=await receipt(bonusPrefix+'start'),bonusEnd=await receipt(bonusPrefix+'end')
      const opened=bonusStart?JSON.parse(bonusStart.reason) as {at:number;order:string[]}:null
      const latest=await tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key LIKE ? ORDER BY idempotency_key DESC LIMIT 1').bind(memberId,bonusPrefix+'win:%').first<Row>()
      const progress:Progress=latest?JSON.parse(latest.reason):{clears:0,frames:0}
      if(body.action==='orochi-start'){
        if(bonusEnd)throw Error('本轮大蛇挑战已结束，需再次通关六连战')
        if(opened)return {balance,amount:0,order:opened.order,duplicate:true,clears:progress.clears}
        const order=orochiOrder();await insert(0,balance,{at:now,order},bonusPrefix+'start')
        return {balance,amount:0,order,clears:0}
      }
      if(bonusEnd){if(body.action==='orochi-progress'){
        const existing=await receipt(bonusPrefix+'win:'+String(body.clears).padStart(2,'0'))
        if(!existing)throw Error('本轮大蛇挑战已结束')
        return {balance,amount:Number(existing.amount),clears:body.clears,duplicate:true}
      }return {balance,amount:0,...JSON.parse(bonusEnd.reason),duplicate:true}}
      if(body.action==='orochi-progress'){
        if(!opened)throw Error('大蛇挑战尚未开始')
        const clears=body.clears,frames=body.frames
        if(typeof clears!=='number'||!Number.isInteger(clears)||clears<1||clears>35)throw Error('大蛇挑战进度无效')
        if(body.opponent!==opened.order[clears-1])throw Error('挑战对手不匹配')
        if(clears<=progress.clears){const existing=await receipt(bonusPrefix+'win:'+String(clears).padStart(2,'0'));if(!existing)throw Error('胜场记录不存在');return {balance,amount:Number(existing.amount),clears,duplicate:true}}
        if(clears!==progress.clears+1||typeof frames!=='number'||!Number.isSafeInteger(frames)||frames-progress.frames<135||now-opened.at<clears*1500)throw Error('对战尚未完成，请按顺序挑战')
        if(balance+entry.stake>coinLimit(owner.is_vip === 1))throw Error('账号游戏币空间不足，请先使用后重试领奖')
        await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance+entry.stake,memberId).run()
        await insert(entry.stake,balance+entry.stake,{clears,frames,opponent:body.opponent},bonusPrefix+'win:'+String(clears).padStart(2,'0'))
        return {balance:balance+entry.stake,amount:entry.stake,clears,totalAward:entry.stake*clears}
      }
      if(!['win','loss','cashout','cancel'].includes(body.outcome||''))throw Error('大蛇挑战结果无效')
      if(body.outcome==='win'&&progress.clears!==35)throw Error('尚未完成35人挑战')
      const result={outcome:body.outcome,clears:progress.clears,totalAward:entry.stake*progress.clears}
      await insert(0,balance,result,bonusPrefix+'end');return {balance,amount:0,...result}
    }
    if(body.action==='start'){
      if(end&&entry)return {balance,duplicate:true,settled:true,amount:Number(end.amount),order:entry.order,stake:entry.stake}
      if(body.mode!==KOF97_MODE)throw Error('挑战规则已更新，请刷新')
      if(!fighters.has(body.fighter||''))throw Error('人物无效')
      if(!KOF97_STAKES.includes(body.stake as typeof KOF97_STAKES[number]))throw Error('投币仅支持1、10、50、100币')
      if(entry){if(entry.stake!==body.stake||entry.fighter!==body.fighter)throw Error('本轮投币或人物不匹配');return {balance,duplicate:true,amount:0,order:entry.order,stake:entry.stake}}
      const stake=body.stake!
      if(balance<stake)throw Error('会员游戏币不足'+stake)
      const order=kof97Order()
      await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance-stake,memberId).run()
      await insert(-stake,balance-stake,{at:now,fighter:body.fighter,stake,order},startKey)
      return {balance:balance-stake,amount:-stake,order,stake}
    }
    if(!entry||Number(entryRow!.amount)!==-entry.stake)throw Error('挑战扣币记录不存在')
    if(end)return {balance,duplicate:true,amount:Number(end.amount),...JSON.parse(end.reason)}
    const latest=await tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key LIKE ? ORDER BY idempotency_key DESC LIMIT 1').bind(memberId,prefix+'progress:'+body.ticket+':%').first<Row>()
    const progress:Progress=latest?JSON.parse(latest.reason):{clears:0,frames:0}
    const continueKey=prefix+'continue:'+body.ticket+':'+progress.clears
    const continued=progress.clears>0?await receipt(continueKey):null
    if(body.action==='continue'){
      if(progress.clears<1||progress.clears>=6||body.clears!==progress.clears)throw Error('当前不能继续挑战')
      if(!continued)await insert(0,balance,{clears:progress.clears},continueKey)
      return {balance,clears:progress.clears,duplicate:!!continued}
    }
    if(body.action==='progress'){
      if(!Number.isInteger(body.clears)||body.clears!<1||body.clears!>6)throw Error('连胜数无效')
      if(body.clears!<=progress.clears)return {balance,duplicate:true,clears:progress.clears,amount:entry.stake*kof97Multiplier(progress.clears)}
      if(progress.clears&&!continued)throw Error('请先选择继续挑战')
      if(body.clears!==progress.clears+1||!Number.isSafeInteger(body.frames)||body.frames!-progress.frames<135||now-entry.at<body.clears!*1500)throw Error('对战尚未完成，请按顺序挑战')
      await insert(0,balance,{clears:body.clears,frames:body.frames},prefix+'progress:'+body.ticket+':'+body.clears)
      return {balance,clears:body.clears,amount:entry.stake*kof97Multiplier(body.clears!)}
    }
    if(!['win','loss','cashout','cancel'].includes(body.outcome||''))throw Error('挑战结果无效')
    if(body.outcome==='win'&&progress.clears!==6)throw Error('尚未完成六场挑战')
    if(body.outcome==='cashout'&&!progress.clears)throw Error('请先战胜一位挑战者')
    if(body.outcome==='cashout'&&continued)throw Error('已继续挑战，本场结束前不能领奖')
    const award=body.outcome==='loss'?0:body.outcome==='cancel'?entry.stake:entry.stake*kof97Multiplier(progress.clears)
    if(balance+award>coinLimit(owner.is_vip === 1))throw Error('账号游戏币空间不足，请先使用后重试结算')
    await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance+award,memberId).run()
    await insert(award,balance+award,{outcome:body.outcome,clears:progress.clears,multiplier:award/entry.stake},endKey)
    return {balance:balance+award,amount:award,clears:progress.clears,multiplier:award/entry.stake}
  })
}
