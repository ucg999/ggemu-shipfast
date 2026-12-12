import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=(name:string)=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8')
test('native credit is collected balance, BET is real and limited to four only between hands',()=>{
 const heap=new Uint8Array(17000),v=new DataView(heap.buffer,100,16384),window:any={Module:{ramPtr:100,ramLength:16384}};
 runInNewContext(source('arcade-sdmg2641c/native-wallet.js'),{window,Module:window.Module,HEAPU8:heap,DataView});
 const n=window.sdmg641Native;for(let i=0;i<120;i++)n.frame(1);
 v.setUint16(0x342,1,true);v.setUint16(0xb5a,100,true);v.setUint8(0x101c^1,1);v.setUint8(0x18e^1,5);v.setUint16(0x32e,99,true);
 assert.equal(n.read().credit,100);assert.equal(n.read().bet,1);assert.equal(n.prepareBet(3),false);
 v.setUint8(0x18e^1,1);assert.equal(n.prepareBet(3),true);assert.equal(n.read().bet,3);
 n.prepareBet(12);assert.equal(n.read().bet,4);assert.equal(v.getUint8(0xe33^1),4);
 const legacy=n.readForSaved({});assert.equal(legacy.credit,1);assert.equal(legacy.bet,0);
 assert.equal(n.readForSaved({version:2}).credit,100);
 n.clearChallengeScore();assert.equal(n.read().credit,0);assert.equal(v.getUint16(0xb58,true),0);assert.equal(v.getUint16(0x342,true),1);
});
test('winning and double-up phases never offer cards; only completed collection at phase 1 does',()=>{
 const offers:number[]=[],els:any={};const window:any={sdmg641Wallet:{state:()=>({invested:10})},MahjongChallenge:{active(){},boundary:(v:any)=>offers.push(v.credit)}};
 runInNewContext(source('arcade-sdmg2641c/session.js'),{window,document:{getElementById:(id:string)=>els[id]??={open:false}},location:{replace(){}}});
 const s=window.sdmg641Streak;s.sample({phase:2,credit:98,win:0});s.sample({phase:4,credit:98,win:6});
 for(const credit of [98,99,100,101,104])s.sample({phase:5,credit,win:6});assert.deepEqual(offers,[]);
 for(let i=0;i<5;i++)s.sample({phase:1,credit:104,win:6});assert.deepEqual(offers,[]);
 s.sample({phase:1,credit:104,win:6});assert.deepEqual(offers,[104]);assert.equal(s.count(),1);
});
test('pair challenge uses only cards for BET, ignores old automatic tiers and caps at four',()=>{
 const els:any={};const document:any={getElementById:(id:string)=>els[id]??={open:false,showModal(){this.open=true},close(){this.open=false},addEventListener(){}}};
 const window:any={sdmg641Wallet:{state:()=>({invested:10})},sdmg641Native:{read:()=>({credit:1500})}};
 runInNewContext(source('shared/mahjong-pair-challenge.js'),{window,document,location:{pathname:'/arcade-sdmg2641c/'},sessionStorage:{getItem:()=>null}});
 const c=window.MahjongChallenge;assert.equal(c.betLimit,4);
 c.restore({version:1,multiplier:12,next:5000,idle:true});assert.equal(c.multiplier(),1);
 let bonus=0;window.pairCards={snapshot:()=>({bonus}),blocked:()=>false,offer(){}};
 for(const score of [100,300,500,1000]){c.boundary({credit:score});assert.equal(c.multiplier(),1);els['challenge-offer'].close();}
 for(bonus=1;bonus<=4;bonus++)assert.equal(c.multiplier(),Math.min(4,1+bonus));bonus=3;
 for(const credit of [500,1000,4500]){c.boundary({credit});assert.equal(c.multiplier(),4);els['challenge-offer'].close();}
});

