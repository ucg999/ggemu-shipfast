// One allowance per prize. Shifting credit into the prize also raises win,
// so an increase alone is not evidence of another payout.
export function awardLeft() {
  let awaitingPrize = true, guess = null, moves = 0, available = false
  return {
    start() {
      awaitingPrize = true
      available = false
      guess = null
    },
    restore(win, used) {
      awaitingPrize = !win
      available = win > 0
      moves = used || 0
      guess = null
    },
    guess(win, credit) {
      if (available && win > 0 && !guess) guess = {win, credit}
    },
    observe(win, credit, ready) {
      if (!ready || win <= 0) return false
      if (!awaitingPrize && !(guess && win > guess.win && credit >= guess.credit)) return false
      awaitingPrize = false
      available = true
      moves = 0
      guess = null
      return true
    },
    cancelGuess() { guess = null },
    take(win, ready) {
      if (!available || !ready || win <= 0) return '请在中奖后左移'
      if (moves >= 2) return '本次中奖已左移 2 次'
      guess = null
      moves++
      return ''
    },
    used() { return moves }
  }
}
