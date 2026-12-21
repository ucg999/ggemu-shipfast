import type { DatabaseLike } from './postgres-d1.server.ts'

async function prepare(db: DatabaseLike) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS jzcf_machine_sessions (
    session_id TEXT PRIMARY KEY, invested INTEGER NOT NULL, returned INTEGER NOT NULL,
    wagered INTEGER NOT NULL, rounds INTEGER NOT NULL, awards INTEGER NOT NULL
  )`).run()
}

export async function recordMachine(db: DatabaseLike, data: Record<string, unknown>) {
  const { sessionId, invested, returned, wagered, rounds, awards } = data
  if (typeof sessionId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(sessionId)
    || ![invested,returned,wagered,rounds,awards].every(x=>typeof x==='number' && Number.isSafeInteger(x) && x>=0 && x<=2147483647)
    || Number(invested)<1 || Number(invested)>256000 || Number(returned)>65535 || Number(rounds)>Number(wagered)
    || Number(awards)>Number(wagered)+Number(returned)) throw new RangeError('无效的结算统计')
  await prepare(db)
  await db.prepare(`INSERT INTO jzcf_machine_sessions(session_id,invested,returned,wagered,rounds,awards)
    VALUES(?,?,?,?,?,?) ON CONFLICT(session_id) DO NOTHING`).bind(sessionId,invested,returned,wagered,rounds,awards).run()
}

export async function machineTotals(db: DatabaseLike) {
  await prepare(db)
  const row = await db.prepare(`SELECT SUM(invested) AS invested, SUM(returned) AS returned,
    SUM(wagered) AS wagered, SUM(rounds) AS rounds, SUM(awards) AS awards FROM jzcf_machine_sessions`).first<Record<string,number|string|null>>()
  return Object.fromEntries(Object.entries(row || {}).map(([key,n])=>[key,Number(n || 0)]))
}
