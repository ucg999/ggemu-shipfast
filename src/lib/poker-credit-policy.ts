import { MAX_BROWSER_COIN_BALANCE } from './member-coin-limits.ts'
export function pokerCreditLoadPlan(amount: number, browserCoins: number, _memberCoins: number) {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 99_999) throw new Error('加入数量须为1～99,999的整数')
  const browserAmount = Math.min(Math.max(0, Math.floor(browserCoins)), amount)
  const memberAmount = 0
  if(browserAmount<amount)throw new Error('浏览币不足，请到账号中转出会员币')
  return { amount, browserAmount, memberAmount }
}

export function pokerEntryCreditAmount(rankMinimum: number, available: number) {
  const unit = Math.max(20, rankMinimum)
  return available >= unit ? unit : 0
}

export function pokerBrowserReturnPlan(pending: Record<string,number>, capacity: number) {
  const next={...pending},ids:string[]=[]
  let room=Math.max(0,Math.min(MAX_BROWSER_COIN_BALANCE,Math.floor(capacity))),amount=0
  for(const [id,remaining] of Object.entries(next)){
    if(!Number.isSafeInteger(remaining)||remaining<1)continue
    const take=Math.min(remaining,room)
    if(take){next[id]-=take;amount+=take;room-=take;ids.push(id)}
    if(room===0)break
  }
  return {pending:next,amount,ids}
}
