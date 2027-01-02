import {browserLock, readBrowser, writeBrowser} from './jzcf-wallet-journal.js'

const games = ['ylwq','dcity','xfkddz','baowang','meirenxj','qiandd']
const key = game => game + '-wasm-wallet-v1'
const validBalance = n => Number.isSafeInteger(n) && n >= 0 && n <= 9999999
const valid = n => Number.isSafeInteger(n) && n >= 0 && n <= 999999

function rank(game, row, returned) {
  if (!row.member || row.invested === returned || !row.invested) return
  if (window.CoinNetRank && location.pathname.startsWith(['dcity','ylwq'].includes(game)?'/api/'+game+'/':'/arcade-'+game+'/')) {
    window.CoinNetRank.record(row.member,row.id,row.invested,returned)
    return
  }
  const id = 'coin-'+game
  const receipt = 'coin-net-receipt:'+id+':'+row.id
  const body = JSON.stringify({game:id,expectedMember:row.member,sessionId:row.id,invested:row.invested,returned,settledProfit:false})
  localStorage.setItem(receipt,body)
  void fetch('/api/coin-net-rankings',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body,keepalive:true})
    .then(response=>{if(response.ok)localStorage.removeItem(receipt)}).catch(()=>{})
}

// The caller holds the machine session lock. Re-read inside the common
// browser balance lock so pagehide, reload and lobby retries cannot pay twice.
export function returnMachine(game) {
  return browserLock(()=>{
    const storage=key(game)
    const row=JSON.parse(localStorage.getItem(storage)||'null')
    if(!row)return
    if(!row.id || !valid(row.cash) || !Number.isSafeInteger(row.invested) || row.invested<0)throw Error('机台余额需核对')
    const save=()=>localStorage.setItem(storage,JSON.stringify(row))
    const pending=row.pending
    if(pending?.kind==='deposit'){
      if(!validBalance(pending.before)||!valid(pending.amount)||pending.amount>pending.before)throw Error('投币金额需核对')
      if(readBrowser()===pending.before-pending.amount)writeBrowser(pending.before)
      else if(readBrowser()!==pending.before)throw Error('上次投币需核对')
      row.pending=null
      save()
    }
    const p=row.pending??={kind:'refund',amount:row.cash}
    if(p.kind!=='refund'||!valid(p.amount)||p.amount!==row.cash)throw Error('退币记录需核对')
    const before=p.before??readBrowser()
    if(!validBalance(before)||before+p.amount>(globalThis.UcgMemberAccess?.member?.isVip || globalThis.document?.documentElement?.dataset?.memberVip === "true" ? 9999999 : 999999))throw Error('浏览币余额空间不足，退币记录已保留')
    if(p.before===undefined){p.before=before;save()}
    if(readBrowser()===before)writeBrowser(before+p.amount)
    else if(readBrowser()!==before+p.amount)throw Error('退币余额需核对')
    try{rank(game,row,p.amount)}catch{/* Ranking must not block the settled wallet. */}
    localStorage.removeItem(storage)
    return p.amount
  })
}

export function recoverMachines(){
  if(!navigator.locks)return
  for(const game of games){
    if(!localStorage.getItem(key(game)))continue
    void navigator.locks.request(game+'-session',{ifAvailable:true},lock=>lock && returnMachine(game))
      .catch(()=>{/* Keep the durable receipt for the next attempt. */})
  }
}
