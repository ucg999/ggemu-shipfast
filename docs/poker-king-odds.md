# Poker King entertainment odds

Requested and deployed as V1.0.26 on 2026-10-28.
The user requested lower win frequency and a gradual long-term consumption of
coins. No time-based balance deduction or forced individual-session loss is used.

The full 54-card deck, both wild jokers and payout table remain. Before a new
deal, up to eight candidate shuffled decks are sampled using fixed acceptance
weights, based on the result of the existing automatic hold policy. The accepted
deck is fixed before any card is displayed. Replacement draws take their cards
from that deck, preserve all held cards and pay the actual classified hand.

A reproducible 200,000-round simulation with automatic holds, stake 1, no lucky
card or guessing and no balance cap measured:

| Metric | Previous uniform dealing | New entertainment dealing |
| --- | ---: | ---: |
| Any payout, including break-even | 57.216% | 42.417% |
| Payout greater than stake | 30.847% | 17.799% |
| Gross payout / total stakes | 178.812% | 88.377% |

The new payout-ratio sample's approximate 95% interval was 87.273%–89.480%.
Every losing round additionally buying a lucky card measured a combined return
of 75.392% for that policy. These are sampled policy-specific results, not a
guarantee for every strategy or player. Manual holds and finite-session variance
can change results; short-term wins remain possible.

Color/size guessing uses bounded card sampling calibrated to a 90% gross return
for the submitted selection. Selections whose original expectation is already
below 90%, such as suit-only guesses, are not reduced further. Jokers still win
all submitted guesses, sevens still push the size portion, and all payouts stay
unchanged. In 100,000 samples per selection, red returned 89.742%, small 90.344%,
suit-only 83.034%, and equal red+small stakes 89.535%.

Reproducible scripts/results are in `tmp/simulate-poker-return.mjs`,
`tmp/simulate-poker-lower-return.mjs`, `tmp/poker-return-simulation.json`,
`tmp/poker-lower-return-simulation.json`, and
`tmp/poker-lower-guess-simulation.json`. Targeted rule, payment and PostgreSQL
checks pass; held-card integrity, payout preservation and bounded sampling have
dedicated tests. Cloudflare environment variables are unchanged.


## Fruit machine ordinary-return calibration

The user clarified that the shared cumulative jackpot is an extra luck award.
Its rules are retained: every completed normal paid spin adds one coin; half a
compare loss is contributed, rounded down. A pool over 100 can still be awarded
to a member whose bomb caused a real deduction. These extra awards are excluded
from the ordinary-return target. No pool-contribution schema migration is needed.

Normal landing weights now include the full expected lucky/gold bonus cycle,
bomb deductions, and up to three ghost deductions. Finite CREDIT limits on
actual deductions are included. One shared factor keeps all four special cells
equally likely. Every track position retains a positive weight, including BAR
100; the named bonus distributions and payout multipliers remain unchanged.
The 23rd-index bell x2 agrees across standard, bomb and bonus symbol maps.
Mode exits retain the existing 0–3 free-spin rule. Compare winning probability
remains 45%, with unchanged doubling and half-loss pool contributions.

Each of eleven bet patterns was simulated for 200,000 paid cycles. Net ordinary
returns (prizes minus bomb/ghost deductions, divided by paid stakes; excluding
extra cumulative awards) were 83.286% for all-one bets, 83.804% for all-nine bets,
and 82.736% for mixed bets. Single-symbol patterns were also below stake input.
Independent small-CREDIT simulations (1, 5 and 20 coins available after the paid
stake) likewise showed ordinary returns below input. A player's short-term
balance can increase on a jackpot, so no monotonic individual loss is promised.

The poker deal preserves five-of-a-kind and royal flush draws with positive
acceptance weights; the final 200,000-round sample included both. Validation:
64 targeted tests, PostgreSQL settlement checks and production build. All odds
changes were deployed as V1.0.26. See
`tmp/fruit-lower-return-simulation.json` and
`tmp/fruit-small-credit-simulation.json` for the sampled results.


## V1.0.26 deployment verification

Cloudflare version `006731ba-ca9c-4ceb-bdcc-326f17cf9771`. Includes the
full-screen firework celebration for full house and higher poker hands, plus the
ordinary return calibration above. The shared cumulative jackpot remains an
extra award with its original contribution and eligibility rules. All 64 targeted
tests, both PostgreSQL settlement checks and production build passed. Both game
pages, poker rankings and the shared jackpot endpoint returned HTTP 200. Live
V1.0.26 and the exact unchanged non-empty referral value were verified; remote
environment variables were not overridden.


