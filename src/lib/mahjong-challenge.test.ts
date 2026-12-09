import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
function setup(sdmg=true){
 const elements:any={},timers:Function[]=[],exits:string[]=[];let forfeits=0,returns=0,invested=10,failReturn=false,browserCoins=30,restarts=0,deposits=0;
 const value:any={phase:1,win:0,credit:0,bet:0,inserted:1};
 const document:any={hidden:false,getElementById:(id:string)=>elements[id]??=( {open:false,disabled:false,textContent:'',showModal(){this.open=true},close(){this.open=false},addEventListener(){}})};
 const wallet={state:()=>({invested,browserCoins,busy:false}),deposit:async()=>{deposits++;browserCoins-=10;invested=10;value.credit=1;},forfeit:async()=>{forfeits++;invested=0},challengeCashout:async()=>{returns++;if(failReturn)throw Error('offline');value.credit=0;invested=0}};
 const native={restartChallenge:async()=>{restarts++;value.phase=1;value.credit=0;value.win=0;},wait:async(predicate:Function)=>{if(!predicate())throw Error('native wait')},pulse:()=>{value.phase=2;value.credit=0;},read:()=>({...value}),clearChallengeScore:()=>{value.credit=0;value.win=0;value.bet=0}};
 const window:any={sdmg641Wallet:wallet,sdmg641Native:native,ougonWallet:wallet,ougonNative:native};
 const context={window,document,sessionStorage:{getItem:()=>null,setItem(){}},location:{reload:()=>{restarts++},pathname:sdmg?'/arcade-sdmg2641c/':'/arcade-ougonhai/',replace:(url:string)=>exits.push(url)},setTimeout:(fn:Function)=>timers.push(fn)};
 for(const file of ['shared/mahjong-challenge.js',(sdmg?'arcade-sdmg2641c':'arcade-ougonhai')+'/session.js'])runInNewContext(readFileSync(new URL('../../public/'+file,import.meta.url),'utf8'),context);
 return{window,value,elements,exits,restarts:()=>restarts,deposits:()=>deposits,browser:()=>browserCoins,setBrowser:(n:number)=>browserCoins=n,forfeits:()=>forfeits,returns:()=>returns,invested:()=>invested,failReturn:()=>{failReturn=true},drain:()=>{while(timers.length)timers.shift()!()}};
}
test('sdmg unlocks at 100/300/500 and then each 500; gold retains its original tiers',()=>{
 for(const sdmg of [true,false]){const t=setup(sdmg),c=t.window.MahjongChallenge;for(const [score,tier]of [[99,1],[100,2],[299,2],[300,3],[499,3],[500,4],[1000,5],[1500,6],[4500,12]]){t.value.credit=score;c.boundary(t.value);if(score<500){assert.equal(c.multiplier(),sdmg?tier:1);assert.equal(t.elements['challenge-offer'].open,false);}else{assert.equal(t.elements['challenge-offer'].open,true);t.elements['challenge-continue'].onclick();assert.equal(c.multiplier(),sdmg?tier:Math.floor(score/500)+1);c.boundary(t.value);assert.equal(t.elements['challenge-offer'].open,false);}}}
});

test('500-point offers, tier progression, multiplied bets, and failure reset',async()=>{
 const t=setup(),c=t.window.MahjongChallenge,e=t.elements;t.value.credit=499;c.boundary(t.value);assert.equal(e['challenge-offer'].open,false);
 for(const [score,multiplier] of [[500,4],[1000,5],[1500,6]]){t.value.credit=score;c.boundary(t.value);assert.equal(e['challenge-offer'].open,true);e['challenge-continue'].onclick();assert.equal(c.multiplier(),multiplier);c.boundary(t.value);assert.equal(e['challenge-offer'].open,false);let pulses=0;c.bet(()=>pulses++);c.bet(()=>pulses++);t.drain();assert.equal(pulses,multiplier)}
 c.fail();await new Promise(resolve=>setImmediate(resolve));assert.equal(t.value.credit,0);assert.equal(c.multiplier(),1);assert.equal(t.forfeits(),1);assert.equal(t.invested(),0);assert.equal(t.exits.length,0);assert.equal(e['challenge-failure'].open,true);e['challenge-retry'].onclick();assert.equal(e['challenge-failure'].open,false);
});
test('threshold cashout retries retain dialog; repeated clicks cannot double settle',async()=>{
 const t=setup(false),c=t.window.MahjongChallenge;t.value.credit=500;c.boundary(t.value);await Promise.all([c.cashout(),c.cashout()]);assert.equal(t.returns(),1);assert.equal(t.elements['challenge-offer'].open,false);assert.equal(t.value.credit,0);
 const f=setup(false);f.value.credit=1000;f.failReturn();f.window.MahjongChallenge.boundary(f.value);await f.window.MahjongChallenge.cashout();assert.equal(f.elements['challenge-offer'].open,true);assert.equal(f.value.credit,1000);assert.match(f.elements['challenge-offer-status'].textContent,/offline/);
});
test('raw sdmg native loss trace opens failure dialog without navigation',async()=>{
 const t=setup(),b=readFileSync(new URL('../../tmp/sdmg2641c-work/loss-ram.bin',import.meta.url));
 for(let p=0;p+2048<=b.length;p+=2048)for(let k=0;k<10;k++)t.window.sdmg641Streak.sample({phase:b[p+0x18e],win:b.readUInt16BE(p+0x32e),credit:b.readUInt16BE(p+0x342)});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(t.forfeits(),1);assert.equal(t.exits.length,0);assert.equal(t.elements['challenge-failure'].open,true);assert.equal(t.window.sdmg641Streak.count(),0);
});
test('golden native loss trace and coin deposits do not count as a win',async()=>{
 const t=setup(false),b=readFileSync(new URL('../../tmp/sdmg2641c-work/gold-ram.bin',import.meta.url));t.window.ougonRoundExit.start();
 for(let f=600;f<=12000;f+=10){const p=(f/10-1)*8192;if(p+8192>b.length)break;const value={credit:[...b.subarray(p+0x8dd,p+0x8e2)].reduce((n,d)=>n*10+d,0),bet:b[p+0x94c],inserted:b.readUInt16BE(p+0xb8a)};for(let k=0;k<10;k++)t.window.ougonRoundExit.sample(value)}
 await new Promise(resolve=>setImmediate(resolve));assert.equal(t.forfeits(),1);assert.equal(t.exits.length,0);assert.equal(t.elements['challenge-failure'].open,true);
});
test('sdmg double-up does not create new hands or discard a winning hand',()=>{const t=setup(),s=t.window.sdmg641Streak;s.sample({phase:2,win:0,credit:5});s.sample({phase:4,win:20,credit:5});for(let i=0;i<60;i++)s.sample({phase:5,win:0,credit:5});for(let i=0;i<10;i++)s.sample({phase:1,win:0,credit:5});assert.equal(s.count(),1);assert.equal(t.forfeits(),0);s.sample({phase:2,win:0,credit:5});for(let i=0;i<10;i++)s.sample({phase:1,win:0,credit:5});assert.equal(s.count(),0);assert.equal(t.forfeits(),1)});

