import { ORIGINAL_GAME_SCHEMA, qualifyOriginalGameSql } from './original-game-schema.ts'
import { postgresDatabase, type DatabaseLike } from './postgres-d1.server'

export function forwardOriginalGameDatabase(connectionString: string): DatabaseLike {
  const db = postgresDatabase(connectionString)
  return { prepare: query => db.prepare(qualifyOriginalGameSql(query)), batch: statements => db.batch(statements) }
}

let schemaReady: Promise<void> | undefined
export async function ensureOriginalGameSchema(db: DatabaseLike) {
  schemaReady ??= db.batch(ORIGINAL_GAME_SCHEMA.map(sql => db.prepare(sql))).then(() => undefined).catch(error => {
    schemaReady = undefined
    throw error
  })
  await schemaReady
}
