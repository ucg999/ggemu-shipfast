import type { DatabaseLike } from './postgres-d1.server.ts'

import { notifySiteStatsChanged } from './site-stats-changes.server.ts'

const seen = new Map<string, { at: number; pending?: Promise<void> }>()
const WINDOW_MS = 10 * 60_000
const WRITE_INTERVAL_MS = 5 * 60_000

export function isVisitorActivityRequest(request: Request) {
 const path = new URL(request.url).pathname
 const session = memberSession(request)
 if (['POST','PUT','PATCH'].includes(request.method)) return Boolean(session) && path.startsWith('/api/')
 if (request.method !== 'GET' || path.startsWith('/api/') || request.headers.get('sec-fetch-dest') !== 'document') return false
 return Boolean(session) || request.headers.get('sec-fetch-site') !== 'same-origin'
}

export async function recordVisitorActivity(db: DatabaseLike | undefined, request: Request, now=Date.now()) {
 if (!db || !isVisitorActivityRequest(request)) return
 const session=memberSession(request)
 const ip=request.headers.get('cf-connecting-ip')
 if (!session && !ip) return
 // Store only an opaque daily identifier, never raw cookies or IP addresses.
 const identity=nowToDay(now)+':'+(session?'session:'+session:'visitor:'+ip+':'+(request.headers.get('user-agent')||''))
 const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity))),b=>b.toString(16).padStart(2,'0')).join('')
 const previous=seen.get(key)
 if(previous?.pending)return previous.pending
 if(previous && now-previous.at<WRITE_INTERVAL_MS)return
 if(seen.size>=4096)for(const [id,row] of seen)if(!row.pending && (now-row.at>=WRITE_INTERVAL_MS||seen.size>=4096))seen.delete(id)
 const entry:{at:number;pending?:Promise<void>}={at:now}
 const task=(async()=>{
  await db.prepare(`INSERT INTO site_recent_activity(visitor_key,last_seen_ms) VALUES (?,?)
   ON CONFLICT(visitor_key) DO UPDATE SET last_seen_ms=excluded.last_seen_ms
   WHERE site_recent_activity.last_seen_ms < ?`).bind(key,now,now-WRITE_INTERVAL_MS).run()
  notifySiteStatsChanged()
 })().catch(error=>{
  seen.delete(key)
  console.warn('Visitor activity recording unavailable',error instanceof Error?error.message:'unknown')
 }).finally(()=>{entry.pending=undefined})
 entry.pending=task;seen.set(key,entry)
 return task
}

export async function readRecentVisitorActivity(db: DatabaseLike | undefined, now=Date.now()) {
 if(!db)return 0
 // Cleanup is demand-driven: nothing polls while the panel is closed.
 const rows=await db.batch([
  db.prepare('DELETE FROM site_recent_activity WHERE last_seen_ms < ?').bind(now-WINDOW_MS-WRITE_INTERVAL_MS),
  db.prepare('SELECT COUNT(*) AS count FROM site_recent_activity WHERE last_seen_ms >= ?').bind(now-WINDOW_MS),
 ])
 return Number(rows[1]?.results?.[0]?.count||0)
}
function memberSession(request: Request) {
 return request.headers.get('cookie')?.match(/(?:^|;\s*)(?:__Host-ucg999_member|ucg999_member)=([^;]+)/)?.[1]
}
function nowToDay(now:number){return new Date(now).toISOString().slice(0,10)}
