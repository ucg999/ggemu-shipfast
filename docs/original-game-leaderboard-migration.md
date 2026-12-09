# Original-game leaderboard migration to Supabase

**Cancelled by the user on 2026-10-26.** The plan below is historical.
The user subsequently requested D1 for new original-game records as well. The
current source configuration is D1 (deployment pending); see
[original-game-storage.md](./original-game-storage.md).
No historical D1 data was migrated.

Status: prepared, **not cut over**. The original-game API uses `originalGameDb()`,
which defaults to Cloudflare D1. Only set `ORIGINAL_GAME_RANKINGS_DB=supabase`
after the checks below pass; all other D1-backed features retain `leaderboardDb()`.
Do not change that binding until the checks below pass. This work does not require a version bump until deployment.

## Snapshot audit (2026-10-23)

An official D1 export of the four core tables is stored locally at
`tmp/original-game-d1-export.sql` (not for publication). It is 1,532,502 bytes.
The export contains 3 games, 30 players, 64 score rows, and 5,151 submission rows.
Supabase already has the corresponding tables, with 3 games, 4 players, 15 score rows,
and 72 submission rows. These counts are **not** proof that the rows are disjoint;
the import must upsert by stable keys, not append blindly.

D1 `SELECT COUNT(*)` currently fails with free-tier daily row-read limit error 7500.
The export succeeded, but it is only a point-in-time snapshot; writes after the
export must be reconciled before any cutover.

## Safe order

1. Compare Supabase's table definitions, constraints and indexes to D1 migrations
   `0001`, `0020`, `0026`, `0028`, and `0030`. Include all original-game weekly
   scores and settlement tables before moving any writes or reward claims.
2. Import into staging tables in Supabase. Preserve original IDs, submission keys,
   timestamps, and player IDs. Validate row counts and key-level checksums, then
   merge with conflict handling. Do not overwrite newer Supabase rows with older
   snapshot values.
3. Re-export or incrementally copy all D1 rows changed since the snapshot. Pause
   original-game submissions briefly for the final delta and verify parity.
4. Switch original-game leaderboard reads and writes together, behind a server-side
   configuration flag. Keep account/coin transactions on the existing member DB.
   Reward claims need an idempotent cross-database protocol or must be co-located
   with the coin ledger; never simply copy settlement flags between databases.
5. Validate every game leaderboard, bounty/arrest board, weekly settlement and
   pending reward against the pre-cutover output. Monitor errors and D1 row reads.
   Retain D1 data for rollback; do not delete it during cutover.

## Read amplification to remove

`loadHistoricalRankings()` currently aggregates `leaderboard_submissions` for
single-cashout and bonus-hit champions. The snapshot has 5,151 submissions;
moving the same full scans to Postgres would only relocate the load. Maintain a
small per-player summary (maximum cashout and hit counts by kind), backfilled from
the imported submissions and updated when a new submission is accepted. Keep the
public ranking response cached for one hour; reward/pending-claim checks remain
uncached and member-specific.

## Current blocker (2026-10-26)

The current attempt has not copied or switched production data. Cloudflare API
DNS resolution fails (ENOTFOUND api.cloudflare.com); repeated D1 queries and the
remote Supabase audit cannot currently connect. The public site remains reachable.
The previous D1 quota issue has not been re-confirmed. One newer audit result with
code 7500 says "too many terms in compound SELECT", which is a SQL query-size
error and must not be treated as a quota result.

An additional local D1 snapshot exists at
`tmp/original-game-d1-export-2026-10-24.sql`, but it is not a final-delta snapshot.
Resume by obtaining current D1 rows and the Supabase schema/data audit; do not
replace either database with an older snapshot. No configuration flag has changed.
Keep all exports local and outside version control.
