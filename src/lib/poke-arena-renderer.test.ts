import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

async function renderer(){
 const config=JSON.parse(fs.readFileSync(new URL('../../public/poke-arena/lite/data.json',import.meta.url),'utf8'))
 const drawCalls:string[]=[]
 const draw=new Proxy<Record<string,unknown>>({},{get:(o,k)=>o[String(k)]??(()=>{drawCalls.push(String(k));if(k==='createRadialGradient')return {addColorStop(){}};})})
 const context=vm.createContext({drawCalls,document:{querySelector:()=>({getContext:()=>draw})},performance:{now:()=>0},window:{addEventListener(){}},parent:{postMessage(){}},location:{origin:'https://test'},fetch:async()=>({ok:true,json:async()=>config}),requestAnimationFrame(){},Image:class{complete=true;naturalWidth=96},console,Math})
 vm.runInContext(fs.readFileSync(new URL('../../public/poke-arena/lite/arena.js',import.meta.url),'utf8'),context)
 await new Promise(resolve=>setTimeout(resolve,0))
 const unit={index:1,base:1,hp:118,level:1}
 context.incoming={kind:'deploy',units:[[unit],[unit]],ally:0,enemy:0}
 vm.runInContext('event(incoming)',context)
 return{context,run:(script:string)=>vm.runInContext(script,context)}
}

test('PMD sprites advance frames and switch to attack sheets without changing battle health',async()=>{
 const {context,run}=await renderer()
 vm.runInContext(fs.readFileSync(new URL('../../public/poke-arena/pmd/manifest.js',import.meta.url),'utf8'),context)
 run(`globalThis.sheetCalls=[];ctx.drawImage=(...args)=>sheetCalls.push(args);teams=[[make(data.roster.findIndex(m=>m[0]===6))],[make(data.roster.findIndex(m=>m[0]===9),1)]];slots=[0,0];phase='battle';`)
 // Supply real sheet dimensions to the image stub used by this isolated renderer.
 run(`sprite(active(0),0);for(const [key,img] of images)if(String(key).startsWith('pmd-'))img.naturalHeight=window.PMD_SPRITES[6].Walk.h*8;clock=.1;sprite(active(0),0)`)
 const first=run('sheetCalls.at(-1)[1]')
 run('clock=.3;sprite(active(0),0)')
 assert.notEqual(run('sheetCalls.at(-1)[1]'),first)
 const hp=run('active(0).hp')
 run('active(0).attackStart=clock;active(0).attackUntil=clock+.65;active(0).ranged=true;sprite(active(0),0)')
 assert.match(run('sheetCalls.at(-1)[0].src'),/6-Shoot\.png$/)
 assert.equal(run('active(0).hp'),hp)
})

test('Mew and Celebi stay small while large legendary silhouettes remain large',async()=>{
 const {run}=await renderer()
 for(const dex of [151,251]){
  const pixels=run(`size({index:data.roster.findIndex(mon=>mon[0]===${dex})})`)
  assert.ok(pixels>=44&&pixels<=60)
 }
 assert.ok(run('size({index:data.roster.findIndex(mon=>mon[0]===249)})')>150)
})

test('WarGreymon has a larger silhouette than MetalGreymon',async()=>{
 const {run}=await renderer()
 const pixels=(dex:number)=>run(`size({index:data.roster.findIndex(mon=>mon[0]===${dex})})`)
 assert.ok(pixels(90004)>pixels(90003))
 assert.ok(pixels(90004)>200)
})

test('Pidgeot changes to spread wings in the air and its standing sprite on landing',async()=>{
 const {run}=await renderer()
 run('teams[0]=[make(data.roster.findIndex(mon=>mon[0]===18))];slots[0]=0;active(0).altitude=100;globalThis.drawnSprites=[];ctx.drawImage=img=>drawnSprites.push(img.src);sprite(active(0),0)')
 assert.equal(run('flying(active(0))'),true)
 assert.equal(run('drawnSprites.at(-1)'),'../sprites/flying-18.png')
 run('active(0).altitude=0;sprite(active(0),0)')
 assert.equal(run('drawnSprites.at(-1)'),'../sprites/18.png')
 assert.ok(fs.existsSync(new URL('../../public/poke-arena/sprites/flying-18.png',import.meta.url)))
})

