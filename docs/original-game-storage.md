# Original-game storage: Cloudflare D1

Status: source switched back to D1 on 2026-10-26 at the user's request.
Deployed in V1.0.19 on 2026-10-26.

## Routing and boundaries

- D1 is selected in code, independent of any legacy storage environment variable.
- `wrangler.jsonc` keeps `keep_vars=true` and supplies no variable overrides, so
  deployments preserve the user's existing Cloudflare environment values.
- `originalGameDb()` reads and writes `LEADERBOARD_DB`, the existing
  `ucg999-leaderboard` D1 database. A missing binding fails explicitly instead of
  silently sending original-game records to the member database.
- New scores, submissions, total rankings, weekly rankings and settlements,
  single-cashout records, bonus-light hit records and bonus champions all follow
  the same D1 route through `/api/coin-challenge-community`.
- D1 continues its existing history. Its ranking cache keys are separate from
  Supabase cache keys. Public rankings retain a one-hour TTL; member-specific
  rewards are not publicly cached.
- Account balances and the coin ledger keep their existing member database.
  The coin jackpot also keeps its existing member database.
- Exception requested on 2026-10-27: Poker King uses Supabase for member coin
  rounds and its per-hand champions / total-winnings top-five rankings. Other
  original games continue using D1. See [poker-king-coins.md](./poker-king-coins.md).

## Data preservation

The earlier forward-only Supabase configuration was deployed in V1.0.14 on
2026-10-26. No historical D1 data was copied or deleted. Switching back reuses
the D1 dataset; it does not merge records written during the Supabase period.
Both datasets are preserved. No migration or deletion is part of this change.

## Deployment

The V1.0.19 deployment applied this routing change without changing Cloudflare
environment variables. Follow the normal patch-version rule at deployment time;
local edits do not bump versions. Keep D1 routing in code unless the user
explicitly changes the storage decision again. In particular, never change or
clear the user's existing `GGEMU_REFCODE` (`r` parameter) during deployment.
# Ranking read optimization and refresh behavior

Coin-challenge historical rankings retain their one-hour server caches. On a
cache miss, all nine bonus champion categories share one aggregate/window query,
with the existing count, last-hit-time and player-ID tie breaks. Together with
the cashout query this takes two reads instead of ten. The forwarding summary
storage path uses the same two-read structure and its original update-time tie
break. No new index, summary table or background write is needed.

Original-game ranking panels and the coin/wanted ranking pages load once when
opened and refresh again only through the manual button. Game score uploads,
wallet synchronization and reward claims remain independent. Poker's bfcache
return keeps wallet recovery but does not refresh rankings; the Pokémon panel
adds an explicit fresh-read button. Explicit opening/manual refresh requests
bypass stale public ranking snapshots.
