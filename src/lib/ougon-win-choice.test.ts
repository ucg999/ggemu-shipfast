import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
const source=readFileSync(new URL('../../public/arcade-ougonhai/win-choice.js',import.meta.url),'utf8')
function setup(){
 const ram=new Uint8Array(8193),buttons:any={win:{},pass:{},title:{}},pulses:string[]=[];
 const dialog:any={open:false,setAttribute(){},querySelector:(s:string)=>s==='h2'?buttons.title:s.includes('"win"')?buttons.win:buttons.pass,addEventListener(){},showModal(){this.open=true},close(){this.open=false}};
 const game={loaded:true,paused:false};const member={canPlay:()=>true};
 const window={__arcadeGame:game,Module:{ramPtr:1,ramLength:8192},ougonWallet:member,addEventListener(){},checkOugonWinChoice:()=>{}};
 const document={hidden:false,createElement:()=>dialog,body:{append(){}},querySelector:()=>dialog.open?dialog:null};
 runInNewContext(source,{document,window,Module:{ramPtr:1,ramLength:8192},HEAPU8:ram,setTimeout,pulseKey:(code:string)=>pulses.push(code)});
 const r=ram.subarray(1);r[0x1a1]=0x10;r[0x8d1]=2;r[0x440]=0x35;r[0x1e0]=0x35;r[0x550]=100;r[0x7a6]=100;r[0x123]=2;r[0x94c]=1;
 return {r,buttons,pulses,dialog,tick:()=>window.checkOugonWinChoice(),document,game,member};
}
test('legal ron waits indefinitely for the player; it never sends an automatic win',()=>{
 const t=setup();t.tick();assert.equal(t.dialog.open,true);assert.match(t.buttons.title.textContent,/对方/);
 for(let i=0;i<1000;i++)t.tick();assert.deepEqual(t.pulses,[]);assert.equal(t.dialog.open,true);
})
test('player chooses win or pass and the same opportunity is not offered twice',async()=>{
 for(const [choice,code] of [['win','KeyZ'],['pass','KeyN']]){
  const t=setup();t.tick();t.buttons[choice].onclick();await Promise.resolve();assert.deepEqual(t.pulses,[code]);
  t.tick();assert.equal(t.dialog.open,false);t.r[0x123]++;t.tick();assert.equal(t.dialog.open,false);
  t.r[0x8d1]=0;t.tick();t.r[0x8d1]=2;t.tick();assert.equal(t.dialog.open,true);
 }
})
test('tsumo requires the actual drawn tile; nonwinning, guest and background states do not prompt',()=>{
 const t=setup();t.r[0x8d1]=1;t.r[0x1cd]=0xff;t.tick();assert.equal(t.dialog.open,false);
 t.r[0x1cd]=0x35;t.tick();assert.equal(t.dialog.open,true);assert.match(t.buttons.title.textContent,/自摸/);
 for(const change of [(x:any)=>x.r[0x8d1]=0,(x:any)=>x.r[0x1a1]=0,(x:any)=>{x.r[0x8d1]=1;x.r[0x440]=0x36},(x:any)=>x.document.hidden=true,(x:any)=>x.game.paused=true,(x:any)=>x.member.canPlay=()=>false]){
  const x=setup();change(x);x.tick();assert.equal(x.dialog.open,false);
 }
})

test('stale native win flags after the decision window never prompt',()=>{
 for(const offset of [0x550,0x7a6]){const t=setup();t.r[offset]=0;t.tick();assert.equal(t.dialog.open,false);assert.deepEqual(t.pulses,[]);}
})

test('a temporary wallet lock does not discard the paused win choice',async()=>{
 const t=setup();t.tick();t.member.canPlay=()=>false;t.buttons.win.onclick();await Promise.resolve();
 assert.equal(t.dialog.open,true);assert.deepEqual(t.pulses,[]);
 t.member.canPlay=()=>true;t.buttons.win.onclick();await Promise.resolve();
 assert.deepEqual(t.pulses,['KeyZ']);assert.equal(t.dialog.open,false);
})

test('ron uses the native result after its tile scratch byte has been restored',()=>{
 const t=setup();t.r[0x440]=0x34;t.tick();assert.equal(t.dialog.open,true);
 for(const offset of [0x871,0x1a9]){const x=setup();x.r[offset]=offset===0x871?1:0x50;x.tick();assert.equal(x.dialog.open,false);}
})
