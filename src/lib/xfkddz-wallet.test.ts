import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const load=(name:string)=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8')
const balanceKey='game-adventure-coin-balance'
async function setup(data=new Map([[balanceKey,'30']]), memberId?:string){
  const elements:any={}, receipts:any[]=[]
  const element=(id:string)=>elements[id]??={showModal(){},querySelector:()=>({})}
  const localStorage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v),removeItem:(k:string)=>data.delete(k)}
  const window:any={UcgMemberAccess:{member:memberId?{id:memberId}:null},__arcadeGame:{},addEventListener(){},dispatchEvent(){},
    ArcadePower:{reconcile(){}},CoinNetRank:{record:(...args:any[])=>receipts.push(args)}}
  const context={window,localStorage,crypto,CustomEvent,location:{pathname:'/arcade-xfkddz/index.html'},document:{body:{append(){}},getElementById:element,createElement:element,
    querySelectorAll:(selector:string)=>selector==='[data-key]'?[elements.select={dataset:{key:'select'}}]:[]},
    navigator:{locks:{request:async(...args:any[])=>args.at(-1)(true)}}}
  runInNewContext(load('shared/coin-guest-trial.js'),context)
  const script=(file:string)=>load(file).replace(/^import .*$/gm,'').replace(/^export /gm,'')
  runInNewContext(script('shared/jzcf-wallet-journal.js')+'\n'+script('shared/machine-return.js')+
    '\nconst locked=browserLock, balance=readBrowser;\n'+script('arcade-xfkddz/wallet.js'),context)
  const ram={stage:1,credit:0,inserted:0}
  const native={
    read:()=>({...ram}),
    addCoins(amount:number){ram.credit+=amount;ram.inserted+=amount},
    pulse(key:string){
      if(key==='coin'){ram.stage=4;ram.credit++;ram.inserted++}
      if(key==='refund'){ram.credit=0;ram.stage=1}
    },
    wait:async(check:(state:any)=>boolean)=>{if(!check(ram))throw Error('timeout')},
    delay:async()=>{}
  }
  const wallet=window.createXfkWallet(native)
  void wallet.ready()
  await new Promise(resolve=>setImmediate(resolve))
  function sample(stage:number){ram.stage=stage;wallet.sample(ram)}
  sample(1)
  return {data,ram,native,sample,wallet,receipts,trial:window.UcgCoinTrial,buttons:elements,
    deposit:async(amount=1)=>{elements['coin-amount'].value=String(amount);await elements.deposit.onclick();sample(ram.stage)},balance:()=>Number(data.get(balanceKey))}
}

test('xfkddz counts deals only, leaves the fifth hand playable and refunds the actual remaining credit',async()=>{
  const t=await setup()
  await t.deposit(10)
  assert.equal(t.balance(),20)
  assert.equal(t.ram.credit,10)
  assert.equal(t.trial.count('xfkddz'),0)
  for(let i=1;i<=5;i++){
    t.sample(5);t.sample(5);t.sample(6)
    assert.equal(t.wallet.playing(),true)
    assert.equal(t.trial.count('xfkddz'),i)
    assert.equal(t.buttons.refund.disabled,true)
    t.sample(8);t.ram.credit--;t.sample(4)
  }
  assert.equal(t.trial.allowed('xfkddz'),false)
  await t.deposit()
  assert.equal(t.ram.credit,5)
  await t.buttons.refund.onclick()
  assert.equal(t.balance(),25)
  assert.equal(t.ram.credit,0)
  assert.equal(t.data.has('xfkddz-wasm-wallet-v1'),false)
})

test('xfkddz ignores missed coin inputs and only settles confirmed returns to the playing member',async()=>{
  const t=await setup(undefined,'user')
  const pulse=t.native.pulse
  t.native.pulse=()=>{}
  await t.deposit()
  assert.equal(t.balance(),30)
  t.native.pulse=pulse
  await t.deposit(10)
  t.sample(5);t.sample(6);t.sample(8);t.ram.credit=23;t.sample(4)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(t.trial.count('xfkddz'),0)
  t.native.pulse=()=>{}
  await t.buttons.refund.onclick()
  assert.equal(t.balance(),20)
  assert.equal(t.receipts.length,0)
  t.native.pulse=pulse
  await Promise.all([t.buttons.refund.onclick(),t.buttons.refund.onclick()])
  assert.equal(t.balance(),43)
  assert.equal(t.receipts.length,1)
  assert.equal(t.receipts[0][0],'user')
  assert.deepEqual(t.receipts[0].slice(2),[10,23])
})

