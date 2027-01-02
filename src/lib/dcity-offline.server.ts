import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { dispatch, isSoloCommand, type Order, type Room, type Solo } from './dcity-orders.ts'
const lobbies:{dcity:Room[],ylwq:Room[]}={dcity:[],ylwq:[]}

// Preview only. Production injects its own serialized SQLite connection.
let devStore:DatabaseSync|undefined
function openPreview(){
 if(!devStore){
  mkdirSync('tmp',{recursive:true})
  devStore=new DatabaseSync('tmp/dcity-orders.sqlite')
  devStore.exec('PRAGMA busy_timeout=2000; CREATE TABLE IF NOT EXISTS dcity_orders (id TEXT PRIMARY KEY, payload TEXT NOT NULL)')
  devStore.exec(readFileSync('migrations/0001_create_leaderboards.sql','utf8'))
 }
 return devStore
}
let rankings:ReturnType<typeof previewDatabase>|undefined
export function previewRankings(){
 return rankings??=previewDatabase(openPreview())
}
// Commit the net gain in the very same SQLite transaction as the round.
// Only server-owned enrollment data determines the identity and receipt.
function rankRound(db:DatabaseSync,r:Order,game:string){
 if(!r.last||r.last.won<=r.last.spent)return
 const board='coin-'+game+'-net-v1'
 const receipt=board+':offline:'+r.id+':'+r.rounds
 db.prepare('INSERT INTO leaderboard_players(player_id,nickname) VALUES(?,?) ON CONFLICT(player_id) DO UPDATE SET nickname=excluded.nickname').run(r.owner,r.name)
 db.prepare('INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score) VALUES(?,?,?,?) ON CONFLICT(submission_key) DO NOTHING')
   .run(receipt,board,r.owner,r.last.won-r.last.spent)
}
export type CabinetWrite=(run:(db:DatabaseSync)=>Response)=>Promise<Response>
export async function offlineRequest(request:Request,owner:string,name:string,store=openPreview,write?:CabinetWrite){
 const url=new URL(request.url)
 const game=url.pathname==='/api/ylwq/offline'?'ylwq':'dcity'
 const rooms=lobbies[game]
 const scope=game==='ylwq'?'ylwq:':''
 const respond=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin'}})
 if(!owner)return respond({error:'请登录'},401)
 if(request.method!=='POST'||request.headers.get('origin')!==url.origin||
    !request.headers.get('content-type')?.startsWith('application/json'))return respond({error:'请求无效'},403)
 try{
   const text=await request.text()
   if(text.length>1024)return respond({error:'请求过长'},413)
   const cmd=JSON.parse(text)
   if(cmd.owner!==owner)return respond({error:'报名账号已变化'},403)
   const processCommand=(db:DatabaseSync)=>{
     db.exec('BEGIN IMMEDIATE')
     try{
       const now=Date.now()
       if(isSoloCommand(cmd.op)){
         if(!write)db.exec('CREATE TABLE IF NOT EXISTS dcity_solo(owner TEXT PRIMARY KEY,token TEXT NOT NULL,until INTEGER NOT NULL)')
         db.prepare('DELETE FROM dcity_solo WHERE until<=?').run(now)
         const device=scope+owner
         const solos=db.prepare('SELECT owner,token,until FROM dcity_solo WHERE owner=?').all(device) as Solo[]
         const result=dispatch([],device,cmd,now,false,[],name,solos)
         const current=solos[0]
         if(current)db.prepare('INSERT OR REPLACE INTO dcity_solo(owner,token,until) VALUES(?,?,?)').run(device,current.token,current.until)
         else db.prepare('DELETE FROM dcity_solo WHERE owner=?').run(device)
         db.exec('COMMIT')
         return respond(result)
       }
       if(game==='ylwq'&&cmd.op==='take'){
         // Require the host's live device lock as well as its reported seat
         // balance. Closing and settling must still work after lock expiry.
         const active=Number.isSafeInteger(cmd.hostCash)&&cmd.hostCash>0&&typeof cmd.token==='string'&&
           db.prepare('SELECT 1 FROM dcity_solo WHERE owner=? AND token=? AND until>?').get(scope+owner,cmd.token,now)
         if(!active){db.exec('COMMIT');return respond({seats:[]})}
       }
       // Only a signed-in owner can retrieve a previous result. Include one
       // completed order for the recap, without transferring its wallet receipt.
       const latest=cmd.op==='current'?db.prepare(`SELECT id FROM dcity_orders
         WHERE coalesce(json_extract(payload,'$.game'),'dcity')=? AND json_extract(payload,'$.owner')=? AND json_extract(payload,'$.phase')!='conflict'
         ORDER BY rowid DESC LIMIT 1`).get(game,owner):null
       const before=db.prepare(`SELECT payload FROM dcity_orders WHERE
         coalesce(json_extract(payload,'$.game'),'dcity')=? AND (id=? OR
         json_extract(payload,'$.phase') IN ('waiting','playing','paused')) ORDER BY rowid`)
         .all(game,cmd.op==='current'?String(latest?.id??''):typeof cmd.id==='string'?scope+cmd.id:'')
       const orders:Order[]=before.map(r=>JSON.parse(String(r.payload)))
       const previous=orders.map(r=>r.rounds||0)
       const nextRooms=rooms.slice()
       const result=dispatch(orders,owner,cmd,now,false,nextRooms,name,[],game==='ylwq'?6:4)
       const save=db.prepare('INSERT INTO dcity_orders(id,payload) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload')
       orders.forEach((r,i)=>{
         const value=JSON.stringify(scope?{...r,game}:r)
         if(value!==before[i]?.payload)save.run(scope+r.id,value)
         if((r.rounds||0)>(previous[i]||0))rankRound(db,r,game)
       })
       db.exec('COMMIT')
       rooms.splice(0,rooms.length,...nextRooms)
       return respond(result)
     }catch(error){db.exec('ROLLBACK');throw error}
   }
   return write?await write(processCommand):processCommand(store())
 }catch(error){
   const message=error instanceof Error?error.message:''
   return respond({error:/^[\u4e00-\u9fff，、]+$/.test(message)?message:'暂时无法同步离线记录，请重试'},409)
 }
}
