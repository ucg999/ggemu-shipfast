import type { DatabaseLike } from './postgres-d1.server'
import { VipError } from './mu-vip.server'
import heroPositions from './mu-hero-positions.json'

// Frozen random placement order. Never reshuffle existing seats on refresh.
const capacity = heroPositions.length
let setup: Promise<void> | undefined
function init(db: DatabaseLike) {
  return setup ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS mu_wild_heroes (seat INTEGER PRIMARY KEY, series INTEGER NOT NULL, combat TEXT NOT NULL)').run()
    await db.prepare('CREATE TABLE IF NOT EXISTS mu_hero_names (label TEXT PRIMARY KEY, owner TEXT NOT NULL, hero TEXT NOT NULL)').run()
    await db.prepare('CREATE TABLE IF NOT EXISTS mu_hero_history (seat INTEGER PRIMARY KEY, owner TEXT NOT NULL, hero TEXT NOT NULL, cycle INTEGER NOT NULL, turn INTEGER NOT NULL, title TEXT NOT NULL, next_name TEXT NOT NULL, look TEXT NOT NULL, receipt TEXT NOT NULL, UNIQUE(owner,hero,cycle,turn))').run()
  })().catch(e => { setup=undefined; throw e })
}
// Never expose the account, backpack, currency, character ID or save itself.
function combatData(bytes: Uint8Array) {
  const safe=new Uint8Array(1308)
  for(const [start,end] of [[30,33],[48,208],[848,1028],[1044,1094]]) safe.set(bytes.subarray(start,end),start)
  for(let i=0;i<12;i++)if(safe[88+i*10]!==255)safe.fill(0,91+i*10,95+i*10)
  return btoa(String.fromCharCode(...safe))
}
export async function wildHeroes(db:DatabaseLike,after:number) {
  await init(db)
  return (await db.prepare('SELECT h.seat,h.title,h.turn,w.series,w.combat FROM mu_wild_heroes w JOIN mu_hero_history h ON h.seat=w.seat WHERE w.seat>? ORDER BY w.seat LIMIT 64').bind(after).all()).results
}
export async function heroBoard(db: DatabaseLike, map?: number, after = -1) {
  await init(db)
  const seats = map === undefined ? [] : heroPositions.flatMap((p, seat) => p[0] === map && seat > after ? [seat] : [])
  if (map !== undefined && !seats.length) return []
  const query = map === undefined
    ? db.prepare('SELECT seat,title,look,turn FROM mu_hero_history ORDER BY seat')
    : db.prepare('SELECT seat,title,look,turn FROM mu_hero_history WHERE seat IN (' + seats.map(() => '?').join(',') + ') ORDER BY seat').bind(...seats)
  const rows = (await query.all<{seat:number;title:string;look:string;turn:number}>()).results
  return rows.map(row => {
    const [map,x,y] = heroPositions[row.seat] ?? [0,144,126]
    return {...row,map,x,y}
  })
}

