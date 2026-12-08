import { readCoinBalance, setCoinBalance, withBrowserCoinLock, MAX_COIN_BALANCE } from './coin-wallet'
import { syncMemberCoinBalance } from './member-client'
export const MEMBER_WITHDRAWAL_KEY='ucg-member-browser-withdrawal-v1'
type Pending={owner:string;id:string;amount:number;phase:'request'|'paid'|'crediting';before?:number;memberBalance?:number}
let inFlight:{owner:string;task:Promise<number>}|undefined
export function transferMemberCoinsToBrowser(owner:string,amount?:number):Promise<number>{
 if(inFlight)return inFlight.owner===owner?inFlight.task:Promise.reject(Error('请先完成原账号转出'))
 const task=withBrowserCoinLock(async()=>{
  let row=JSON.parse(localStorage.getItem(MEMBER_WITHDRAWAL_KEY)||'null') as Pending|null
  if(row&&row.owner!==owner)throw Error('上次转出尚未完成，请登录原会员账号恢复')
  if(!row){
   if(amount===undefined)return 0
   if(!Number.isSafeInteger(amount)||amount<1||amount>MAX_COIN_BALANCE)throw Error('请输入正确的转出数量')
   if(readCoinBalance()+amount>MAX_COIN_BALANCE)throw Error('浏览币空间不足，请先使用部分浏览币')
   row={owner,id:crypto.randomUUID(),amount,phase:'request'};localStorage.setItem(MEMBER_WITHDRAWAL_KEY,JSON.stringify(row))
  }
  if(row.phase==='request'){
   const response=await fetch('/api/member',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'withdraw-browser',expectedMember:owner,requestId:row.id,amount:row.amount})})
   const data=await response.json()
   if(!response.ok){if(response.status===400&&['会员币不足','请输入1至999999的整数数量'].includes(data.error))localStorage.removeItem(MEMBER_WITHDRAWAL_KEY);throw Error(data.error||'转出失败，请重试')}
   if(data.withdrawn!==row.amount||data.member?.id!==owner||!Number.isSafeInteger(data.member?.coinBalance))throw Error('转出响应待核对，请保留页面重试')
   row.memberBalance=data.member.coinBalance;row.phase='paid';localStorage.setItem(MEMBER_WITHDRAWAL_KEY,JSON.stringify(row))
  }
  if(row.memberBalance!==undefined)syncMemberCoinBalance(owner,row.memberBalance)
  if(row.phase==='paid'){
   if(readCoinBalance()+row.amount>MAX_COIN_BALANCE)throw Error('转出已扣款，浏览币空间不足；使用部分浏览币后再打开账号恢复')
   row.before=readCoinBalance();row.phase='crediting';localStorage.setItem(MEMBER_WITHDRAWAL_KEY,JSON.stringify(row))
  }
  const current=readCoinBalance(),before=row.before!
  if(current!==before&&current!==before+row.amount)throw Error('浏览币余额发生变化，转出记录已保留，请勿重复转出')
  if(current===before&&setCoinBalance(before+row.amount)!==before+row.amount)throw Error('浏览币保存失败，请重试恢复')
  localStorage.removeItem(MEMBER_WITHDRAWAL_KEY)
  return row.amount
 })
 inFlight={owner,task}
 return task.finally(()=>{inFlight=undefined})
}
