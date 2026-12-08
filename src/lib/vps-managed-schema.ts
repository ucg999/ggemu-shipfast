type Executor = { unsafe: (query: string, values?: any[]) => PromiseLike<any[]> }

// The VPS runtime role has application data access, not ownership of existing
// tables. Verify already-applied DDL instead of silently ignoring permission errors.
// Real schema changes are applied separately by the project owner before rollout.
export async function managedSchemaNoop(db: Executor, source: string): Promise<boolean> {
  const sql = source.trim().replace(/;\s*$/, '')
  const table = sql.match(/^CREATE TABLE IF NOT EXISTS (\w+)\s*\(/i)
  const index = sql.match(/^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS (\w+)\s+ON\b/i)
  const column = sql.match(/^ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+)\s/i)
  const bigint = sql.match(/^ALTER TABLE (\w+) ALTER COLUMN (\w+) TYPE BIGINT$/i)
  const rls = sql.match(/^ALTER TABLE (\w+) ENABLE ROW LEVEL SECURITY$/i)
  let verified = false
  if (table || index) {
    const name = (table || index)![1]
    const rows = await db.unsafe('SELECT relkind FROM pg_class WHERE oid=to_regclass($1)', ['public.' + name])
    verified = rows.length === 1 && (table ? ['r','p'].includes(rows[0].relkind) : ['i','I'].includes(rows[0].relkind))
  } else if (column || bigint) {
    const match = (column || bigint)!
    const rows = await db.unsafe("SELECT data_type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2", [match[1],match[2]])
    verified = rows.length === 1 && (!bigint || rows[0].data_type === 'bigint')
  } else if (rls) {
    const rows = await db.unsafe('SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass($1)', ['public.' + rls[1]])
    verified = rows[0]?.relrowsecurity === true
  } else if (!/^(?:CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE)\b/i.test(sql)) {
    return false
  }
  if (!verified) throw Error('VPS schema migration required before serving requests: ' + sql.replace(/\s+/g,' ').slice(0,140))
  return true
}