// The browser runs the simulation. Verify snapshot consistency here, not proof of combat.
export async function recordHero(db: DatabaseLike, owner: string, input: unknown) {
  const bad = () => new VipError('角色或任务数据不完整，请重新查询任务')
  if (!input || typeof input !== 'object') throw bad()
  const action = input as Record<string,unknown>
  if(action.mode==='verify'){
    const {receipt,id,turn,seat,title,look,next}=action
    if(typeof receipt!=='string'||receipt.length!==36||!Number.isInteger(turn)||!Number.isInteger(seat)||
       ![id,title,look,next].every(v=>typeof v==='string'))throw bad()
    await init(db)
    const row=await db.prepare('SELECT seat FROM mu_hero_history WHERE receipt=? AND hero=? AND turn=? AND seat=? AND title=? AND look=? AND next_name=?').bind(receipt,id,turn,seat,title,look,next).first()
    if(!row) throw bad()
    return {verified:true}
  }
  if(action.mode==='register'){
    const ids=action.ids
    if(!Array.isArray(ids)||ids.length>5||!db.transaction)throw bad()
    await init(db)
    return db.transaction(async tx=>{
      if(('dialect' in tx ? tx.dialect : '')!=='sqlite')await tx.prepare('LOCK TABLE mu_hero_history IN EXCLUSIVE MODE').run()
      const conflicts:string[]=[]
      for(const pair of ids){
        if(!Array.isArray(pair)||pair.length!==2||!pair.every(v=>typeof v==='string')||
            !/^[a-zA-Z0-9_-]{1,10}$/.test(pair[0])||!/^[一-鿿a-zA-Z0-9_-]{1,10}$/.test(pair[1]))throw bad()
        const id=pair[0],label=pair[1].toLowerCase()
        const used=await tx.prepare('SELECT owner,hero FROM mu_hero_names WHERE label=?').bind(label).first()
        if(used){
          if(used.owner!==owner||used.hero!==id)conflicts.push(pair[1])
          continue
        }
        const registered=await tx.prepare('SELECT COUNT(*) AS total FROM mu_hero_names WHERE owner=? AND label NOT IN (SELECT lower(title) FROM mu_hero_history WHERE owner=?)').bind(owner,owner).first<{total:number}>()
        if(Number(registered?.total)>=5)continue
        await tx.prepare('INSERT INTO mu_hero_names(label,owner,hero) VALUES(?,?,?)').bind(label,owner,id).run()
      }
      return {conflicts}
    })
  }
  const {id,title,next,look,save} = input as Record<string,unknown>
  if (typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,10}$/.test(id)||
      typeof title!=='string'||!/^[一-鿿a-zA-Z0-9_-]{1,10}$/.test(title)||
      typeof look!=='string'||!/^[0-9a-f]{22}(0[0-9a-f]){8}$/.test(look)||
      typeof save!=='string'||save.length>2000) throw bad()
  if (typeof next!=='string'||!/^[一-鿿a-zA-Z0-9]{1,10}$/.test(next)||
      !/^.{4,10}$/.test(next.replace(/[一-鿿]/g,'xx'))||/^Z[QT][A-Z0-9]{8}$/i.test(next)||
      next.toLowerCase()===title.toLowerCase()) throw new VipError('请使用不同的新名字，长度 4～10 格，汉字占两格')
  const bytes=Uint8Array.from(atob(save), c=>c.charCodeAt(0))
  if(bytes.length!==1472) throw bad()
  const data=new DataView(bytes.buffer)
  const turn=data.getUint32(1308,true)+1,cycle=data.getUint32(1312,true)
  if(turn>10000||data.getUint16(30,true)!==400||data.getUint32(1336,true)!==turn||
     data.getUint32(1340,true)!==9||bytes.slice(1344,1456).some(Boolean)||data.getUint32(1460,true)>3||data.getUint32(1464,true)!==0||
     new TextDecoder().decode(bytes.slice(19,30)).split('\0')[0]!==id||
     (parseInt(look.slice(0,2),16)>>5)!==(bytes[32]>>4)||bytes[32]>50) throw bad()
  // The first 12 ten-byte inventory records are equipment. Decode both index formats.
  let series = -1
  for (let slot = (bytes[32] >> 4) === 3 ? 3 : 2; slot <= 6; slot++) {
    const at = 88 + slot * 10
    const index = bytes[at] | ((bytes[at+7] & 128) << 1) | ((bytes[at+9] & 240) << 5)
    const section = index < 512 ? index >> 5 : Math.floor((index - 512) / 480)
    const sub = index < 512 ? index % 32 : (index - 512) % 480 + 32
    const level = (bytes[at+1] >> 3) & 15
    if (section !== slot + 5 || level < 10 || (series !== -1 && series !== sub))
      throw new VipError('请穿齐同系列防具，每件至少 +10，魔剑士免头盔')
    if (parseInt(look.slice(22+slot*2,24+slot*2),16) !== level)
      throw new VipError('装备已变化，请重新提交形象')
    series = sub
  }
  await init(db)
  if(!db.transaction) throw new Error('Transaction required')
  return db.transaction(async tx=>{
    // Serialize seat allocation and both name claims in the same transaction.
    if(('dialect' in tx ? tx.dialect : '')!=='sqlite')await tx.prepare('LOCK TABLE mu_hero_history IN EXCLUSIVE MODE').run()
    const prior=await tx.prepare('SELECT title,next_name,look,turn,cycle,seat,receipt FROM mu_hero_history WHERE owner=? AND hero=? ORDER BY seat DESC LIMIT 1').bind(owner,id).first<{title:string;next_name:string;look:string;turn:number;cycle:number;seat:number;receipt:string}>()
    if(prior && prior.turn===turn && prior.cycle===cycle){
      if(prior.title!==title) throw bad()
      if(action.livePreview===true && prior.next_name!==next)
        throw new VipError('本轮已预留新名字「'+prior.next_name+'」，请用该名字继续转生')
      if(action.livePreview===true && prior.look!==look){
        // Only repair a missing wing on the same character and round.
        const wingAt=88+7*10
        const wing=bytes[wingAt] | ((bytes[wingAt+7]&128)<<1) | ((bytes[wingAt+9]&240)<<5)
        const sub=wing-384
        const byte=(v:string,i:number)=>parseInt(v.slice(i*2,i*2+2),16)
        const missing=(byte(prior.look,5)&12)===12 && (byte(prior.look,9)&7)===0
        const matches=sub>=0 && sub<=6 && (byte(look,5)&12)===Math.min(sub,3)*4 &&
          (byte(look,9)&7)===Math.max(0,sub-2) && byte(look,18)===((bytes[wingAt+1]>>3)&15)
        const withoutWing=(v:string)=>v.slice(0,36).match(/../g)!.map((h,i)=>parseInt(h,16)&(i===5?243:i===9?248:255)).join(',')
        if(!missing||!matches||withoutWing(prior.look)!==withoutWing(look))
          throw new VipError('本轮已有展示记录，请恢复首次提交的武器、防具及宠物后再试')
        await tx.prepare('UPDATE mu_hero_history SET look=? WHERE seat=? AND owner=? AND hero=? AND receipt=?')
          .bind(look,prior.seat,owner,id,prior.receipt).run()
        return {seat:prior.seat,next:prior.next_name,look,receipt:prior.receipt}
      }
      return {seat:prior.seat,next:prior.next_name,look:prior.look,receipt:prior.receipt}
    }
    if(prior && (prior.next_name!==title || cycle<prior.cycle || (cycle===prior.cycle && turn!==prior.turn+1))) throw new VipError('角色记录不一致，请使用最新存档')
    if(data.getUint32(1468,true)!==0x48554e55)throw new VipError('请重新接取分身挑战')
    // Recheck under the history lock in case another player submitted meanwhile.
    const clearOnly=data.getUint32(1460,true)
    const target=data.getUint32(1456,true)
    const total=(v:DataView)=>[48,52,56,60].reduce((sum,i)=>sum+v.getUint32(i,true),0)
    const points=total(data)
    const candidates=await tx.prepare('SELECT w.seat,w.combat FROM mu_wild_heroes w JOIN mu_hero_history h ON h.seat=w.seat WHERE h.turn=?').bind(turn).all<{seat:number;combat:string}>()
    const matched=candidates.results.some(row=>{
      if(!clearOnly && target!==row.seat+1)return false
      const stats=new DataView(Uint8Array.from(atob(row.combat),c=>c.charCodeAt(0)).buffer)
      return Math.abs(total(stats)-points)*5<=points
    })
    if(clearOnly ? matched||target : !matched)throw new VipError('同转分身匹配已变化，请同步后输入 /reset 更新任务')
    const item=(slot:number)=>{
      const at=88+slot*10
      const index=bytes[at] | ((bytes[at+7]&128)<<1) | ((bytes[at+9]&240)<<5)
      const section=index<512?index>>5:Math.floor((index-512)/480)
      return {index,section,level:(bytes[at+1]>>3)&15}
    }
    const weapons=[item(0),item(1)].filter(v=>v.section<=5&&v.index!==135&&v.index!==143)
    if(!weapons.length||weapons.some(v=>v.level<10))throw new VipError('请装备至少一把 +10 以上武器，双持时两把都须达标')
    if(item(7).index<384||item(7).index>390)throw new VipError('转生必须装备翅膀')
    for(const slot of [0,1,7]){
      const v=item(slot)
      if(v.index!==8191&&parseInt(look.slice(22+slot*2,24+slot*2),16)!==v.level)throw new VipError('请重新读取装备')
    }
    if(prior){
      const prev=await tx.prepare('SELECT series FROM mu_wild_heroes WHERE seat=?').bind(prior.seat).first<{series:number}>()
      if(prev?.series===series)throw new VipError('请更换与上一次转生不同的防具套装')
    }
    const row=await tx.prepare('SELECT COUNT(*) AS total FROM mu_hero_history').first<{total:number}>()
    const seat=Number(row?.total)
    if(seat>=capacity)throw new VipError('分身名额已满，请联系管理员扩建')
    for(const label of prior?[next]:[title,next]){
      const r=await tx.prepare('INSERT INTO mu_hero_names(label,owner,hero) VALUES(?,?,?) ON CONFLICT(label) DO NOTHING').bind(label.toLowerCase(),owner,id).run()
      if(!r.meta.changes&&label===title&&await tx.prepare('SELECT hero FROM mu_hero_names WHERE label=? AND owner=? AND hero=?').bind(label.toLowerCase(),owner,id).first())continue
      if(!r.meta.changes)throw new VipError(label+' 已被使用，请更换名字')
    }
    const receipt=crypto.randomUUID()
    await tx.prepare('INSERT INTO mu_hero_history(seat,owner,hero,cycle,turn,title,next_name,look,receipt) VALUES(?,?,?,?,?,?,?,?,?)').bind(seat,owner,id,cycle,turn,title,next,look,receipt).run()
    await tx.prepare('INSERT INTO mu_wild_heroes(seat,series,combat) VALUES(?,?,?)').bind(seat,series,combatData(bytes)).run()
    return {seat,next,look,receipt}
  })
}
