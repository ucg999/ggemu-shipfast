import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../../public/arcade-mjelct3b/session.js',import.meta.url),'utf8')
function setup(){
 let failures=0,active=0,boundaries=0;const failure={open:false};
 const window:any={mjelctWallet:{state:()=>({invested:10})},MahjongChallenge:{active(){active++},boundary(){boundaries++},fail(){failures++;failure.open=true}}}
 vm.runInNewContext(source,{window,document:{getElementById:(id:string)=>id==='challenge-failure'?failure:{}},location:{assign(){}}})
 return{session:window.mjelctRoundExit,window,failures:()=>failures,active:()=>active,boundaries:()=>boundaries}
}
test('native mjelct3b loss trace detects one failed round even though the raw bet remains one',()=>{
 const t=setup(),trace=JSON.parse(fs.readFileSync(new URL('../../tmp/mjelct3b-work/round-trace.json',import.meta.url),'utf8'))
 for(const r of trace){const phase=r.state[8];t.session.sample({phase,credit:r.score.slice(0,4).reduce((s:number,d:number)=>s*10+d,0),bet:phase===2?r.score[4]:0,starts:r.flag[12],inserted:r.flag[0],paidOut:0})}
 assert.equal(t.active(),1);assert.equal(t.failures(),1)
})
test('bet preparation is not an extra hand; a winning round survives payout before the next boundary',()=>{
 const t=setup(),sample=(phase:number,credit:number,starts:number)=>t.session.sample({phase,credit,starts,bet:phase===2?1:0,inserted:1})
 sample(1,10,0);sample(2,9,0);assert.equal(t.active(),0)
 sample(2,9,1);assert.equal(t.active(),1);sample(2,509,1)
 for(let i=0;i<14;i++)sample(1,509,1)
 assert.equal(t.failures(),0);assert.ok(t.boundaries()>1)
})
test('restored pending hand retains start-count baseline and cannot create a second start or false loss',()=>{
 const first=setup(),second=setup();first.session.sample({phase:1,credit:1,bet:0,starts:0,inserted:1});first.session.sample({phase:2,credit:0,bet:1,starts:1,inserted:1})
 second.session.restore(first.session.snapshot());second.window.MahjongSave={restoring:true}
 for(let i=0;i<20;i++)second.session.sample({phase:0,credit:0,bet:0,starts:0,inserted:0})
 assert.equal(second.failures(),0);second.window.MahjongSave.restoring=false
 second.session.sample({phase:2,credit:5,bet:1,starts:1,inserted:1})
 for(let i=0;i<14;i++)second.session.sample({phase:1,credit:5,bet:0,starts:1,inserted:1})
 assert.equal(second.failures(),0);assert.equal(second.active(),0)
})