test('xfkddz reload returns idle funds once and never reuses a previous hand during play',async()=>{
  const t=await setup()
  await t.deposit(10)
  assert.equal(t.balance(),20)
  await setup(t.data)
  assert.equal(t.balance(),30)
  const next=await setup(t.data)
  assert.equal(next.balance(),30)
  await next.deposit()
  next.sample(5)
  await setup(t.data)
  assert.equal(next.balance(),29)
})

test('xfkddz accepts four denominations at startup, one click per deposit',async()=>{
  const html=load('arcade-xfkddz/index.html')
  const options=[...html.matchAll(/<option value="(\d+)"/g)].map(m=>Number(m[1]))
  assert.deepEqual(options,[1,10,100,1000])
  for(const amount of options){
    const t=await setup(new Map([[balanceKey,'1200']]))
    t.buttons['coin-amount'].value=String(amount)
    assert.equal(t.balance(),1200)
    await Promise.all([t.deposit(amount),t.deposit(amount)])
    assert.equal(t.balance(),1200-amount)
    assert.equal(t.ram.credit,amount)
    assert.equal(t.ram.inserted,amount)
    await t.buttons.refund.onclick()
    assert.equal(t.balance(),1200)
  }
})

test('xfkddz adds coins while bidding and playing without counting another deal or unlocking a refund',async()=>{
  const t=await setup(new Map([[balanceKey,'2000']]))
  await t.deposit(1)
  await t.deposit(10)
  t.sample(5)
  assert.equal(t.buttons.select.textContent,'确认倍数')
  assert.equal(t.buttons.deposit.disabled,false)
  await t.deposit(100)
  t.sample(6)
  assert.equal(t.buttons.select.textContent,'选牌')
  assert.equal(t.buttons.deposit.disabled,false)
  await t.deposit(1000)
  assert.equal(t.balance(),889)
  assert.equal(t.ram.credit,1111)
  assert.equal(t.ram.inserted,1111)
  assert.equal(t.trial.count('xfkddz'),1)
  assert.equal(t.buttons.refund.disabled,true)
  const row=JSON.parse(t.data.get('xfkddz-wasm-wallet-v1')!)
  assert.deepEqual([row.playing,row.cash,row.invested],[true,0,1111])
  t.sample(8)
  assert.equal(t.buttons.deposit.disabled,true)
  await t.deposit(1)
  assert.equal(t.balance(),889)
  t.ram.credit+=3
  t.sample(4)
  await new Promise(resolve=>setImmediate(resolve))
  await t.buttons.refund.onclick()
  assert.equal(t.balance(),2003)
  assert.equal(t.ram.credit,0)
})

test('xfkddz rejects invalid and unaffordable deposits and returns any unaccepted part',async()=>{
  const t=await setup()
  await t.deposit(100)
  await t.deposit(3)
  assert.equal(t.ram.inserted,0)
  assert.equal(t.balance(),30)
  t.native.addCoins=()=>{throw Error('mismatch')}
  await t.deposit(10)
  assert.equal(t.balance(),29)
  assert.equal(t.ram.credit,1)
  await t.deposit(10)
  assert.equal(t.balance(),29)
  await t.buttons.refund.onclick()
  assert.equal(t.balance(),30)
})

