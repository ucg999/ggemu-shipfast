import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../../public/arcade-tarzanc/session.js',import.meta.url),'utf8')
function setup(memberId:string|null=null){
 let tick:()=>Promise<void>,now=0,refunds=0,fail=false;const exits:string[]=[],button:any={},status={textContent:''};
 const game={booted:true,bet:0,paused:false},state={busy:false,browserRound:true,memberId,guest:!memberId,invested:100};
 const window:any={tarzanGame:game,tarzanWallet:{state:()=>state,settle:async()=>{refunds++;if(fail)throw Error('offline');state.browserRound=false;state.invested=0}},addEventListener(){}};
 runInNewContext(source,{window,document:{hidden:false,createElement:()=>button,querySelector:(s:string)=>s==='header'?{append(){}}:status},location:{href:'http://localhost/game',replace:(url:string)=>exits.push(url)},history:{pushState(){}},Date:{now:()=>now},setInterval:(fn:()=>Promise<void>)=>tick=fn,setTimeout});
 return{window,game,state,button,status,exits,refunds:()=>refunds,fail:(v:boolean)=>fail=v,tick:async()=>{now+=1500;await tick!();await Promise.resolve()}};
}
test('exit waits for current bet, refunds once, and leaves only on success',async()=>{
 const t=setup('member');t.game.bet=5;t.button.onclick();await t.tick();assert.equal(t.refunds(),0);
 t.game.bet=0;await t.tick();await t.tick();assert.equal(t.refunds(),1);assert.deepEqual(t.exits,['/zh-CN/mahjong']);
});
test('guest only settles at five rounds',async()=>{
 const t=setup();let left=4;t.window.UcgCoinTrial={remaining:()=>left};
 t.game.bet=5;await t.tick();t.game.bet=0;await t.tick();await t.tick();assert.equal(t.refunds(),0);
 left=0;t.game.bet=5;await t.tick();t.game.bet=0;await t.tick();await t.tick();
 assert.equal(t.refunds(),1);assert.equal(t.window.tarzanSessionClosing,false);assert.match(t.status.textContent,/5局游客/);assert.deepEqual(t.exits,[]);
});
test('login during a round keeps browser funds across rounds',async()=>{
 const t=setup();t.game.bet=5;await t.tick();t.state.memberId='member';t.state.guest=false;await t.tick();assert.equal(t.refunds(),0);
 t.game.bet=0;await t.tick();await t.tick();assert.equal(t.refunds(),0);assert.equal(t.state.browserRound,true);
});
test('failed refund keeps game and does not navigate',async()=>{
 const t=setup('member');t.fail(true);t.button.onclick();await t.tick();await t.tick();assert.deepEqual(t.exits,[]);assert.match(t.status.textContent,/offline/);
});
