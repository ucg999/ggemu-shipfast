const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),{DatabaseSync}=require('node:sqlite'),{webcrypto}=require('node:crypto');
test('MU cloud saves isolate realms while preserving old scope and account checks',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE mu_imports(owner TEXT,until_ms INTEGER)');
 const db={prepare(q){const st=sql.prepare(q);let args=[];return{bind(...v){args=v;return this},async run(){return {meta:{changes:st.run(...args).changes}}},async first(){return st.get(...args)}}}};
 const box={exports:{},require:(name)=>name==='./mu-presence'?require('../src/lib/mu-presence.ts'):({leaderboardDb:()=>db}),Request,Response,Headers,URL,TextDecoder,Uint8Array,crypto:webcrypto,atob,Date};
 const source=fs.readFileSync('src/lib/mu-game.server.ts','utf8').replaceAll('import.meta.env.DEV','false')+'\nexport {cloudSave};';
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,box);
 const bytes=new Uint8Array(1000),checksum=Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex');
 const payload=tag=>JSON.stringify({magic:'MUSAV1',version:1,encrypted:true,algorithm:'AES-GCM-256',iv:Buffer.alloc(12).toString('base64'),payload:Buffer.from(bytes).toString('base64'),checksum,tag});
 async function call(realm,method='GET',data,owner='owner'){
 const request=new Request('https://ucg999.com/api/mu/save'+realm,{method,headers:{'x-mu-account':owner,'content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});return box.exports.cloudSave(request,'owner',new Headers());}
 assert.equal((await call('', 'POST',{payload:payload('classic'),revision:0})).status,200);
 assert.equal((await call('?realm=pocket','POST',{payload:payload('slow'),revision:0})).status,200);
 assert.equal(JSON.parse((await (await call('')).json()).payload).tag,'classic');
 assert.equal(JSON.parse((await (await call('?realm=pocket')).json()).payload).tag,'slow');
 assert.equal((await call('?realm=pocket','POST',{payload:payload('next'),revision:1})).status,200);
 assert.equal((await (await call('')).json()).revision,1);
 assert.equal((await call('?realm=pocket','POST',{payload:payload('stale'),revision:1})).status,409);
 assert.equal((await call('?realm=pocket','GET',undefined,'other')).status,403);
 assert.deepEqual(sql.prepare('SELECT account_scope FROM member_mu_saves ORDER BY account_scope').all().map(x=>x.account_scope),['owner','owner:pocket']);sql.close();
});
