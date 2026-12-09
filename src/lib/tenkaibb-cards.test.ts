import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../../public/arcade-tenkaibb/cards.js',import.meta.url),'utf8')
function setup(){const nodes=new Map<string,any>();const make=()=>{const node:any={open:false,disabled:false,dataset:{},addEventListener(){},close(){this.open=false},showModal(){this.open=true}};Object.defineProperty(node,'innerHTML',{set(value:string){for(const match of value.matchAll(/id="([^"]+)"/g))nodes.set(match[1],make())}});Object.defineProperty(node,'id',{set(value){nodes.set(value,node)},get(){return ''}});return node};nodes.set('account-status',{after(){}});let coins=100,fail=false,failures=0;const value={credit:100,bet:0,mode:2};const window:any={tenkaiNative:{read:()=>value},ArcadePower:{reconcile(){}},tenkaiWallet:{state:()=>({invested:10}),async commitCards(_next:any,price:number){if(fail)throw Error('写入失败');coins-=price},async useReviveCard(){if(value.credit<1)value.credit=1}},MahjongChallenge:{multiplier:()=>Math.min(20,1+(window.tenkaiCards?.snapshot().bonus||0)),refreshBet(){},boundary(v:any){window.tenkaiCards.offer(v)},fail(){failures++;window.tenkaiCards.reset()}}};vm.runInNewContext(source,{window,document:{createElement:make,body:{append(){}},getElementById:(id:string)=>nodes.get(id)},setTimeout:(fn:Function)=>fn()});return{cards:window.tenkaiCards,value,nodes,coins:()=>coins,setFail:(v:boolean)=>fail=v,failures:()=>failures}}
test('one offer per hundred, skip free, and crossing multiple thresholds consumes each only once',async()=>{const t=setup();t.value.credit=350;t.cards.offer(t.value);assert.equal(t.nodes.get('card-shop').open,true);await t.cards.choose('skip');assert.equal(t.cards.snapshot().next,200);await t.cards.choose('skip');await t.cards.choose('skip');assert.equal(t.cards.snapshot().next,400);assert.equal(t.nodes.get('card-shop').open,false);assert.equal(t.coins(),100);t.cards.offer(t.value);assert.equal(t.nodes.get('card-shop').open,false)})
test('revive holdings are capped at one and cannot be charged for another copy',async()=>{const t=setup();t.cards.offer(t.value);await t.cards.choose('life');assert.equal(t.coins(),90);t.value.credit=200;t.cards.offer(t.value);assert.equal(t.nodes.get('card-life').disabled,true);await t.cards.choose('life');assert.equal(t.cards.snapshot().revives,1);assert.equal(t.coins(),90);assert.equal(t.cards.snapshot().next,200);await t.cards.choose('skip');assert.equal(t.cards.snapshot().next,300);assert.equal(t.cards.offerRevive(),true);await t.cards.useRevive();assert.equal(t.cards.snapshot().revives,0);t.value.credit=300;t.cards.offer(t.value);await t.cards.choose('life');assert.equal(t.cards.snapshot().revives,1)})
test('failed purchase leaves reward and coins unchanged; bet bonuses survive restore and stop at twenty',async()=>{const t=setup();t.cards.offer(t.value);t.setFail(true);await t.cards.choose('bet');assert.equal(t.coins(),100);assert.equal(t.cards.snapshot().bonus,0);assert.equal(t.cards.snapshot().next,100);t.setFail(false);await t.cards.choose('bet');const saved=t.cards.snapshot(),next=setup();next.cards.restore(saved);assert.equal(next.cards.snapshot().bonus,1);assert.equal(next.cards.snapshot().next,200);assert.throws(()=>next.cards.restore({...saved,revives:2}));next.cards.restore({...saved,bonus:19});next.value.credit=200;next.cards.offer(next.value);assert.equal(next.nodes.get('card-bet').disabled,true);await next.cards.choose('bet');assert.equal(next.coins(),100)})
test('退币卡购买、持有上限和旧存档兼容',async()=>{
  const t=setup()
  t.cards.offer(t.value)
  await t.cards.choose('refund')
  assert.equal(t.coins(),90)
  assert.equal(t.cards.snapshot().refunds,1)
  const saved=t.cards.snapshot()
  t.cards.restore(saved)
  t.value.credit=200
  t.cards.offer(t.value)
  await t.cards.choose('refund')
  assert.equal(t.cards.snapshot().next,200)
  assert.equal(t.coins(),90)
  t.cards.reset()
  assert.equal(t.cards.snapshot().refunds,0)
  delete saved.refunds
  t.cards.restore(saved)
  assert.equal(t.cards.snapshot().refunds,0)
})
