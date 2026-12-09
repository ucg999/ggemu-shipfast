import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Locale } from '#/lib/ggemu'
import { COIN_BALANCE_EVENT, readCoinBalance, spendBrowserCoinBalance, withBrowserCoinLock } from '#/lib/coin-wallet'
import { INVITATION_EXCHANGE_PRICE } from '#/lib/member-invitation-exchange'
import { INVITATION_RECEIPT_KEY, payInvitationReceipt, readInvitationReceipt, saveInvitationReceipt } from '#/lib/member-invitation-payment'
import type { InvitationReceipt } from '#/lib/member-invitation-payment'

type ExchangeResponse = { code: string; active: boolean; used: boolean; price: number; error?: string }

function subscribeBalance(callback: () => void) {
  window.addEventListener(COIN_BALANCE_EVENT, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(COIN_BALANCE_EVENT, callback)
    window.removeEventListener('storage', callback)
  }
}

async function requestExchange(action: 'reserve-invitation' | 'activate-invitation', requestId: string, email: string, ticket: string) {
  const response = await fetch('/api/member', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, requestId, email, ticket }),
  })
  const data = await response.json() as ExchangeResponse
  if (!response.ok) {
    if (/CONNECT_TIMEOUT|CONNECTION_CLOSED|CONNECTION_ENDED/i.test(data.error || '')) {
      throw new Error('数据库连接暂时超时，请点击继续兑换；会沿用原记录，不会重复扣币。')
    }
    throw new Error(data.error || '兑换暂时无法连接，请重试')
  }
  if (data.price !== INVITATION_EXCHANGE_PRICE || !/^UCG-[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(data.code)) throw new Error('兑换返回异常，请稍后重试')
  return data
}

export function InvitationCodeExchange({ locale, email, ticket, onCode }: { locale: Locale; email: string; ticket: string; onCode: (code: string) => void }) {
  const english = locale === 'en'
  const balance = useSyncExternalStore(subscribeBalance, readCoinBalance, () => 0)
  const [busy, setBusy] = useState(false)
  const [supported, setSupported] = useState<boolean | null>(null)
  const [pending, setPending] = useState(false)
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    setSupported(Boolean(navigator.locks))
    try {
      const receipt = readInvitationReceipt(localStorage)
      setPending(Boolean(receipt))
      if (receipt?.state === 'paid' && receipt.code) {
        setCode(receipt.code)
        onCode(receipt.code)
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '无法读取兑换记录')
    }
  }, [onCode])

  async function exchange() {
    if (busy || !supported) return
    setBusy(true)
    setMessage('')
    try {
      const nextCode = await navigator.locks.request('ggemu-invitation-exchange', async () => {
        let receipt: InvitationReceipt | null = readInvitationReceipt(localStorage)
        if (!receipt) {
          if (readCoinBalance() < INVITATION_EXCHANGE_PRICE) throw new Error(`浏览币不足，需要 ${INVITATION_EXCHANGE_PRICE} 币`)
          receipt = { requestId: crypto.randomUUID(), state: 'unpaid' }
          saveInvitationReceipt(localStorage, receipt)
        }
        setPending(true)
        const reserved = await requestExchange('reserve-invitation', receipt.requestId, email, ticket)
        if (reserved.used) {
          localStorage.removeItem(INVITATION_RECEIPT_KEY)
          setPending(false)
          setCode('')
          throw new Error('上次兑换的邀请码已使用，可以再次兑换')
        }
        const reservedReceipt = receipt
        receipt = await withBrowserCoinLock(() => payInvitationReceipt(localStorage, reservedReceipt, readCoinBalance, spendBrowserCoinBalance))
        const activated = await requestExchange('activate-invitation', receipt.requestId, email, ticket)
        if (!activated.active || activated.used) throw new Error('邀请码状态发生变化，请联系站长核对')
        saveInvitationReceipt(localStorage, { ...receipt, code: activated.code })
        return activated.code
      })
      setCode(nextCode)
      onCode(nextCode)
      setMessage(english ? 'Code ready. It has been filled in above.' : '邀请码已自动填入，每个码只能注册一次。')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '兑换中断，请点击继续兑换找回原码')
    } finally {
      setBusy(false)
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code)
      setMessage(english ? 'Copied' : '邀请码已复制')
    } catch {
      setMessage(english ? 'Select and copy the code in the field above.' : '请在上方邀请码输入框中长按复制。')
    }
  }

  return <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
    <p className="text-xs text-black/65">{english ? `Browser coins ${balance} · ${INVITATION_EXCHANGE_PRICE} coins per code` : `当前浏览币 ${balance} · ${INVITATION_EXCHANGE_PRICE} 币兑换一个邀请码`}</p>
    <div className="mt-2 flex flex-wrap gap-2">
      <button className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold disabled:opacity-50" disabled={busy || !supported || (!pending && balance < INVITATION_EXCHANGE_PRICE)} onClick={() => void exchange()} type="button">
        {busy ? (english ? 'Processing…' : '处理中…') : pending ? (english ? 'Recover / continue' : '找回邀请码 / 继续兑换') : (english ? `Exchange ${INVITATION_EXCHANGE_PRICE} browser coins` : `${INVITATION_EXCHANGE_PRICE} 浏览币兑换邀请码`)}
      </button>
      {code ? <button className="rounded-lg border border-black/20 px-3 py-2 text-sm" onClick={() => void copyCode()} type="button">{english ? 'Copy code' : '复制邀请码'}</button> : null}
    </div>
    {supported === false ? <p className="mt-2 text-xs text-black/60">{english ? 'Use a current browser that supports secure exchange.' : '请使用支持安全兑换的新版浏览器。'}</p> : null}
    {message ? <p className="mt-2 text-xs leading-5 text-black/70" role="status">{message}</p> : null}
  </div>
}
