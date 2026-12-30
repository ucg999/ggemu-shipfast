const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{DatabaseSync}=require('node:sqlite');
const positions=JSON.parse(fs.readFileSync('src/lib/mu-hero-positions.json','utf8'));
test('shared hero positions are unique, bounded and distributed across the three towns',()=>{assert.equal(positions.length,1314);assert.equal(new Set(positions.map(p=>p.join(','))).size,1314);for(const map of [0,2,3])assert.equal(positions.filter(p=>p[0]===map).length,438);for(const [map,x,y] of positions){assert.ok([0,2,3].includes(map));assert.ok(Number.isInteger(x)&&x>0&&x<255&&Number.isInteger(y)&&y>0&&y<255)}});
test('existing shared heroes keep identity and receive identical positions on repeated reads',async()=>{const sql=new DatabaseSync(':memory:');const db={dialect:"sqlite",transaction:fn=>fn(db),prepare(query){let args=[];const st=sql.prepare(query);return {bind(...a){args=a;return this},async run(){return {meta:{changes:st.run(...args).changes}}},async first(){return st.get(...args)},async all(){return {results:st.all(...args)}}}}};let source=fs.readFileSync('src/lib/mu-heroes.server.ts','utf8').replace("import { VipError } from './mu-vip.server'",'class VipError extends Error {}').replace("import heroPositions from './mu-hero-positions.json'",'const heroPositions='+JSON.stringify(positions));source=require('node:module').stripTypeScriptTypes(source);const api=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));try{await api.heroBoard(db);const look='300e0e11111f1fffff03000b0b0b0b0b0b0b00';for(let seat=0;seat<3;seat++)sql.prepare('INSERT INTO mu_hero_history VALUES(?,?,?,?,?,?,?,?,?)').run(seat,'private-account','Hero'+seat,0,1,'旧名字'+seat,'新名字'+seat,look,'receipt'+seat);const a=await api.heroBoard(db),b=await api.heroBoard(db);assert.deepEqual(a,b);for(const row of a){assert.deepEqual([row.map,row.x,row.y],positions[row.seat]);assert.equal(row.title,'旧名字'+row.seat);assert.equal(row.look,look);assert.ok(!('owner' in row));assert.ok(!('next_name' in row))}
for(const map of [0,2,3]){
 const rows=await api.heroBoard(db,map);
 assert.deepEqual(rows,a.filter(r=>r.map===map));
 if(rows.length)assert.deepEqual(await api.heroBoard(db,map,rows.at(-1).seat),[]);
}
assert.deepEqual(await api.heroBoard(db,99),[]);

const old='6005cdf1111d1b6c3680000a0a000a0a0a0a00'
const fresh=old.slice(0,10)+'15'+old.slice(12)
const receipt='0'.repeat(36)
sql.prepare('INSERT INTO mu_hero_history VALUES(?,?,?,?,?,?,?,?,?)').run(3,'test','Tester',0,1,'旧英雄','新英雄',old,receipt)
const save=Buffer.alloc(1472)
save.write('Tester',19);save.writeUInt16LE(400,30);save[32]=48
save.writeUInt32LE(1,1336);save.writeUInt32LE(9,1340)
for(let i=3;i<=7;i++){
 const at=88+10*i
 save[at]=((i+5)*32+1)&255
 save[at+7]=128;save[at+1]=i===7?0:80
}
const req={id:'Tester',title:'旧英雄',next:'新英雄',turn:1,look:fresh,save:save.toString('base64'),livePreview:true}
await assert.rejects(api.recordHero(db,'test',{...req,next:'别名'}))
await assert.rejects(api.recordHero(db,'test',{...req,look:fresh.replace('6005','6006')}))
const repair=await api.recordHero(db,'test',req)
assert.equal(repair.seat,3);assert.equal(repair.look,fresh)
assert.deepEqual(await api.recordHero(db,'test',req),repair)
assert.equal((await api.heroBoard(db)).length,4)
assert.deepEqual(await api.wildHeroes(db,-1),[])
const hero=Buffer.alloc(1472)
hero.write('Knight',19);hero.writeUInt16LE(400,30);hero.writeUInt32LE(9,1340)
hero.writeUInt32LE(0x48554e55,1468);hero.fill(255,88,848)
hero.write('hidden-wallet',320);hero.writeUInt32LE(800,48);hero[848]=17
const gear=(slot,idx,level)=>{const at=88+slot*10;hero.fill(0,at,at+10);hero[at]=idx&255;hero[at+7]=(idx&256)>>1;hero[at+1]=level*8}
function suit(sub){for(let i=2;i<=6;i++)gear(i,(i+5)*32+sub,10)}
suit(1)
const submit=(turn)=>{hero.writeUInt32LE(turn-1,1308);hero.writeUInt32LE(turn,1336)
 return api.recordHero(db,'account',{id:'Knight',turn,title:'hero'+turn,next:'hero'+(turn+1),livePreview:true,look:'00'.repeat(11)+(turn===5?'0000000105030900':turn>=3?'0000'+'0a'.repeat(5)+'00':'00'.repeat(8)),save:hero.toString('base64')})}
hero.writeUInt32LE(1,1460);hero.fill(255,88,208)
await submit(1)
hero.writeUInt32LE(0,1460)
await assert.rejects(submit(2),/同转分身/)
hero.writeUInt32LE(1,1460)

const rival=Buffer.alloc(1308)
const addRival=n=>{
 rival.writeUInt32LE(n,48)
 sql.prepare('INSERT OR REPLACE INTO mu_wild_heroes VALUES(?,?,?)').run(1,1,rival.toString('base64'))
}
sql.prepare('UPDATE mu_hero_history SET turn=2 WHERE seat=1').run()
for(const n of [640,800,960]){
 addRival(n)
 await assert.rejects(submit(2),/同转分身/)
}
addRival(961)
await submit(2)
sql.prepare('DELETE FROM mu_wild_heroes WHERE seat=1').run()
const fights=await api.wildHeroes(db,-1)
assert.equal(fights.length,2)
const snapshot=Buffer.from(fights[0].combat,'base64')
assert.equal(snapshot.readUInt32LE(48),800);assert.equal(snapshot[848],17)
assert.ok(!snapshot.includes('hidden-wallet')&&!snapshot.includes('Knight'))
assert.equal((await api.wildHeroes(db,fights[0].seat)).length,1)
suit(1)
await submit(3)
await submit(4)
assert.deepEqual((await api.wildHeroes(db,fights[1].seat)).map(row=>row.series),[1,1])
// Mixed armour series, below +10, no weapon or wings.
for(const [i,level] of [0,1,5,3,9].entries())gear(i+2,(i+7)*32+i+1,level)
await submit(5)
const mixed=Buffer.from((await api.wildHeroes(db,-1)).at(-1).combat,'base64')
assert.deepEqual(mixed.subarray(108,158),hero.subarray(108,158))
const seat=(await api.wildHeroes(db,-1)).at(-1).seat

for(let revision=0;revision<=5;revision++){
 const kill={seat,revision,receipt:crypto.randomUUID()}
 const race=await Promise.allSettled([api.defeatWild(db,kill),api.defeatWild(db,{...kill,receipt:crypto.randomUUID()})])
 assert.deepEqual(race.map(x=>x.status),['fulfilled','rejected'])
 const result=race[0].value
 assert.deepEqual(await api.defeatWild(db,kill),result)
 await assert.rejects(api.defeatWild(db,{...kill,receipt:crypto.randomUUID()}))
 const row=(await api.wildHeroes(db,seat-1))[0]
 assert.equal(row.revision,revision+1)
 assert.equal(row.deaths,revision+1)
 assert.equal(row.retired,0)
 assert.equal(row.revive,0)
 assert(result.slot>=2&&result.slot<=6)
 assert.deepEqual(Buffer.from(row.combat,'base64'),mixed)
}
const victory={seat,revision:6,receipt:crypto.randomUUID()}
assert.equal((await api.wildHeroes(db,seat-1))[0].kills,0)
await Promise.all([api.wildVictory(db,victory),api.wildVictory(db,victory)])
await api.wildVictory(db,{...victory,receipt:crypto.randomUUID()})
for(const bad of [{revision:5},{seat:1500},{receipt:'bad'}])await assert.rejects(api.wildVictory(db,{...victory,receipt:crypto.randomUUID(),...bad}))
const score=(await api.wildHeroes(db,seat-1))[0]
assert.deepEqual([score.kills,score.deaths,score.revision],[2,6,6])
assert.equal((await api.wildVersion(db)).kills,2)
assert.equal((await api.wildVersion(db)).changes,6)
const empty=await api.defeatWild(db,{seat:fights[0].seat,revision:0,receipt:crypto.randomUUID()})
assert.deepEqual(empty,{slot:-1,retired:0,revive:0})
assert.equal((await api.wildHeroes(db,-1))[0].deaths,1)
assert.deepEqual(await api.recordHero(db,'test',{...req,mode:'verify',...repair}),{verified:true})
// Modern saves include the shared bags and permanent golden summon unlock mask.
for(const length of [1652,4856,4860]){
 const expanded=Buffer.alloc(length);save.copy(expanded);
 const retry={...req,save:expanded.toString('base64')};
 assert.deepEqual(await api.recordHero(db,'test',retry),repair);
 const id='Bag'+length;expanded.fill(0,19,30);expanded.write(id,19);
 expanded.fill(255,88,208);expanded.writeUInt32LE(length-1,1308);expanded.writeUInt32LE(length,1336);
 expanded.writeUInt32LE(1,1460);expanded.writeUInt32LE(0x48554e55,1468);
 const submit={id,title:id,next:'New'+length,look:'60'+'00'.repeat(18),livePreview:true,save:expanded.toString('base64')};
 const record=await api.recordHero(db,'bag-test',submit);
 assert.deepEqual(await api.recordHero(db,'bag-test',submit),record);
 assert.equal((await api.heroBoard(db)).filter(h=>h.title===id).length,1);
}
await assert.rejects(api.recordHero(db,'test',{...req,save:Buffer.alloc(4861).toString('base64')}),/数据不完整/);
}finally{sql.close()}});


test('first 25 displays occupy the Lorencia central square before other maps',()=>{for(const p of positions.slice(0,25)){assert.equal(p[0],0);assert.ok((p[1]-144)**2+(p[2]-127)**2<=144)}for(let i=0;i<25;i++)for(let j=0;j<i;j++)assert.ok((positions[i][1]-positions[j][1])**2+(positions[i][2]-positions[j][2])**2>=9)});
