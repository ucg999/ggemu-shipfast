import type { DatabaseLike } from './postgres-d1.server.ts'
export async function saveRaidenScore(db:DatabaseLike,actor:string,memberId:string|null,name:string,device:string,elapsedMs:number,score:number){
 if(!memberId)return
 if(!db.transaction)throw new Error('排行榜数据库尚未配置')
 await db.transaction(async tx=>{
  await tx.prepare('INSERT OR IGNORE INTO raiden_players(actor_key,member_id,display_name) VALUES (?,?,?)').bind(actor,memberId,name).run()
  // Serialize account updates before reading the per-device high-water mark.
  await tx.prepare('UPDATE raiden_players SET display_name=? WHERE actor_key=?').bind(name,actor).run()
  const previous=await tx.prepare('SELECT elapsed_ms FROM raiden_devices WHERE actor_key=? AND device=?').bind(actor,device).first<{elapsed_ms:number}>()
  const delta=Math.max(0,elapsedMs-Number(previous?.elapsed_ms||0))
  await tx.prepare('INSERT INTO raiden_devices(actor_key,device,elapsed_ms) VALUES (?,?,?) ON CONFLICT(actor_key,device) DO UPDATE SET elapsed_ms=CASE WHEN raiden_devices.elapsed_ms>excluded.elapsed_ms THEN raiden_devices.elapsed_ms ELSE excluded.elapsed_ms END').bind(actor,device,elapsedMs).run()
  await tx.prepare('UPDATE raiden_players SET total_ms=total_ms+?,best_score=CASE WHEN best_score>? THEN best_score ELSE ? END WHERE actor_key=?').bind(delta,score,score,actor).run()
 })
}
