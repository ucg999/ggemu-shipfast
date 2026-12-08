import type {DatabaseLike} from './postgres-d1.server.ts'
export async function saveTswxpRank(db:DatabaseLike,actor:string,memberId:string,name:string,device:string,elapsedMs:number,score:number){
 if(!db.transaction)throw Error('排行榜数据库尚未配置')
 await db.transaction(async tx=>{
  await tx.prepare('INSERT OR IGNORE INTO raiden_players(actor_key,member_id,display_name) VALUES (?,?,?)').bind(actor,memberId,name).run()
  await tx.prepare('UPDATE raiden_players SET display_name=? WHERE actor_key=?').bind(name,actor).run()
  const advance=async(key:string,value:number)=>{
   const old=await tx.prepare('SELECT elapsed_ms FROM raiden_devices WHERE actor_key=? AND device=?').bind(actor,key).first<{elapsed_ms:number}>()
   const before=Number(old?.elapsed_ms||0),next=Math.max(before,value)
   await tx.prepare('INSERT INTO raiden_devices(actor_key,device,elapsed_ms) VALUES (?,?,?) ON CONFLICT(actor_key,device) DO UPDATE SET elapsed_ms=excluded.elapsed_ms').bind(actor,key,next).run()
   return next-before
  }
  const time=await advance(device,elapsedMs),won=await advance('wins:'+device,score)
  await tx.prepare('UPDATE raiden_players SET total_ms=total_ms+?,best_score=best_score+? WHERE actor_key=?').bind(time,won,actor).run()
 })
}