## V1.0.27 random add-on games and fresh rankings

Per the user's subsequent request, add-on games are independent of the normal
return calibration: poker guesses now draw uniformly from all 54 cards, including
both wild jokers; lucky cards draw uniformly from the remaining undealt cards.
Fruit compare is 50/50. Gold, ghost, bomb and lucky cells each retain a fixed
5.5% normal-spin chance independent of bets and CREDIT; their awards and penalties
are excluded from the ordinary-symbol return budget. Free-mode symbol draws
also ignore wager weighting. The historical V1.0.26 full-cycle return simulations
above do not describe this new configuration. Shared jackpot rules are unchanged.

Explicit ranking refreshes bypass memory/edge/in-flight cached results. Poker
first checkpoints pending completed results without transferring CREDIT; fruit
first flushes deferred score records. Ordinary gameplay still settles locally.
Community main/weekly/champion/single-cashout/bonus boards, wanted rankings and
account coin rankings support fresh reads; the account total now reads current
balances rather than the former daily snapshot.

GB and FC standalone players and desktop cartridge dialogs now participate in
the existing actual-playtime tracker. Browsing a cartridge library alone does
not count as gameplay. Background/closed games do not accumulate gameplay time.
All gameplay time is actual elapsed time, without multipliers.


V1.0.27 deployed successfully on 2026-10-28. Cloudflare version: `e39116af-1749-4af4-8d6b-12841dd53dcb`. All 61 targeted checks, PostgreSQL settlement checks and production build passed. Live footer version, both games, FC/GB players and forced-fresh ranking endpoints verified. The exact non-empty referral parameter is unchanged; no remote variable overrides were supplied.


## V1.0.28 cumulative-jackpot improvements

Eligible member bomb deductions now immediately flush the durable jackpot queue
in the background, using the server's actual pool without relying on the local
display threshold. Ordinary spins remain local. Failed immediate claims retry
every 15 seconds and on reconnect, retaining the same receipt IDs. Rewards and
pool deductions remain atomic; normal full payouts leave zero, while the existing
account balance cap retains unpaid amounts in the pool.

Award receipt IDs persist locally to suppress duplicate celebration on network
retries and page reloads. Stale pool fetches cannot overwrite newer settlement
results. All paid running-light bonus plans and newly acknowledged cumulative
awards trigger a five-second, pointer-transparent firework effect with reduced
motion support.

Validation: 26 targeted tests, PostgreSQL ordered settlement, four simultaneous
retries of one award, two competing winners, targeted type diagnostics and
production build. One prize ledger entry per winning receipt; competing players
pay only one prize from the same pool. No production wallet was modified for QA.


V1.0.28 deployed on 2026-10-28, Cloudflare version `61fcc55e-57f5-4b51-83b9-2184becf07f7`. Live footer, both game pages, jackpot and fresh-ranking endpoints verified. The original non-empty referral parameter is unchanged. Deployment used keep_vars with no variable overrides.


## V1.0.29 shared-pool changes

The jackpot now publishes each completed normal round and compare loss in the
background rather than mixing local estimates with delayed pool records. Manual
refresh first flushes durable pending contributions. Gameplay animations still
settle locally. Shared presence updates every ten seconds while visible, counts
distinct participants across tabs and expires disconnected connections after
45 seconds. Public snapshots include a receipt-linked last winner and award;
all players see the same pool and winner announcement near the rankings entry.

Guests are now eligible under the same bomb-deduction and pool-over-100 rule as
members. Their authoritative receipt awards the whole pool without touching a
member wallet. Browser credit uses a persistent per-receipt journal and Web Locks
across tabs; repeats do not add coins again and capped browser-wallet overflow
remains pending until space is available. Member prizes retain their account
destination and existing balance cap. Legacy guest receipts keep their browser
destination after login. Local preview uses its isolated test identity, never
production wallet data.

Validation: 29 targeted tests plus PostgreSQL concurrent duplicate claims,
competing winners, guest award/reset, presence deduplication and expiry.


V1.0.29 deployed on 2026-10-28, Cloudflare version `da95d952-5ad4-41c6-9eb4-0a11e419aad0`. Build and 29 targeted checks passed, together with PostgreSQL guest awards, duplicate claims, shared winners and presence tests. Live footer, game pages, fresh rankings and the shared-pool online/lastWinner fields verified. The exact non-empty referral parameter is unchanged; deployment supplied no remote variable overrides.
