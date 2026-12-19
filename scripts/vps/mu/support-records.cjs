// Read-only operator query. Run on the production host; records are never public.
const {DatabaseSync}=require('node:sqlite')
const db=new DatabaseSync(process.env.MU_DATABASE_PATH||'/var/lib/ggemu-production/leaderboard.sqlite',{readOnly:true})
try{
 const term=(process.argv[2]||'').trim()
 const rows=db.prepare("SELECT player_id AS websiteId,player_name AS name,datetime(recorded/1000,'unixepoch','+8 hours') AS beijingTime FROM mu_support WHERE (?='' OR player_id=? OR instr(player_name,?)>0) ORDER BY recorded DESC LIMIT 200").all(term,term,term)
 console.table(rows)
}finally{db.close()}