test('xfkddz native top-up keeps all three meters in sync and never touches a mismatched machine',()=>{
  const ram=1024, words=new Uint32Array(0x600000/4)
  const slots=[0x101938,0x31b2d0,0x31ba6c,0x31bb04].map(offset=>(ram+offset)>>>2)
  const stage=(ram+0x51bf00)>>>2
  const window:any={addEventListener(){},createXfkWallet:(n:any)=>{window.native=n;return {sample(){}}}}
  runInNewContext(load('arcade-xfkddz/player.js').replace('boot().catch(fail);','window.frame=onXfkFrame;'),
    {window,document:{querySelector:()=>({}),querySelectorAll:()=>[]},HEAPU32:words,HEAPU8:new Uint8Array(words.buffer)})
  for(const index of slots)words[index]=1
  words[slots[3]]=8
  const betLimit=(ram+0x103680)>>>2
  words[betLimit]=1
  for(const phase of [4,5,6]){
    words[stage]=phase
    window.frame(ram)
    assert.equal(words[betLimit],50)
    window.native.addCoins(1000,window.native.read())
  }
  assert.deepEqual(slots.map(i=>words[i]),[3001,3001,3001,3008])
  assert.equal(window.native.read().credit,3008)
  words[slots[1]]--
  assert.throws(()=>window.native.addCoins(1,window.native.read()))
  assert.deepEqual(slots.map(i=>words[i]),[3001,3000,3001,3008])
  words[slots[1]]++
  const options=(ram+0x31bc20)>>>2
  words[options]=0x00070730
  words[stage]=8
  window.frame(ram)
  assert.equal(words[options],0x01070730)
  assert.throws(()=>window.native.addCoins(1,window.native.read()))
  assert.equal(words[slots[3]],3008)
})

test('xfkddz sends a distinct Down input from both the panel and keyboard during settlement',async()=>{
  const t=await setup()
  await t.deposit(10)
  t.sample(5);t.sample(6);t.sample(8)
  const sent:string[]=[]
  t.native.pulse=(key:string)=>{sent.push(key)}
  t.wallet.play('down')
  assert.deepEqual(sent,['down'])
  assert.match(load('arcade-xfkddz/index.html'),/data-key="down"/)
  const handlers:any={},document={querySelector:()=>null,querySelectorAll:()=>[]}
  const window:any={addEventListener:(type:string,fn:any)=>{handlers[type]=fn},
    createXfkWallet:(native:any)=>({play:(k:string)=>native.pulse(k)})}
  runInNewContext(load('arcade-xfkddz/player.js').replace('boot().catch(fail);','window.frame=onXfkFrame;'),
    {window,document,HEAPU32:new Uint32Array(0x600000/4)})
  handlers.keydown({code:'ArrowDown',stopImmediatePropagation(){},preventDefault(){}})
  assert.equal(window.frame(1024),0x2000)
  for(let i=0;i<5;i++)window.frame(1024)
  assert.equal(window.frame(1024),0)
})

test('xfkddz prepares the runtime in parallel and restores the clock before enabling coins',async()=>{
  const steps:string[]=[]
  const packageReady=Promise.withResolvers<Uint8Array>()
  const words=new Uint32Array(0x600000/4)
  const ctx:any={
    HEAPU32:words,addEventListener(){},
    document:{querySelector:()=>({}),querySelectorAll:()=>[],createElement:()=>({}),
      head:{append(){ctx.Module.instantiateWasm({},ctx.Module.onRuntimeInitialized)}}},
    ArcadeCoreCache:{compile:async()=>1,instantiate:async()=>{steps.push('link');return {}}},
    PairRomCache:{load:()=>packageReady.promise},
    FS:{writeFile:()=>steps.push('file')},callMain:()=>0,
    ArcadePower:{arguments:()=>['-nothrottle'],start:({module}:any)=>{
      module.setArcadeLoopTiming=()=>steps.push('fast')
      module.startArcadeClock=()=>steps.push('normal')
    }},
    createXfkWallet:()=>({ready:()=>steps.push('ready'),sample(){}})
  }
  ctx.window=ctx
  runInNewContext(load('arcade-xfkddz/player.js'),ctx)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(steps,['link'])
  packageReady.resolve(new Uint8Array(1))
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(steps,['link','file','fast'])
  words[(1024+0x51bf00)>>>2]=1
  ctx.Module.onXfkFrame(1024)
  ctx.Module.onXfkFrame(1024)
  assert.deepEqual(steps,['link','file','fast','normal','ready'])
})
