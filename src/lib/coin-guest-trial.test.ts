import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const trialSource=fs.readFileSync(new URL('../../public/shared/coin-guest-trial.js',import.meta.url),'utf8')
const nativeSource=fs.readFileSync(new URL('../../public/shared/coin-guest-native.js',import.meta.url),'utf8')
function setup(path='/arcade-lthyp/index.html',storage=new Map<string,string>()){
  let prompts=0,now=1000
  const listeners=new Map(),intervals:Array<()=>void>=[]
  const memberAccess={member:null as null|{id:string},login:async()=>({id:'member'})}
  const dialog={open:false,style:{},querySelector:()=>({onclick:null}),innerHTML:'',showModal(){this.open=true;prompts++},close(){this.open=false}}
  const window:any={UcgMemberAccess:memberAccess,addEventListener:(key:string,fn:Function)=>listeners.set(key,fn)}
  const context={window,location:{pathname:path},document:{createElement:()=>dialog,body:{append(){}}},localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)},performance:{now:()=>now},setInterval:(fn:()=>void)=>intervals.push(fn)}
  vm.runInNewContext(trialSource,context)
  vm.runInNewContext(nativeSource,context)
  return {window,storage,access:memberAccess,api:window.UcgCoinTrial,prompts:()=>prompts,tick:()=>intervals.forEach(fn=>fn()),key:(code:string)=>{let blocked=false;listeners.get('keydown')?.({code,preventDefault(){blocked=true},stopImmediatePropagation(){}});return !blocked},advance:()=>{now+=4000}}
}

test('guests get five independent persistent rounds, members bypass the limit',()=>{
  const t=setup()
  for(let i=0;i<5;i++)assert.equal(t.api.consume('lthyp'),true)
  assert.equal(t.api.consume('lthyp'),false)
  assert.equal(t.prompts(),1)
  assert.equal(t.api.remaining('mgdh'),5)
  const reopened=setup('/arcade-lthyp/index.html',t.storage)
  assert.equal(reopened.api.allowed('lthyp'),false)
  reopened.access.member={id:'member'}
  assert.equal(reopened.api.consume('lthyp'),true)
  assert.equal(reopened.api.count('lthyp'),5)
})

for(const [path,name,initial,active] of [
  ['arcade-lthyp','lthyp',{credit:100,bet:0},{credit:99,bet:1}],
  ['arcade-mgdh','mgdh',{credit:100,inHand:false},{credit:99,inHand:true}],
  ['arcade-jbell','jbell',{credit:100,bet:0,spinning:false},{credit:99,bet:1,spinning:true}],
  ['arcade-xypmd','xypmd',{credit:100,bet:0},{credit:99,bet:1}],
  ['arcade-chessc2','chessc2',{credit:100,bet:0},{credit:99,bet:1}],
  ['arcade-tswxp','tswxp',{credit:100,stage:4,wager:0},{credit:99,stage:5,wager:5}],
  ['arcade-klxyj','klxyj104cn',{credit:100,bet:0},{credit:99,bet:1}],
  ['arcade-sdmg2p','sdmg2p',{credit:100,bet:0},{credit:99,bet:1}],
  ['arcade-ougonhai','ougon',{credit:100,bet:0},{credit:99,bet:1}],
  ['arcade-tarzanc','tarzanc',{credit:100,bet:0},{credit:99,bet:1}],
] as const){
  test(`${name}: five native round edges, no repeated-key count, settlement stays available`,()=>{
    const t=setup('/'+path+'/index.html')
    let state:any=initial
    if(name==='tarzanc')Object.defineProperty(t.window,'tarzanGame',{get:()=>state})
    else t.window[name+'Native']={read:()=>state}
    for(let i=0;i<5;i++){
      assert.equal(t.key('Digit1'),true)
      assert.equal(t.api.count(name),i)
      state=active;t.tick();t.tick()
      assert.equal(t.api.count(name),i+1)
      assert.equal(t.key('KeyN'),true)
      state=initial;t.tick()
    }
    assert.equal(t.key('Digit1'),false)
    assert.equal(t.key('KeyM'),false)
    assert.equal(t.key('Digit4'),true)
    assert.equal(t.key('ControlRight'),true)
  })
}

test('wlcc counts only a start confirmed by native debit; failed starts and coin insertion do not count',()=>{
  const t=setup('/arcade-mahjong/wlcc.html')
  t.api.wlccCredit(100)
  t.key('Digit1');t.advance();t.api.wlccCredit(100)
  assert.equal(t.api.count('wlcc'),0)
  for(let i=0;i<5;i++){assert.equal(t.key('Digit1'),true);t.api.wlccCredit(99-i)}
  assert.equal(t.key('KeyC'),true)
  assert.equal(t.key('KeyM'),true)
  assert.equal(t.key('Digit1'),false)
  assert.equal(t.key('Digit4'),true)
})

