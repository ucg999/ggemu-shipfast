export type FundingOwner = { kind: 'browser' } | { kind: 'member'; id: string }

// Keep the active round's owner fixed while account discovery runs independently.
export function createCoinGameSession() {
  let verifiedMember: string | null = null
  let owner: FundingOwner | null = null
  let exiting = false
  let closing: Promise<void> | null = null
  return {
    verify(memberId: string | null) { verifiedMember = memberId },
    begin(): FundingOwner {
      if (exiting) throw new Error('正在退币退出，不能开始新一局')
      owner ??= verifiedMember ? { kind: 'member', id: verifiedMember } : { kind: 'browser' }
      return { ...owner }
    },
    owner() { return owner && { ...owner } },
    complete() { owner = null },
    isExiting() { return exiting },
    exit(actions: { waitForRound: () => Promise<void>; refund: (owner: FundingOwner | null) => Promise<void>; reset: () => Promise<void>; leave: () => void }) {
      if (closing) return closing
      exiting = true
      closing = (async () => {
        await actions.waitForRound()
        await actions.refund(owner && { ...owner })
        await actions.reset()
        owner = null
        actions.leave()
      })().catch(error => {
        // Keep ownership and recovery records intact when settlement fails.
        closing = null
        throw error
      })
      return closing
    },
  }
}