test('amphibious Water types actually visit water and land during battle, including secondary Water types',async()=>{
 for(const dex of [7,160,138]){
  const {run}=await renderer()
  run(`teams=[[make(data.roster.findIndex(mon=>mon[0]===${dex}))],[]];slots=[0,0];phase='battle';clock=0;globalThis.visitedWater=false;globalThis.returnedToLand=false;for(let i=0;i<1400;i++){tick(last+40);if(wet(active(0)))visitedWater=true;else if(visitedWater&&clock>16)returnedToLand=true;}`)
  assert.equal(run('visitedWater'),true,`${dex} enters water`)
  assert.equal(run('returnedToLand'),true,`${dex} returns to land`)
 }
 const {run}=await renderer()
 run("teams=[[make(1)],[]];slots=[0,0];phase='battle';globalThis.stayedDry=true;for(let i=0;i<1000;i++){tick(last+40);if(wet(active(0)))stayedDry=false;}")
 assert.equal(run('stayedDry'),true)
})
test('melee traverses intermediate positions with fading trails and preserves authoritative health',async()=>{
 const {context,run}=await renderer()
 const before=run('active(0).x')
 context.incoming={kind:'hit',skill:'抓',side:0,units:[[{index:1,base:1,hp:118,level:1}],[{index:1,base:1,hp:108,level:1}]],ally:0,enemy:0}
 run('event(incoming)')
 assert.equal(run('active(0).x'),before)
 const end=run('active(0).dash.toX')
 run('tick(40);tick(80)')
 assert.ok(run('active(0).x')>before&&run('active(0).x')<end)
 assert.ok(run('trails.length')>0)
 assert.equal(run('active(1).hp'),108)
 run('for(let i=0;i<12;i++)tick(last+40)')
 assert.equal(run('active(0).dash'),null)
 run("event({kind:'idle',team:[1]})")
 assert.equal(run('trails.length'),0)
})
test('ranged attacks do not trigger a melee dash',async()=>{
 const {context,run}=await renderer()
 context.incoming={kind:'hit',skill:'火花',side:0,units:[[{index:1,base:1,hp:118}],[{index:1,base:1,hp:108}]],ally:0,enemy:0}
 run('event(incoming)')
 assert.equal(run('Boolean(active(0).dash)'),false)
})

test('charged ranged skills keep sustained lasers while normal shots remain particles and orbs',async()=>{
 const {context,run}=await renderer()
 context.incoming={kind:'hit',skill:'火花',side:0,units:[[{index:1,base:1,hp:118}],[{index:1,base:1,hp:108}]],ally:0,enemy:0}
 run('event(incoming)')
 assert.equal(run('fx[0].charged'),true)
 run('fx[0].age=.2;drawCalls.length=0;effect(fx[0])');assert.ok(run("drawCalls.includes('stroke')"))
 run('fx[0].age=0')
 assert.equal(run('fx[0].beam'),undefined)
 assert.equal(run('Boolean(active(0).dash)'),false)
 run('for(let i=0;i<15;i++)tick(last+40)')
 assert.equal(run('fx.length'),1)
 assert.equal(run('active(1).hp'),108)
 run('for(let i=0;i<10;i++)tick(last+40)')
 assert.equal(run('fx.length'),0)
})

test('projectile clashes render without duplicating the resolved attack',async()=>{
 const {context,run}=await renderer()
 context.incoming={kind:'clash',powers:[8,20],skills:['攻击','火花'],winner:1,units:[[{index:1,base:1,hp:118}],[{index:1,base:1,hp:118}]],ally:0,enemy:0}
 run('event(incoming);for(let i=0;i<12;i++)tick(last+40)')
 assert.equal(run('fx.filter(f=>f.clash).length'),1)
 context.incoming={kind:'hit',clash:true,side:1,skill:'火花',units:[[{index:1,base:1,hp:104}],[{index:1,base:1,hp:118}]],ally:0,enemy:0}
 run('event(incoming)');assert.equal(run('fx.length'),1);assert.equal(run('active(0).hp'),104)
 run('for(let i=0;i<24;i++)tick(last+40)');assert.equal(run('fx.length'),0)
})

