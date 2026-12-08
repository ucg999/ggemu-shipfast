import {DatabaseSync} from 'node:sqlite'
import {randomBytes,randomUUID,pbkdf2Sync} from 'node:crypto'
if(process.env.VPS_ENV==='production')throw Error('Test account seeding is forbidden in production')
if(!process.env.TEST_LOGIN_PASSWORD)throw Error('TEST_LOGIN_PASSWORD required')
const db=new DatabaseSync(process.env.TEST_DB_PATH||'data/test.sqlite'),salt=randomBytes(16).toString('hex'),hash=pbkdf2Sync(process.env.TEST_LOGIN_PASSWORD,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex')
db.prepare('INSERT OR IGNORE INTO members(id,username,display_name,password_hash,password_salt,password_iterations,coin_balance,player_number) VALUES(?,?,?,?,?,?,?,?)').run(randomUUID(),'vpstest','测试账号（独立数据）',hash,salt,100000,1000,101)
db.close();console.log('Isolated test account ready')
