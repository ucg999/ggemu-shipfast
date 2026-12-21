import { useEffect, useRef, useState } from 'react'
import type { PokerFundingAction } from '#/lib/poker-coin-store'

export function PokerCreditControls({ accountBalance, credit, disabled, cashoutDisabled, funding, error, onFund }: {
  accountBalance: number; credit: number; disabled: boolean; cashoutDisabled: boolean; funding: boolean; error: string
  onFund: (input: PokerFundingAction) => Promise<boolean>
}) {
  const [open,setOpen]=useState(false), [amount,setAmount]=useState(100)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close()},[open])
  const valid=Number.isSafeInteger(amount)&&amount>0&&amount<=accountBalance&&amount+credit<=99999
  return <div className="pk-credit-controls"><span>浏览币可用 <b>{accountBalance.toLocaleString()}</b> 币</span><div>
    <button type="button" disabled={disabled||funding} onClick={()=>{setAmount(Math.max(1,Math.min(100,accountBalance)));setOpen(true)}}>投币</button>
    <button type="button" disabled={disabled||cashoutDisabled||funding||credit<1} onClick={()=>void onFund({action:'cashout'})}>{funding?'结算中…':'退币'}</button>
  </div><dialog ref={dialog} className="pk-credit-dialog" aria-labelledby="pk-credit-title" onCancel={event=>{if(funding)event.preventDefault();else setOpen(false)}}>
    <h2 id="pk-credit-title">选择投币数量</h2><p>浏览币可用 {accountBalance.toLocaleString()} 游戏币</p>
    <label>投币数量<input aria-label="投币数量" type="number" min={1} max={Math.min(accountBalance,99999-credit)} step={1} inputMode="numeric" value={amount} onChange={event=>setAmount(Number(event.target.value))} disabled={funding}/></label>
    <div style={{gap:6,flexWrap:'wrap'}}>{[1,10,100,1000].map(n=><button key={n} type="button" disabled={funding||n>accountBalance||credit+n>99999} onClick={()=>setAmount(n)}>×{n}</button>)}</div>
    {amount>accountBalance&&<p role="alert" className="pk-credit-error">账户游戏币不足</p>}
    {amount+credit>99999&&<p role="alert" className="pk-credit-error">CREDIT最多可存99,999游戏币</p>}
    {error&&<p role="alert" className="pk-credit-error">{error}</p>}
    <p className="pk-credit-help">每局使用CREDIT，完成本局后可退回剩余游戏币。退出游戏自动退回游戏币袋。</p>
    <div><button type="button" disabled={funding} onClick={()=>setOpen(false)}>取消</button><button type="button" disabled={!valid||funding} onClick={async()=>{if(await onFund({action:'deposit',amount}))setOpen(false)}}>{funding?'投币中…':'确认投币'}</button></div>
  </dialog></div>
}