test('orb collisions emit one particle burst without laser strokes or repeating particles every frame',async()=>{
 const {context,run}=await renderer()
 context.incoming={kind:'clash',powers:[8,20],skills:['攻击','攻击'],winner:1,units:[[{index:1,base:1,hp:118}],[{index:1,base:1,hp:118}]],ally:0,enemy:0}
 run('event(incoming);fx[0].age=.22;drawCalls.length=0;clashEffect(fx[0])')
 assert.equal(run('particles.length'),30)
 assert.equal(run("drawCalls.includes('stroke')"),false)
 run('fx[0].age=.25;clashEffect(fx[0])');assert.equal(run('particles.length'),30)
 run('for(let i=0;i<40;i++)tick(last+40)');assert.equal(run('particles.length'),0)
})

test('a miss produces a sideways dodge, tilt and afterimages while preserving aim and health',async()=>{
 const {context,run}=await renderer()
 const before={x:run('active(1).x'),y:run('active(1).y')}
 context.incoming={kind:'miss',skill:'攻击',side:0,units:[[{index:1,base:1,hp:118}],[{index:1,base:1,hp:118}]],ally:0,enemy:0}
 run('event(incoming)');assert.equal(run('active(1).x'),before.x);assert.equal(run('fx[0].x'),before.x)
 run('tick(40);tick(80)')
 assert.ok(Math.hypot(run('active(1).x')-before.x,run('active(1).y')-before.y)>15)
 assert.ok(Math.abs(run('active(1).lean'))>0);assert.ok(run('trails.length')>0)
 assert.equal(run('active(1).hp'),118);assert.equal(run('active(1).flash'),0)
 run('for(let i=0;i<12;i++)tick(last+40)')
 assert.equal(run('active(1).dodge'),null);assert.equal(run('active(1).lean'),0)
})
test('water-only Pokemon stay in water during evasive motions',async()=>{
 const {context,run}=await renderer()
 run('const fish=data.roster.findIndex(p=>p[0]===129);teams[1]=[make(fish,1)];slots=[0,0];startDodge(active(1),active(0))')
 for(let i=0;i<12;i++){run('tick(last+40)');assert.ok(run('Math.hypot(active(1).x-320,active(1).y-320)')>=260-.01);assert.equal(run('active(1).dodgeHop??0'),0)}
})

test('explicit melee attacks and legacy species moves retain their close-combat effects',async()=>{
 for(const skill of ['啄','拍击','抓','咬住']){
  const {context,run}=await renderer()
  context.incoming={kind:'hit',melee:true,skill,side:0,units:[[{index:1,base:1,hp:118}],[{index:1,base:1,hp:108}]],ally:0,enemy:0}
  run('event(incoming)');assert.equal(run('fx[0].melee'),true);assert.ok(run('active(0).dash'))
  run('fx[0].age=fx[0].travel+.1;drawCalls.length=0;effect(fx[0])')
  assert.ok(run("drawCalls.includes('stroke')||drawCalls.includes('fill')"))
  assert.equal(run('particles.length'),0)
 }
 const {context,run}=await renderer()
 context.incoming={kind:'hit',skill:'啄',side:0,units:[[{index:8,base:8,hp:100}],[{index:1,base:1,hp:108}]],ally:0,enemy:0}
 run("data.melee[8]='啄';event(incoming)");assert.equal(run('fx[0].melee'),true)
})

