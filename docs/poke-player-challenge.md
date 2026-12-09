# Offline Pokémon player challenge

Local implementation; deploy only when requested. Apply migration 0038 before
enabling it in production. The normal Pokémon arena retains its existing rules.

- Members publish three owned base forms and transfer 1–5,000 member coins into
  one shared team bankroll. At most one legendary is allowed, including the
  existing Ditto transformation exception. Browser-local coins are not deposited.
- Each owner selects a maximum whole-match stake of 1–1,000. On the opponent
  list, the challenger chooses the exact amount for each match. Its upper bound
  is the minimum of 1,000, both limits and both remaining bankrolls. Reusing a
  match operation ID with a different amount is rejected.
- The challenger may reorder the registered three pets for that match. The
  defender's order is shuffled server-side for every new match; evolution-unlock
  levels remain saved at registration. The shuffled order is frozen in the match
  snapshot, keeping retries and replays consistent without changing enrollment.
- “确定出战队伍” enrolls the team after confirming the coin transfer and stays
  on the setup screen; the offline team is available to other challengers.
  “找人挑战” opens the separate `/$locale/poke-trainers` page (enrolling first
  when necessary). The owner chooses a
  trainer and clicks “挑战” there; enrollment never starts a match automatically.
  Each trainer row shows the published
  bankroll and challenge wins/losses. The server rejects self, busy or unavailable targets
  and retains both version/lock guards for selected opponents.
- The first screen contains deployment settings and those two distinct actions.
  Owned pets are selected from a compact Pokédex, with duplicate picks
  swapping existing positions. Initial deposit defaults to the available member
  balance (up to 1,000) unless edited, and invalid setup reasons are displayed.
  Published trainers and personal match history
  are displayed on the second screen. Team cards support pointer/touch drag swaps
  and keyboard ordering, without arrow buttons; order changes remain local until
  enrollment or a match request is submitted.
- The second screen has an explicit return-to-settings button. Exhausted teams
  may enroll again after the previous match ends without an empty withdrawal step.
- Another enrolled member can challenge an offline team. There is no background
  loop simulating battles for every offline account, and no self-matching.
- A server-generated seed drives the existing battle simulation. Results commit
  before playback, so closing the page never cancels a loss. Both teams stay locked
  until the match duration expires. An exhausted team leaves the matching pool.
- The winning bankroll increases by the stake and the losing bankroll decreases
  by the same amount. No coins are minted and no member wallet is debited mid-match.
- Exit transfers escrow back to the member wallet. If the wallet's 99,999 limit
  prevents a full return, the remainder stays parked outside the matching pool
  and can be claimed after spending some wallet coins.
- Challenge wins/losses are separate from normal arena streaks, collection and
  injuries. Winning coins may accumulate beyond the initial enrollment limit.

## Storage and recovery

Entering the arena as a member requests one indexed defense report, with no
polling or database writes. It summarizes newly completed defenses and shows at
most ten details. Dismissing it saves the server time locally per member/browser;
unfinished battles remain eligible for the next visit. First visits on another
device can show existing history again. Attacking matches are excluded.

The D1 entry stores only a small team setup, current bankroll, stake consent,
version and lock. Each match stores two frozen setups, one seed, authoritative
result and financial summary. Full animation events are generated in memory and
are never saved in D1. Replay is authorized for the two participants only; the
stored result remains authoritative across later battle-code updates.

A fresh challenge reuses its already-computed plan for the response, after
checking that its seed, start time and setup match the committed match row.
Retries and replays regenerate from the stored snapshot instead. There is no
cross-request animation cache and no additional database payload.

Join/exit use a recoverable funding journal. An entry is unavailable to matching
while funding/withdrawing. Member wallet writes use a separate `poke-challenge:`
receipt namespace and a locked, idempotent wallet transaction. This prevents a
normal arena purchase receipt from being reused as challenge funding. Finalized
funding snapshots are compacted immediately; pending snapshots remain recoverable.

Matching inserts one result and updates both entries in one D1 transaction with
version and lock guards. Two simultaneous challengers cannot spend the same team
bankroll. The lobby requests at most 20 entries, matching considers at most 100
available opponents and each member sees at most 10 recent matches. Client
data loads once on entry and only reloads when manually requested. Concurrent
initial reads are deduplicated. No lobby polling runs; animation ticks do not send requests.

Tests use isolated in-memory game/wallet databases and cover deposit/stake caps,
owner-specific levels, attack/defense order, replay permissions, repeated request
receipts, money conservation, offline losses and exhaustion, rollback after a
wallet success, full-wallet partial returns, and stale/concurrent match guards.
No real account coins are used for automated tests.
