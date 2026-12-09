# Poker King coin play and Supabase rankings

## Current deployment: V1.0.26

Deployed on 2026-10-28, Cloudflare version
`006731ba-ca9c-4ceb-bdcc-326f17cf9771`. Ordinary entertainment return rates
were reduced for poker and fruit spins, with jackpot outcomes retained. Full
house and higher poker results trigger five-second full-screen fireworks.
Cumulative jackpot rules remain unchanged as an extra award. Validation and
simulation details are in `docs/poker-king-odds.md`.

## V1.0.25 deployment history

Deployed on 2026-10-27, Cloudflare version
`62129fd6-2121-43d1-9d7c-8fb121a5e0c8`. Poker King and coin entertainment
now use the offline entertainment flow documented below. All 53 targeted tests,
both PostgreSQL integration suites and the production build passed. The live
version and unchanged non-empty referral value were verified. Both game pages,
Poker King rankings and the shared jackpot endpoint returned HTTP 200 with no
preview responses. No Cloudflare environment variables were overridden.

## V1.0.24 deployment history


V1.0.24 was deployed on 2026-10-27, Cloudflare version
`9b21700c-bec7-42ec-91af-7bd727834e0f`. The live version and unchanged,
non-empty referral parameter were verified after deployment.

Current CREDIT entry follows the coin entertainment machine: browser coins
are used before member coins, an entry amount is loaded automatically, and
double-clicking CREDIT adds 100. Exit returns reserved coins to the browser bag;
interrupted requests reconcile on the next visit using persisted receipts.
Closed visit markers reject delayed actions from an exited visit. The session
schema adds `return_to_browser` and the private `poker_king_closed_visits` table.
Rankings refresh once on entry and then only on manual refresh. Normal rounds
continue using reserved CREDIT without querying the member coin balance.
Cached card faces and shorter overlapping flip transitions reduce delay. Full
house and higher hands pulse gold borders across all five cards. Poker King is
also listed in the coin-mode catalog.

Validation: 42 targeted tests and PostgreSQL integration passed; production
build passed. Arena, Poker King and coin-mode pages returned HTTP 200. The
repository still contains unrelated pre-existing TypeScript diagnostics.

## V1.0.25 offline entertainment sessions

User explicitly chose local entertainment outcomes on 2026-10-27. Deployed as V1.0.25.
Poker King now reserves CREDIT on entry, generates deals/draws/lucky cards/guesses
locally, and persists the full local session after every action. No per-round API
or account-balance query is made. Add-credit, cashout and exit requests checkpoint
local CREDIT and cumulative awards atomically to Supabase. Rankings load on entry
and then refresh manually; this visit's results appear after checkpoint/exit.

The private session column `offline_visit_id` reserves one active visit. Browser
Web Locks prevent the same local journal being played in two tabs; server checks
reject other visits and old server-round calls while a local visit is reserved.
An interrupted request keeps its fixed operation ID and checkpoint for replay.
Exit refunds are browser-wallet returns, matching the coin machine. Browser
closure during a request reconciles from the journal on the next entry. The full
local deck is intentionally available to the client under this entertainment
policy; range/shape validation and idempotency remain enforced.

Coin entertainment also generates normal-spin and compare outcomes locally.
Completed pool events are persisted and submitted in ordered batches on exit or
on recovery at the next entry. Shared pool awards use the actual global pool at
settlement, not the local estimated display; the machine marks eligible pending
awards. Existing pool receipts prevent replayed contributions and awards. Free
gold/ghost rounds remain outside pool contributions. Community score and bonus
writes are queued until exit; entry loads rankings once and later refreshes are
manual. Shared-room synchronization remains online.

Validation: 53 targeted tests passed; PostgreSQL integration covers poker offline
reserve/checkpoint/refund and fruit pool ordering/payout/retry. Production build
passed. Live deployment is V1.0.25.

## V1.0.25 performance optimization

Deployed as V1.0.25. Member identity validation and
round settlement now share one request-scoped PostgreSQL connection, without
caching authentication or weakening session-expiry checks. PostgreSQL commits
session CREDIT, the retry receipt, hand counts and coin totals in one statement
inside the existing row-locked transaction. SQLite retains its previous path.
POST responses include Server-Timing measurements for authentication and game
processing, so server delay can be distinguished from browser animation.

