import { MAX_BROWSER_COIN_BALANCE } from './member-coin-limits.ts'
import { addCoinBalance, readCoinBalance, withBrowserCoinLock } from './coin-wallet'
import { pokerBrowserReturnPlan } from './poker-credit-policy'
const RETURN_KEY='ucg999-poker-browser-returns'
let returningBrowserCoins=false
function flushReturns(){
 if(returningBrowserCoins)return
 returningBrowserCoins=true
 try{
  const journal=JSON.parse(localStorage.getItem(RETURN_KEY)||'{}') as Record<string,number>
  const plan=pokerBrowserReturnPlan(journal,MAX_BROWSER_COIN_BALANCE-readCoinBalance())
  if(!plan.amount)return
  localStorage.setItem(RETURN_KEY,JSON.stringify(plan.pending))
  const before=readCoinBalance(),after=addCoinBalance(plan.amount),unpaid=plan.amount-(after-before)
  if(unpaid>0){plan.pending[plan.ids[0]]+=unpaid;localStorage.setItem(RETURN_KEY,JSON.stringify(plan.pending))}
 }finally{returningBrowserCoins=false}
}
export function flushBrowserReturns(){
 if(!returningBrowserCoins)void withBrowserCoinLock(flushReturns).catch(() => {})
}
export async function restoreBrowserCoins(operationId:string,amount:number){
 if(amount<1)return
 await withBrowserCoinLock(() => {
  const journal=JSON.parse(localStorage.getItem(RETURN_KEY)||'{}') as Record<string,number>
  if(!Object.hasOwn(journal,operationId)){journal[operationId]=amount;localStorage.setItem(RETURN_KEY,JSON.stringify(journal))}
  flushReturns()
 })
}
