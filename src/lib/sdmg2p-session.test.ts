import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../../public/arcade-sdmg2p/session.js',import.meta.url),'utf8')
function setup(memberId:string|null=null){
 let tick:()=>Promise<void>,now=0,refunds=0,fail=false;const exits:string[]=[],button:any={},status={textContent:''};
 const game={loaded:true,stage:5,inserted:1,bet:0,credit:5,paused:false},state={browserCoins:0,ready:true,busy:false,browserRound:true,memberId,guest:!memberId,invested:100};
 const window:any={__arcadeGame:game,sdmg2pNative:{read:()=>game,resumeBoundary:()=>{game.paused=false}},sdmg2pWallet:{state:()=>state,settle:async()=>{refunds++;if(fail)throw Error('offline');state.browserRound=false;state.invested=0}},addEventListener(){}};
 runInNewContext(source,{window,document:{hidden:false,getElementById:(s:string)=>s==='exit-game'?button:status,querySelector:()=>null},location:{href:'http://localhost/game',replace:(url:string)=>exits.push(url)},history:{pushState(){}},Date:{now:()=>now},setInterval:(fn:()=>Promise<void>)=>tick=fn,setTimeout});
 return{window,game,state,button,status,exits,refunds:()=>refunds,fail:(v:boolean)=>fail=v,tick:async()=>{now+=1500;await tick!();await Promise.resolve()}};
}
test('exit waits for current bet, refunds once, and leaves only on success',async()=>{
 const t=setup('member');t.game.bet=5;t.button.onclick();await t.tick();assert.equal(t.refunds(),0);
 t.game.bet=0;await t.tick();await t.tick();assert.equal(t.refunds(),1);assert.deepEqual(t.exits,['/zh-CN/mahjong']);
});
test('guest completes round, gets refund and exit prompt without another wager',async()=>{
 const t=setup();t.game.bet=5;await t.tick();t.game.bet=0;await t.tick();await t.tick();
 assert.equal(t.refunds(),1);assert.equal(t.window.sdmg2pSessionClosing,true);assert.match(t.status.textContent,/你还没有账号/);assert.deepEqual(t.exits,[]);
});
test('account discovered mid-round switches only after browser round is settled',async()=>{
 const t=setup();t.game.bet=5;await t.tick();t.state.memberId='member';t.state.guest=false;await t.tick();assert.equal(t.refunds(),0);
 t.game.bet=0;await t.tick();await t.tick();assert.equal(t.refunds(),1);assert.equal(t.window.sdmg2pSessionClosing,false);
});
test('failed refund keeps game and does not navigate',async()=>{
 const t=setup('member');t.fail(true);t.button.onclick();await t.tick();await t.tick();assert.deepEqual(t.exits,[]);assert.match(t.status.textContent,/offline/);
});

test('member with browser funds can continue browser play after a hand',async()=>{
 const t=setup('member');t.state.browserCoins=5;t.game.bet=1;await t.tick();
 t.game.bet=0;await t.tick();await t.tick();assert.equal(t.refunds(),0);assert.notEqual(t.window.sdmg2pSessionClosing,true);
});

test('boundary-paused game can finish its refund and exit',async()=>{
 const t=setup('member');t.game.paused=true;t.window.sdmg2pNative.settlingAtBoundary=true;
 t.button.onclick();await t.tick();await t.tick();assert.equal(t.refunds(),1);assert.deepEqual(t.exits,['/zh-CN/mahjong']);
});
