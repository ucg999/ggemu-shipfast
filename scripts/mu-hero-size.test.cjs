const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync('src/lib/mu-game.server.ts','utf8');
const start=source.indexOf('      const user = await account(request, true)',source.indexOf("path === 'heroes'"));
const branch=source.slice(start,source.indexOf('    } catch (e)',start));
const serve=new Function('account','recordHero','leaderboardDb',`return async request=>{const headers=new Headers();const fail=status=>new Response(null,{status});${branch}}`)(
 async()=>({scope:'test-account'}),async(_,owner,body)=>({owner,saveLength:body.save.length}),()=>({}));
function request(body,size=Buffer.byteLength(body),scope='test-account'){
 return new Request('https://example.test/api/mu/heroes',{method:'POST',headers:{'content-type':'application/json','content-length':String(size),'x-mu-account':scope},body});
}
test('hero route accepts a modern 4860-byte save envelope',async()=>{
 const body=JSON.stringify({id:'Knight',title:'旧人物',next:'新人物',look:'00'.repeat(19),save:Buffer.alloc(4860).toString('base64')});
 assert(Buffer.byteLength(body)>4096);
 const response=await serve(request(body));assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{owner:'test-account',saveLength:6480});
});
test('hero route bounds declared and actual bytes without bypassing account checks',async()=>{
 assert.equal((await serve(request('{}',8193))).status,413);
 const tooLarge=await serve(request(JSON.stringify({save:'a'.repeat(8192)}),100));
 assert.equal(tooLarge.status,413);assert.match((await tooLarge.json()).error,/存档过大/);
 assert.equal((await serve(request('{}',2,'different-account'))).status,403);
});
