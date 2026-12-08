import type { PokerOfflineSession } from './poker-offline.ts'
import { pokerCreditLoadPlan } from './poker-credit-policy.ts'

export type LocalPokerSession = PokerOfflineSession & { localSettlement: true; availableMember: number; memberFunded: number; browserFunded: number; played: boolean; expiresAt: number }
export function newLocalPokerSession(memberBalance: number, id: string, now = Date.now()): LocalPokerSession {
  return { localSettlement: true, visitId: id, balance: 0, state: null, handCounts: {}, wonCoins: 0, netCoins: 0, availableMember: memberBalance, memberFunded: 0, browserFunded: 0, played: false, expiresAt: now + 3_600_000 }
}
export function loadLocalPoker(session: LocalPokerSession, amount: number, browserBalance: number) {
  const plan = pokerCreditLoadPlan(amount, browserBalance, session.availableMember)
  if (session.balance + plan.amount > 99999) throw Error('CREDIT最多可存99,999游戏币')
  return { browserCharged: plan.browserAmount, next: { ...session, balance: session.balance + plan.amount, availableMember: session.availableMember - plan.memberAmount, memberFunded: session.memberFunded + plan.memberAmount, browserFunded: session.browserFunded + plan.browserAmount } }
}
export function localPokerExitPlan(session: LocalPokerSession) {
  // Opening and closing without playing reverses only the local reservation.
  return session.played ? { delta: -session.memberFunded, browserReturned: session.balance } : { delta: 0, browserReturned: session.browserFunded }
}
