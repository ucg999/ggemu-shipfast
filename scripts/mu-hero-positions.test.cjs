const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{DatabaseSync}=require('node:sqlite');
const positions=JSON.parse(fs.readFileSync('src/lib/mu-hero-positions.json','utf8'));
test('shared hero positions are unique, bounded and distributed across the three towns',()=>{assert.equal(positions.length,1314);assert.equal(new Set(positions.map(p=>p.join(','))).size,1314);for(const map of [0,2,3])assert.equal(positions.filter(p=>p[0]===map).length,438);for(const [map,x,y] of positions){assert.ok([0,2,3].includes(map));assert.ok(Number.isInteger(x)&&x>0&&x<255&&Number.isInteger(y)&&y>0&&y<255)}});
test('existing shared heroes keep identity and receive identical positions on repeated reads',async()=>{const sql=new DatabaseSync(':memory:');const db={prepare(query){let args=[];const st=sql.prepare(query);return {bind(...a){args=a;return this},async run(){return {meta:{changes:st.run(...args).changes}}},async all(){return {results:st.all(...args)}}}}};let source=fs.readFileSync('src/lib/mu-heroes.server.ts','utf8').replace("import { VipError } from './mu-vip.server'",'class VipError extends Error {}').replace("import heroPositions from './mu-hero-positions.json'",'const heroPositions='+JSON.stringify(positions));source=require('node:module').stripTypeScriptTypes(source);const api=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));try{await api.heroBoard(db);const look='300e0e11111f1fffff03000b0b0b0b0b0b0b00';for(let seat=0;seat<3;seat++)sql.prepare('INSERT INTO mu_hero_history VALUES(?,?,?,?,?,?,?,?,?)').run(seat,'private-account','Hero'+seat,0,1,'旧名字'+seat,'新名字'+seat,look,'receipt'+seat);const a=await api.heroBoard(db),b=await api.heroBoard(db);assert.deepEqual(a,b);for(const row of a){assert.deepEqual([row.map,row.x,row.y],positions[row.seat]);assert.equal(row.title,'旧名字'+row.seat);assert.equal(row.look,look);assert.ok(!('owner' in row));assert.ok(!('next_name' in row))}
for(const map of [0,2,3]){
 const rows=await api.heroBoard(db,map);
 assert.deepEqual(rows,a.filter(r=>r.map===map));
 if(rows.length)assert.deepEqual(await api.heroBoard(db,map,rows.at(-1).seat),[]);
}
assert.deepEqual(await api.heroBoard(db,99),[]);
}finally{sql.close()}});


test('first 25 displays occupy the Lorencia central square before other maps',()=>{for(const p of positions.slice(0,25)){assert.equal(p[0],0);assert.ok((p[1]-144)**2+(p[2]-127)**2<=144)}for(let i=0;i<25;i++)for(let j=0;j<i;j++)assert.ok((positions[i][1]-positions[j][1])**2+(positions[i][2]-positions[j][2])**2>=9)});
