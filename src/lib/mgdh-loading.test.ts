import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {gzipSync} from 'node:zlib';
import {setImmediate} from 'node:timers/promises';

const player=fs.readFileSync(new URL('../../public/arcade-mgdh/player.js',import.meta.url),'utf8');
const bootstrap=player.slice(player.indexOf('(()=>{\n const started='),player.indexOf('\n(()=>{const main='));
function deferred(){let resolve:any;const promise=new Promise<any>(yes=>resolve=yes);return {promise,resolve};}
function setup(streaming=true){
 const core=deferred(),rom=deferred(),calls:string[]=[],scripts:any[]=[],writes:any[]=[],main:any[]=[],status={textContent:''};
 const context:any={canvas:{},status,performance,Response,DecompressionStream,Uint8Array,console:{log(){},error(){},info(){}},fetch:url=>{calls.push(url);return url.includes('core.bin')?core.promise:rom.promise;},WebAssembly:streaming?WebAssembly:{instantiate:WebAssembly.instantiate},document:{createElement:()=>({}),head:{append:script=>scripts.push(script)}},__arcadeGame:{loaded:false},ArcadePower:{renderSize:null,resolution:'512x384',arguments:()=>['-nothrottle'],start(){}},FS:{writeFile:(...args)=>writes.push(args)},callMain:args=>main.push(args)};
 context.window=context;vm.runInNewContext(bootstrap,context);
 return {core,rom,calls,scripts,writes,main,status,context};
}
for(const streaming of [true,false])test('MGDH starts resources together and waits for ROM before launching ('+(streaming?'streaming':'fallback')+')',{timeout:5000},async()=>{
 const s=setup(streaming);assert.equal(s.calls.length,2);assert.match(s.scripts[0].src,/core\.js\?v=/);
 const initialized=deferred();s.context.Module.instantiateWasm({},(instance,module)=>initialized.resolve({instance,module}));
 s.core.resolve(new Response(gzipSync(Buffer.from([0,97,115,109,1,0,0,0]))));
 const result=await initialized.promise;assert(result.module instanceof WebAssembly.Module);
 const ready=s.context.Module.onRuntimeInitialized();await setImmediate();assert.equal(s.writes.length,0);assert.equal(s.context.__arcadeGame.loaded,false);
 s.rom.resolve(new Response(Uint8Array.from([1,2,3])));await ready;
 assert.equal(s.writes[0][0],'/mgdh.zip');assert.deepEqual(Array.from(s.writes[0][1]),[1,2,3]);assert.equal(s.context.__arcadeGame.loaded,true);assert(s.main[0].includes('-throttle'));
});
test('MGDH resource failures show retry message without marking game loaded',async()=>{
 const s=setup();s.core.resolve(new Response('',{status:503}));await setImmediate();assert.match(s.status.textContent,/503/);assert.equal(s.context.__arcadeGame.loaded,false);
});
