import type { LocalPokerSession } from './poker-local-wallet.ts'

const prefix = 'ucg999-poker-result-v1:'
export function queuePokerResult(owner: string, session: LocalPokerSession) {
  const {visitId, handCounts, balance, browserFunded, memberFunded, wonCoins, netCoins} = session
  if (!session.played || (!Object.keys(handCounts).length && !wonCoins)) return
  const body = {action:'local-result', expectedMember:owner, visitId, result:{
    handCounts, balance, funded:browserFunded+memberFunded, wonCoins, netCoins
  }}
  localStorage.setItem(prefix+visitId, JSON.stringify(body))
}

// A lost acknowledgement can be retried safely with the original visit ID.
export async function flushPokerResults(owner?: string, keepalive=false) {
  const keys = Array.from({length:localStorage.length},(_,i)=>localStorage.key(i))
  await Promise.all(keys.map(async key=>{
    if (!key?.startsWith(prefix)) return
    const body = localStorage.getItem(key)
    if (!body) return
    try {
      if (owner && JSON.parse(body).expectedMember!==owner) return
      const response=await fetch('/api/poker-king',{method:'POST',credentials:'same-origin',keepalive,
        headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(8000)})
      if (response.ok && (await response.json()).recorded===true && localStorage.getItem(key)===body) localStorage.removeItem(key)
    } catch { /* Leave the result queued for the next visit. */ }
  }))
}
