const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),ts=require('typescript'),{DatabaseSync}=require('node:sqlite')
test('support persists by authenticated owner, rejects another ID and updates repeated entries',async()=>{
 const sql=new DatabaseSync(':memory:')
 sql.exec("CREATE TABLE members(id TEXT PRIMARY KEY,player_number INTEGER);INSERT INTO members VALUES('account',123)")
 const db={prepare(q){let args=[];const st=sql.prepare(q);return{bind(...v){args=v;return this},async run(){return {meta:{changes:st.run(...args).changes}}},async first(){return st.get(...args)}}}}
 const box={exports:{},require:()=>({}),Date}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/mu-vip.server.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,box)
 const action=box.exports.muAction,user={scope:'private-scope',id:'account'}
 await assert.rejects(action(db,db,user,{action:'support',id:'999',name:'测试'}),/当前登录/)
 await action(db,db,user,{action:'support',id:'123',name:'测试作者支持'})
 assert.equal(sql.prepare('SELECT player_id FROM mu_support').get().player_id,'123')
 await action(db,db,user,{action:'support',id:'123',name:'更新名称'})
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM mu_support').get().n,1)
 assert.equal(sql.prepare('SELECT player_name FROM mu_support').get().player_name,'更新名称')
 sql.close()
})
