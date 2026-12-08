import { compactPokeOperations } from './poke-arena-store.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'

export const POKE_CLEANUP_CRON = '0 20 * * *'

// Bound daily maintenance work; historical backlogs use the separate CLI.
export async function runPokeMaintenance(db: DatabaseLike, compact = compactPokeOperations) {
  let compacted = 0
  for (let batches = 1; batches <= 10; batches++) {
    const changed = await compact(db, 50)
    compacted += changed
    if (changed < 50) return { compacted, batches, limitReached: false }
  }
  return { compacted, batches: 10, limitReached: true }
}