Card warming uses six independent lanes immediately after mount; a slow image
does not block the other faces. A bounded 128-hand evaluation cache avoids
repeating wildcard searches for the same cards during auto-hold and judging.
The same local 30-iteration joker judge/hold benchmark measured 268.1 ms before
and 10.0 ms after; this is computation time, not production network latency.

Validation: 33 targeted poker tests and production build passed. PostgreSQL
integration checks the two-statement locked-read/atomic-write path, duplicate
requests and concurrent payouts. An injected award-write failure verifies that
CREDIT, the round state and receipt all roll back together. Pre-existing
unrelated repository TypeScript errors remain.

## V1.0.23 deployment history


Prepaid CREDIT, manual ranking refresh and smoother flips deployed as V1.0.23
on 2026-10-27 (initial coin integration was V1.0.22). Cloudflare version:
`79c51d04-82b2-4e24-9524-ee0a7084fd45`. Existing Cloudflare environment variables
were preserved, and the live referral parameter was verified identical to the
non-empty pre-deployment value.

- Base bets are whole coins from 1 to 100. A deal deducts the stake once; drawing
  replacement cards has no additional fee. A losing hand can purchase one lucky
  card for the same stake. Existing optional color/suit/size guesses use the
  remaining round prize as their budget.
- Members choose how many account coins to reserve in CREDIT. Only deposit and
  cashout operations change the account wallet and its coin ledger. Ordinary
  rounds use the persisted game CREDIT and never read/update account balances.
  Identity-only authentication excludes the account balance. The server still
  draws cards, stores the remaining deck privately and evaluates hands. Account locks,
  round checks and operation receipts prevent repeated deductions, payouts and
  statistics when a request is retried or two tabs act concurrently.
- Member funding changes and its ledger commit atomically with CREDIT; game
  results and ranking counters commit atomically with the reserved game balance.
  Both use Supabase and the existing Hyperdrive connection. Balances stay
  within 0–99,999. No D1 table is used for these Poker King rankings.
- Each of the ten paying hand categories has its own cumulative hit count and
  exactly one champion. Equal counts are resolved by earliest update, then member
  ID. Initial auto-hold previews and guessing cards do not count as winning hands.
- The coin board was reset into a new top-ten net-winnings ranking. Each member
  visit contributes once when the player exits: actually credited prizes minus
  paid stakes, including negative visits. Funding transfers do not affect net
  winnings. The weekly board uses the same visit totals, closes on Monday at
  00:00 Beijing time, and awards its positive-net champion 2,000 account coins
  exactly once. A full account defers the award until it can accept all 2,000.
- Ranking reads occur only when the player presses Refresh. Neither page entry,
  funding nor game completion automatically fetches ranking data.
- Guests reserve existing browser coins in a separate persisted CREDIT, with no free refill; guest results do not
  enter the member rankings. Logging in switches to the member's server round.
- Development without database bindings uses an isolated SQLite preview with
  1,000 test coins and a visibly marked local test board. It never falls back to
  this database in production or when the real database is unavailable.

Supabase tables are created idempotently on first connection:
`poker_king_sessions`, `poker_king_receipts`, `poker_king_hand_counts`,
`poker_king_visit_totals_v2`, `poker_king_weekly_net_v2`, and
`poker_king_weekly_awards_v2`. The legacy `poker_king_coin_totals` remains
untouched but is no longer read for rankings. Other original-game records remain on D1 per the user's
separate storage decision.

The prepaid CREDIT upgrade adds `credit_coins` and `credit_enabled` to the
session table. Existing already-paid winnings stay in the account. On the first
funding operation, a legacy unfinished deal's original stake is refunded once,
in the same transaction, before activating CREDIT. Leaving the page never
deletes a reserved balance; cashout preserves any excess above wallet capacity.

Validation: poker rules/guess/coin transaction tests, SQLite transaction tests,
PGlite PostgreSQL integration (schema, retries, concurrent completion, wallet and
rankings), targeted TypeScript diagnostics, production build, local API and UI.
The repository's unrelated existing TypeScript diagnostics are not part of this
change. The production status API upgraded the actual Supabase CREDIT columns
and returned no automatic rankings; the manual ranking API returned HTTP 200
with preview=false. The website reports V1.0.23, and the live referral value
matches the privately recorded pre-deployment value exactly. The 28 targeted
tests and PostgreSQL integration checks passed, and local UI verification covered
depositing 20 test coins, playing without account-balance changes, cashing out,
and updating rankings only after an explicit refresh.