test('an unpaid native information screen is never a played round',()=>{
  const t=setup('/arcade-chessc2/index.html')
  let state={credit:100,bet:0}
  t.window.chessc2Native={read:()=>state}
  t.key('Digit1');state={credit:100,bet:1};t.tick()
  assert.equal(t.api.count('chessc2'),0)
})

for(const [path,key,nativeName,idle,active] of [
 ['arcade-cjbq','cjbq','cjddzsp',{credit:100,bet:0,stage:4},{credit:100,bet:12,stage:5}],
 ['arcade-xydn','xydn','cjddzsp',{credit:100,bet:10,stage:4},{credit:100,bet:10,stage:5}],
 ['arcade-cjddzsp','cjddzsp','cjddzsp',{credit:100,bet:0,stage:4},{credit:90,bet:10,stage:5}],
 ['arcade-tenkaibb','tenkai','tenkai',{credit:100,bet:1,phase:1,mode:2},{credit:99,bet:1,phase:2,mode:8}],
 ['arcade-mjelctrb','mjelct','mjelct',{credit:100,bet:1,phase:1,mode:2},{credit:99,bet:1,phase:2,mode:8}],
 ['arcade-sdmg2641c','sdmg2p','sdmg641',{credit:100,bet:0,phase:1},{credit:99,bet:0,phase:2}],
] as const)test(`${path}: fifth hand finishes, sixth keyboard and touch wager are blocked`,()=>{
 const t=setup('/'+path+'/index.html');let state:any=idle;
 t.window[nativeName+'Native']={read:()=>state};t.window.cjddzspWallet={rankState:()=>({active:true})};
 for(let i=0;i<5;i++){
  state=idle;t.tick();assert.equal(t.key('Digit1'),true);assert.equal(t.api.count(key),i);
  state=active;t.tick();t.tick();assert.equal(t.api.count(key),i+1);
  assert.equal(t.api.allowInput('Digit1'),true);
 }
 state=idle;t.tick();assert.equal(t.key('Digit1'),false);assert.equal(t.api.allowInput('KeyZ'),false);assert.equal(t.api.allowInput('AltLeft'),false);
 assert.equal(t.key('ControlRight'),true);
 t.access.member={id:'member'};assert.equal(t.api.allowInput('Digit1'),true);
})

test('pending wager before Start is counted on debit; deposit and repeated input are not rounds',()=>{
 const t=setup('/arcade-xypmd/index.html');let state={credit:100,bet:0};t.window.xypmdNative={read:()=>state};
 t.tick();t.key('ArrowDown');state={credit:100,bet:10};t.tick();assert.equal(t.api.count('xypmd'),0);
 t.key('Digit1');state={credit:90,bet:10};t.tick();t.tick();assert.equal(t.api.count('xypmd'),1);
 t.key('Digit1');t.tick();assert.equal(t.api.count('xypmd'),1);
})

test('CJBQ fifth round bonus remains playable without allowing a sixth round',()=>{
 const t=setup('/arcade-cjbq/index.html');let state={credit:100,bet:0,stage:4}
 t.window.cjddzspNative={read:()=>state};t.window.cjddzspWallet={rankState:()=>({active:true})}
 for(let i=0;i<5;i++){state={credit:100,bet:0,stage:4};t.tick();assert.equal(t.key('Digit1'),true);state={credit:100,bet:12,stage:5};t.tick()}
 state={credit:52,bet:12,stage:9};t.tick();assert.equal(t.api.allowInput('KeyZ'),true);assert.equal(t.api.count('cjbq'),5)
 state={credit:52,bet:0,stage:4};t.tick();assert.equal(t.api.allowInput('Digit1'),false);assert.equal(t.api.allowInput('KeyC'),false);assert.equal(t.key('ControlRight'),true)
})

test('a restored fifth hand may finish without granting a sixth hand',()=>{
 const t=setup('/arcade-tenkaibb/index.html');for(let i=0;i<5;i++)t.api.consume('tenkai');
 let state={credit:99,bet:1,phase:2,mode:8};t.window.tenkaiNative={read:()=>state};t.tick();
 assert.equal(t.api.allowInput('Digit1'),true);state={credit:99,bet:1,phase:1,mode:2};t.tick();assert.equal(t.api.allowInput('Digit1'),false);
})