test('5000 and overshoot show capped score, forbid continuing and further bets',()=>{for(const sdmg of [true,false])for(const score of [5000,5200]){const t=setup(sdmg),c=t.window.MahjongChallenge;t.value.credit=score;c.boundary(t.value);assert.equal(t.elements['challenge-score'].textContent,'5000');assert.equal(t.elements['challenge-continue'].hidden,true);t.elements['challenge-continue'].onclick();assert.equal(t.elements['challenge-offer'].open,true);let pulses=0;c.bet(()=>pulses++);t.drain();assert.equal(pulses,0)}});

test('golden repeated bet presses stop at unlocked stake, including 500-point unlock',()=>{const t=setup(false),c=t.window.MahjongChallenge;let pulses=0;const pulse=()=>{pulses++;t.value.bet++};c.bet(pulse);t.drain();for(let i=0;i<5;i++){c.bet(pulse);t.drain()}assert.equal(pulses,1);assert.equal(t.value.bet,1);t.value.bet=0;t.value.credit=500;c.boundary(t.value);t.elements['challenge-continue'].onclick();c.bet(pulse);t.drain();for(let i=0;i<5;i++){c.bet(pulse);t.drain()}assert.equal(t.value.bet,2);assert.equal(pulses,3)});

test('sdmg failure retry requests one fresh core page on double click',async()=>{const t=setup();t.value.credit=200;t.window.MahjongChallenge.fail();await new Promise(resolve=>setImmediate(resolve));await Promise.all([t.elements['challenge-retry'].onclick(),t.elements['challenge-retry'].onclick()]);assert.equal(t.restarts(),1);assert.equal(t.deposits(),0);assert.equal(t.browser(),30);assert.equal(t.value.win,0);assert.equal(t.elements['challenge-failure'].open,false)});
test('sdmg failure retry does not reset or charge when browser funds are below ten',async()=>{const t=setup();t.window.MahjongChallenge.fail();await new Promise(resolve=>setImmediate(resolve));t.setBrowser(9);await t.elements['challenge-retry'].onclick();assert.equal(t.restarts(),0);assert.equal(t.deposits(),0);assert.equal(t.elements['challenge-failure'].open,true);assert.match(t.elements['challenge-status'].textContent,/不足10/)});

test('saved challenge restores the unlocked tier, next cashout threshold, and a won hand without counting it twice',()=>{
 const original=setup(),c=original.window.MahjongChallenge;
 original.value.credit=4500;c.boundary(original.value);original.elements['challenge-continue'].onclick();
 original.window.sdmg641Streak.sample({phase:2,win:0,credit:4500});
 original.window.sdmg641Streak.sample({phase:4,win:6,credit:4500});
 const state=c.snapshot(),hand=original.window.sdmg641Streak.snapshot(),restored=setup();
 restored.window.MahjongChallenge.restore(state);restored.window.sdmg641Streak.restore(hand);
 assert.equal(restored.window.MahjongChallenge.multiplier(),12);
 assert.equal(restored.window.MahjongChallenge.snapshot().next,5000);
 assert.equal(restored.window.sdmg641Streak.count(),1);
 for(let i=0;i<10;i++)restored.window.sdmg641Streak.sample({phase:1,win:0,credit:4500});
 assert.equal(restored.window.sdmg641Streak.count(),1);assert.equal(restored.forfeits(),0);
 assert.throws(()=>restored.window.MahjongChallenge.restore({...state,next:501}),/存档/);
});

test('saved gold round keeps its win detection baseline and pause blocks all betting',()=>{
 const original=setup(false);original.value.credit=499;original.value.bet=1;
 original.window.ougonRoundExit.start();original.window.ougonRoundExit.sample({...original.value});
 const restored=setup(false);restored.window.ougonRoundExit.restore(original.window.ougonRoundExit.snapshot());
 for(let i=0;i<30;i++)restored.window.ougonRoundExit.sample({credit:500,bet:0,inserted:1,paidOut:0});
 assert.equal(restored.forfeits(),0);
 restored.window.MahjongSave={paused:true};let pulses=0;
 restored.window.MahjongChallenge.bet(()=>pulses++);restored.drain();assert.equal(pulses,0);
});
