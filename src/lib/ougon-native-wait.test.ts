import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../../public/arcade-ougonhai/native-wallet.js',import.meta.url),'utf8')
function setup(mode:string){
 let now=0,ticks=0;const document={hidden:mode==='hidden'},window:any={createArcadeWins:()=>({sample(){}}),__arcadeGame:{paused:mode==='paused'}};
 runInNewContext(source,{window,document,performance:{now:()=>now},setTimeout:(fn:Function,ms:number)=>queueMicrotask(()=>{now+=ms;ticks++;document.hidden=mode==='hidden'&&ticks<100;window.__arcadeGame.paused=mode==='paused'&&ticks<100;fn()})});
 return{wait:window.ougonNative.wait,ticks:()=>ticks};
}
test('background and modal pause do not consume native initialization timeout',async()=>{
 for(const mode of ['hidden','paused']){const t=setup(mode);await t.wait(()=>t.ticks()>=110,1000);assert.equal(t.ticks(),110)}
});
test('a genuinely unresponsive running core still times out',async()=>{
 const t=setup('active');await assert.rejects(t.wait(()=>false,1000),/游戏尚未确认/);assert.equal(t.ticks(),25);
});

test('restoring an old round enables Auto Reach without altering cards or balances',async()=>{
 const ram=new Uint8Array(8193);ram.fill(7);ram[1+0x812]=0x81;ram[1+0x822]=0;
 const before=ram.slice();const window:any={createArcadeWins:()=>({sample(){}})};let loaded=false;
 const Module={ramPtr:1,ramLength:8192,FS:{mkdirTree(){},writeFile(){}}};
 runInNewContext(source,{window,Module,HEAPU8:ram,JSMAME:{load(){loaded=true}},setTimeout:(fn:Function)=>queueMicrotask(()=>fn())});
 await window.ougonNative.restore(new Uint8Array());assert.equal(loaded,true);
 assert.equal(ram[1+0x812],0x91);assert.equal(ram[1+0x822],0x10);
 before[1+0x812]=0x91;before[1+0x822]=0x10;assert.deepEqual(ram,before);
});