test('capture sequence hides the Pokemon inside the shaking ball and uses the real result',async()=>{
 for(const caught of [false,true]){
  const {context,run}=await renderer()
  context.incoming={kind:'throw',index:1,ball:'poke-ball',caught};run('event(incoming)')
  assert.equal(run('throwing.stage'),'flight')
  run('for(let i=0;i<18;i++)tick(last+40)');assert.equal(run('throwing.stage'),'absorb');assert.ok(run('active(0).captureScale')<1)
  run('for(let i=0;i<24;i++)tick(last+40)');assert.equal(run('throwing.stage'),'shake');assert.equal(run('active(0).captureScale'),0)
  run('for(let i=0;i<34;i++)tick(last+40)');assert.equal(run('throwing.stage'),caught?'caught':'escape')
  run('for(let i=0;i<35;i++)tick(last+40)')
  if(caught){assert.equal(run('active(0).captureScale'),0);assert.equal(run('throwing.resolved'),true)}
  else{assert.equal(run('throwing'),null);assert.equal(run('active(0).captureScale'),1)}
 }
})

test('normal ranged attacks draw small orbs without laser strokes',async()=>{
 const {context,run}=await renderer()
 context.incoming={kind:'hit',skill:'攻击',side:0,melee:false,units:[[{index:1,base:1,hp:118}],[{index:1,base:1,hp:108}]],ally:0,enemy:0}
 run('event(incoming);fx[0].age=.15;drawCalls.length=0;effect(fx[0])')
 assert.equal(run("drawCalls.includes('stroke')"),false);assert.ok(run("drawCalls.includes('ellipse')"))
})

test('flying Pokemon climb high, dive for melee and stay inside the visible arena',async()=>{
 const {run}=await renderer()
 run('const flier=data.roster.findIndex(p=>p[0]===6);teams[0]=[make(flier)];slots=[0,0];phase="battle";for(let i=0;i<50;i++){clock+=.04;stepFlight(active(0),.04)}')
 assert.ok(run('flightHeight(active(0))')>90)
 assert.ok(run('active(0).y-flightHeight(active(0))-size(active(0))')>=19)
 const before=run('flightHeight(active(0))')
 run('startDash(active(0),active(1));for(let i=0;i<10;i++){clock+=.04;stepFlight(active(0),.04)}')
 assert.ok(run('flightHeight(active(0))')<before)
 run('clock+=1;for(let i=0;i<40;i++){clock+=.04;stepFlight(active(0),.04)}')
 assert.ok(run('flightHeight(active(0))')>90)
 assert.equal(run('flightHeight(active(1))'),0)
})

test('winged species can fly without Flying type, land on the platform and take off again',async()=>{
 const {run}=await renderer()
 for(const dex of [15,49,123,724])assert.ok(run(`flying(make(data.roster.findIndex(p=>p[0]===${dex})))`))
 run('teams[0]=[make(data.roster.findIndex(p=>p[0]===15))];slots=[0,0];phase="battle";clock=2;for(let i=0;i<50;i++)stepFlight(active(0),.04)')
 assert.ok(run('flightHeight(active(0))')>90)
 run('clock=8;for(let i=0;i<50;i++)stepFlight(active(0),.04)')
 assert.equal(run('flightHeight(active(0))'),0)
 run('clock=11;for(let i=0;i<50;i++)stepFlight(active(0),.04)')
 assert.ok(run('flightHeight(active(0))')>90)
 run('active(0).x=560;active(0).y=530;clock=8;for(let i=0;i<50;i++)stepFlight(active(0),.04)')
 assert.ok(run('flightHeight(active(0))')>90)
})

test('land attacks stay planted and use a soft contact shadow directly under the feet',async()=>{
 const {context,run}=await renderer()
 context.incoming={kind:'hit',skill:'火花',melee:false,side:0,units:[[{index:1,base:1,hp:118}],[{index:1,base:1,hp:108}]],ally:0,enemy:0}
 run('event(incoming)');assert.equal(run('active(0).jump'),0)
 run('drawCalls.length=0;groundShadow(active(0),0)');assert.ok(run("drawCalls.includes('createRadialGradient')"));assert.ok(run("drawCalls.includes('ellipse')"))
 run('drawCalls.length=0;active(0).captureScale=0;groundShadow(active(0),0)');assert.equal(run('drawCalls.length'),0)
})
