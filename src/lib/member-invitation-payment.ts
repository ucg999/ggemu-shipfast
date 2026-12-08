import { INVITATION_EXCHANGE_PRICE } from './member-invitation-exchange.ts'

export const INVITATION_RECEIPT_KEY = 'ggemu-invitation-exchange-v1'
const PREVIOUS_INVITATION_EXCHANGE_PRICES = [200, 500, 1000]
export type InvitationReceipt = {
  requestId: string
  state: 'unpaid' | 'prepared' | 'paid'
  before?: number
  after?: number
  code?: string
}
type ReceiptStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function readInvitationReceipt(storage: ReceiptStorage): InvitationReceipt | null {
  const raw = storage.getItem(INVITATION_RECEIPT_KEY)
  if (!raw) return null
  const receipt = JSON.parse(raw) as InvitationReceipt
  if (!receipt || !/^[a-f0-9-]{36}$/i.test(receipt.requestId) || !['unpaid', 'prepared', 'paid'].includes(receipt.state)) throw new Error('兑换记录异常，请联系站长处理')
  if (receipt.state !== 'unpaid') {
    const price = receipt.before! - receipt.after!
    if (!Number.isInteger(receipt.before) || !Number.isInteger(receipt.after) || receipt.after! < 0 ||
        (price !== INVITATION_EXCHANGE_PRICE && !PREVIOUS_INVITATION_EXCHANGE_PRICES.includes(price))) {
      throw new Error('兑换扣币记录异常，请联系站长处理')
    }
  }
  return receipt
}

export function saveInvitationReceipt(storage: ReceiptStorage, receipt: InvitationReceipt) {
  storage.setItem(INVITATION_RECEIPT_KEY, JSON.stringify(receipt))
}

export function payInvitationReceipt(storage: ReceiptStorage, receipt: InvitationReceipt, balance: () => number, spend: (amount: number) => boolean) {
  if (receipt.state === 'paid') return receipt
  if (receipt.state === 'unpaid') {
    const before = balance()
    if (before < INVITATION_EXCHANGE_PRICE) throw new Error(`浏览币不足，需要 ${INVITATION_EXCHANGE_PRICE} 币`)
    receipt = { ...receipt, state: 'prepared', before, after: before - INVITATION_EXCHANGE_PRICE }
    saveInvitationReceipt(storage, receipt)
  }
  const current = balance()
  if (current !== receipt.before && current !== receipt.after) throw new Error('上次兑换中断后余额发生变化，请联系站长核对，避免重复扣币')
  if (current === receipt.before && !spend(receipt.before! - receipt.after!)) throw new Error('扣币失败，请检查浏览器存储后重试')
  const paid: InvitationReceipt = { ...receipt, state: 'paid' }
  saveInvitationReceipt(storage, paid)
  return paid
}
