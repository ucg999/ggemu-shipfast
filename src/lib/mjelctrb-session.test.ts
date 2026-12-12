import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../../public/arcade-mjelctrb/session.js',import.meta.url),'utf8')
function setup(){let failures=0,active=0;const failure={open:false};const window:any={mjelctWallet:{state:()=>({invested:10})},MahjongChallenge:{active(){active++},boundary(){},fail(){failures++;failure.open=true}}};vm.runInNewContext(source,{window,document:{getElementById:(id:string)=>id==='challenge-failure'?failure:{}},location:{assign(){}}});return{session:window.mjelctRoundExit,window,failures:()=>failures,active:()=>active}}
const hand={phase:1,mode:8,credit:2,bet:1,starts:1,inserted:3,roundEnded:false}

test('refund card accepts retained last-hand bet but rejects new bets and active modes',()=>{
 const t=setup(),end={...hand,mode:2,credit:120}
 t.session.sample(hand);t.session.sample({...end,mode:16});t.session.sample(end)
 assert.equal(t.session.canRefund(end),true)
 for(const value of [{...end,mode:8},{...end,mode:16},{...end,bet:2,credit:119},{...end,starts:2},{...end,inserted:4},{...end,credit:0}])assert.equal(t.session.canRefund(value),false)
 const restored=setup();restored.session.restore(t.session.snapshot());assert.equal(restored.session.canRefund(end),true)
 t.session.sample({...end,mode:8,starts:2});assert.equal(t.session.canRefund(end),false)
})
test('93 sea-bottom preparation signal cannot end the hand before last chance',()=>{const t=setup();t.session.sample({...hand,mode:2});t.session.sample(hand);assert.equal(t.active(),1);t.session.sample({...hand,roundEnded:true});for(let i=0;i<120;i++)t.session.sample({...hand,roundEnded:true});assert.equal(t.failures(),0);assert.equal(t.session.canClear(),false);t.session.sample({...hand,mode:2});assert.equal(t.failures(),1);assert.equal(t.session.canClear(),true)})
test('93 non-winning hand also fails at next preparation boundary',()=>{const t=setup();t.session.sample(hand);t.session.sample({...hand,mode:2});assert.equal(t.failures(),1)})
test('93 payout survives boundary and newly inserted credits do not count as a win',()=>{const win=setup();win.session.sample(hand);win.session.sample({...hand,credit:8});win.session.sample({...hand,mode:2,credit:8});assert.equal(win.failures(),0);const loss=setup();loss.session.sample(hand);loss.session.sample({...hand,credit:3,inserted:4});loss.session.sample({...hand,mode:2,credit:3,inserted:4});assert.equal(loss.failures(),1)})
test('93 saved active hand retains failure detection after restore',()=>{const a=setup(),b=setup();a.session.sample(hand);b.session.restore(a.session.snapshot());b.window.MahjongSave={restoring:true};b.session.sample({...hand,mode:0,phase:0});assert.equal(b.failures(),0);b.window.MahjongSave.restoring=false;b.session.sample({...hand,roundEnded:true});assert.equal(b.failures(),0);b.session.sample({...hand,mode:2});assert.equal(b.failures(),1)})

test('zero credit during sea-bottom still preserves the last-chance sequence',()=>{const t=setup();t.session.sample({...hand,phase:2,credit:0});for(let i=0;i<120;i++)t.session.sample({...hand,phase:0,credit:0,roundEnded:true});assert.equal(t.failures(),0);t.session.sample({...hand,phase:0,mode:1,credit:0});assert.equal(t.failures(),1)})

test('recorded native hand passes the early signal and only fails at actual next-hand preparation',()=>{const t=setup(),trace=JSON.parse(fs.readFileSync(new URL('./fixtures/mjelctrb-hand-boundary.json',import.meta.url),'utf8'));let early=false,terminal=false;for(const r of trace){t.session.sample(r);if(r.mode===8&&r.roundEnded&&!terminal){early=true;assert.equal(t.failures(),0)}if(early&&r.mode===2){terminal=true;assert.equal(t.failures(),1);break}}assert.equal(early,true);assert.equal(terminal,true)})
