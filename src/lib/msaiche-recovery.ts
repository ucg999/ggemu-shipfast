import { browserCoinLimit } from './coin-wallet.ts'
import { COIN_BALANCE_EVENT, readCoinBalance, withBrowserCoinLock } from './coin-wallet.ts'
import { syncMemberCoinBalance } from './member-client.ts'

const KEY='ucg-msaiche-wallet-v1'
let pending: Promise<void> | null=null
export function flushMsaicheReturn() {
 if (typeof window==='undefined'||!localStorage.getItem(KEY)||!navigator.locks) return Promise.resolve()
 return pending??=(navigator.locks.request('ucg-msaiche-session',{ifAvailable:true},async lock=>{
  if(!lock)return
  const record=JSON.parse(localStorage.getItem(KEY)||'null')
  if(!record||record.deposit)return
  record.refund??={id:crypto.randomUUID(),amount:record.credit||0,phase:'prepared'}
  localStorage.setItem(KEY,JSON.stringify(record))
  const refund=record.refund
  if(!Number.isSafeInteger(refund.amount)||refund.amount<0||refund.amount>65535)return
  if(record.source==='browser')await withBrowserCoinLock(()=>{
   if(refund.phase!=='credited'){
    refund.before??=readCoinBalance()
    if(refund.before+refund.amount>browserCoinLimit())throw Error('浏览游戏币余额空间不足')
    localStorage.setItem(KEY,JSON.stringify(record))
    const balance=readCoinBalance()
    if(balance!==refund.before&&balance!==refund.before+refund.amount)throw Error('余额需要核对')
    localStorage.setItem('game-adventure-coin-balance',String(refund.before+refund.amount))
    refund.phase='credited';localStorage.setItem(KEY,JSON.stringify(record))
   }
  })
  else if(record.receipts?.length){
   const response=await fetch('/api/msaiche',{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cashout',requestId:refund.id,expectedMember:record.memberId,tickets:record.receipts,count:refund.amount})})
   if(!response.ok)throw Error('会员退币尚未完成')
   syncMemberCoinBalance(record.memberId,(await response.json()).balance)
  }
  if (record.rankMemberId && record.invested > 0 && record.invested !== refund.amount) {
    const key = 'coin-net-receipt:coin-fruit:' + refund.id
    const body = JSON.stringify({ game:'coin-fruit', expectedMember:record.rankMemberId, sessionId:refund.id, invested:record.invested, returned:refund.amount })
    try {
      localStorage.setItem(key, body)
      void fetch('/api/coin-net-rankings', { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body, keepalive:true })
        .then(response => { if (response.ok) localStorage.removeItem(key) }).catch(() => {})
    } catch { /* Recovery of the player's balance takes priority. */ }
  }
  localStorage.setItem(KEY,'null')
  window.dispatchEvent(new CustomEvent(COIN_BALANCE_EVENT))
 }).catch(()=>{}).finally(()=>{pending=null}))
}
