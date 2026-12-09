# Pokémon storage maintenance

Completed and business-rejected operations keep their IDs, request, wallet delta,
base version, status and error. Their `next_state_json` becomes `{}`. The completed
profile update and snapshot compaction share the same D1 transaction. Pending
operations retain the full snapshot until wallet and progress recovery completes.

Reading an existing profile performs no write. Ranking updates only run when
the nickname or ranking metrics change; ordinary purchases/team edits do not
rewrite ranking indexes or move a tied score's timestamp.

## Historical snapshots

The main Worker runs daily at 04:00 Asia/Shanghai (`0 20 * * *` UTC). It compacts
up to ten batches of fifty records, stops immediately on an empty/partial batch,
and logs the compacted count and whether the budget was reached. The partial
cleanup index keeps the daily query limited to uncompressed finalized snapshots.
The schedule runs on Cloudflare independently of a local computer. No public
maintenance endpoint is added.

After publishing the storage change, audit the target database:

```powershell
./scripts/compact-poke-snapshots.ps1 -AccountId <account-id> -DatabaseId <database-id>
```

Apply bounded cleanup with the same IDs and `-Apply`. The default limit is 100
batches of 50 rows. Re-run if that limit is reached. The script uses the existing
Wrangler OAuth session, never prints the token and does not create a public API.
Refresh the session with Wrangler if authentication expires.

Only finalized snapshots are compacted. Any operation referenced by a profile's
`busy_operation_id` is excluded, including inconsistent finalized/busy records
that should be investigated separately. No profile, receipt or wallet is deleted.
Historical completed requests can still be retried without spending twice.

Compaction removes the redundant JSON payload; physical database file size may
remain larger because SQLite pages can be reused. Check D1 metrics after cleanup
rather than assuming the reported file size instantly shrinks. Do not recreate
the production database or run an unverified vacuum as part of this maintenance.

Regression coverage includes transaction rollback after a wallet success,
pending recovery, compacted receipt retries, bounded cleanup, busy exclusions,
profile preservation and unchanged ranking timestamps.

## Production rollout: V1.0.49, 2026-11-01

- Daily cron and fetch handler deployed together; remote schedule verified.
- D1 binding fingerprints and the existing referral value were preserved.
- All 3,699 operation receipts retained; finalized snapshot payload fell from
  339,608,904 bytes to 7,398 bytes. No finalized snapshots remained uncompressed.
- All 9 profiles retained, with their combined 5,105-byte payload unchanged.
- D1 reported size decreased from 357,134,336 to 22,958,080 bytes after cleanup.
- 43 Pokémon/maintenance tests passed and the production build passed. The full
  repository suite still has two unrelated existing FC/GB guest-access test
  failures: those tests expect anonymous collection, while current library APIs
  require a member. This rollout did not change those library access rules.
- Pre-maintenance Time Travel bookmark and aggregate verification reports are
  stored privately under `tmp/poke-release-1.0.49/`.
