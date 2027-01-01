// Only the emulator and this tab's short arcade effects are routed here.
// Keep the OS volume and the browser's own mute setting untouched.
const button=document.createElement('button')
button.id='sound';button.type='button'
button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path class="waves" d="M16 9q3 3 0 6M19 6q6 6 0 12"/><path class="cross" d="m16 9 6 6m0-6-6 6"/></svg>'
document.querySelector('#stage').append(button)
const hooked=new WeakSet(),samples=new Float32Array(4096)
let muted=false,native,fx,entered=false,lastAI=-Infinity,lastFire=-Infinity,lastWin=-Infinity
try{muted=localStorage.getItem('dcity-muted')==='1'}catch{}
function audible(){return !muted&&entered&&!document.hidden}
function gain(channel){
 if(!channel||channel.ctx.state==='closed')return
 const {ctx,out}=channel
 out.gain.setTargetAtTime(audible()?1:0,ctx.currentTime,.009)
}
function channel(ctx,effects=false){
 const meter=ctx.createAnalyser(),out=ctx.createGain()
 meter.fftSize=samples.length
 out.gain.value=audible()?1:0
 let bus=meter,noise
 if(effects){
   // Short broadband transients survive small phone speakers. Share a single
   // noise buffer and limit the mix when several seats fire together.
   bus=ctx.createDynamicsCompressor()
   bus.threshold.value=-13;bus.knee.value=8;bus.ratio.value=5
   bus.attack.value=.003;bus.release.value=.11
   bus.connect(meter)
   noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.4),ctx.sampleRate)
   const data=noise.getChannelData(0)
   let seed=15731
   for(let i=0;i<data.length;i++){
     seed=(seed*16807)%2147483647
     data[i]=seed/1073741824-1
   }
 }
 if(effects)meter.connect(out)
 else{
   // Multiple simultaneous cabinet voices can exceed full scale.
   const trim=ctx.createGain(),limit=ctx.createWaveShaper()
   trim.gain.value=.22
   limit.curve=Float32Array.from({length:2049},(_,i)=>.94*Math.tanh(3*(i/1024-1)))
   meter.connect(trim);trim.connect(limit);limit.connect(out)
 }
 out.connect(ctx.destination)
 ctx.addEventListener('statechange',show)
 return {ctx,meter,out,bus,noise,peak:-Infinity}
}
function ready(c){return c?.ctx.state==='running'}
function hasOriginal(){return ready(native)&&performance.now()-native.peak<1600}
function show(){
 const on=!muted&&(ready(native)||ready(fx))
 const recent=performance.now()-Math.max(native?.peak??-Infinity,fx?.peak??-Infinity)<850
 const state=muted?'已静音':!on?'点击开启声音':hasOriginal()?'原声播放中':recent?'播放中':'音效已开启'
 if(button.dataset.state===state)return
 button.dataset.state=state
 button.title=state+(on?' · 点击静音':muted?' · 点击开启声音':'')
 button.setAttribute('aria-label',button.title)
 button.setAttribute('aria-pressed',String(on))
 button.classList.toggle('off',!on)
 button.classList.toggle('playing',on&&recent)
}
function attach(node){
 if(!node||hooked.has(node)||node.context.state==='closed')return
 if(native?.ctx!==node.context)native=channel(node.context)
 try{node.disconnect(node.context.destination)}catch{}
 node.connect(native.meter)
 hooked.add(node)
 if(audible()&&!ready(native))void native.ctx.resume().catch(show)
}
// The cabinet exposes seat awards and visible sprites, not individual kills.
// Require a stable change in crowd size and match losses to a nearby award.
function monsterCues(){
 let previous=0,prior=0,at=-Infinity,size=160,lostSize=160
 let reward=-Infinity,loss=-Infinity,voice=-Infinity,arrival=-Infinity
 return function(arena,now,won=false){
   if(won){reward=now;return}
   if(!arena||arena.at===at)return
   if(arena.at-at>800){previous=prior=0;loss=reward=-Infinity}
   at=arena.at
   const n=arena.targets.length
   const count=Math.max(Math.min(previous,prior),Math.min(Math.max(previous,prior),n))
   prior=n
   const grew=count>previous
   if(count<previous){loss=now;lostSize=size}
   previous=count
   if(n)size=arena.targets[n-1].size||160
   if(now-voice<950)return
   if(now-loss<1600&&now-reward<1600){
     reward=loss=-Infinity
     voice=now
     return ['defeat',lostSize]
   }
   if(grew&&now-arrival>3900&&now-reward>500){
     arrival=voice=now
     return ['spawn',size]
   }
 }
}
const monsterCue=monsterCues()
function detect(){
 const frame=document.querySelector('#app iframe')?.contentWindow
 const m=frame?.Module
 if(audible()&&frame?.demonEnableAudio){
   try{frame.demonEnableAudio()}catch{/* Keep the fallback available. */}
 }
 if(audible()&&!hasOriginal()&&ready(fx)&&Number(document.querySelector('#credit')?.textContent)>0){
   const cue=monsterCue(frame?.demonArena?.(),performance.now())
   if(cue)window.cabinet?.effect?.(...cue)
 }
 const audio=m?.boxedwineAudio
 if(audio&&!audio.failed)for(const device of audio.devices.values())attach(device.node)
 else attach(m?.SDL2?.audio?.scriptProcessorNode)
 if(!document.hidden)for(const c of [native,fx]){
   if(!ready(c))continue
   c.meter.getFloatTimeDomainData(samples)
   if(samples.some(v=>Math.abs(v)>.0005))c.peak=performance.now()
 }
 show()
}
function unlock(){
 if(muted||document.hidden)return
 try{
   const Audio=window.AudioContext||window.webkitAudioContext
   if((!fx||fx.ctx.state==='closed')&&Audio)fx=channel(new Audio({latencyHint:'interactive'}),true)
   for(const c of [native,fx]){
     if(!c)continue
     if(!ready(c)&&c.ctx.state!=='closed')void c.ctx.resume().catch(show)
     gain(c)
   }
 }catch{/* Leave the game usable on browsers without Web Audio. */}
 show()
}
// Short, non-musical effects. No downloads and no dependency on the VM clock.
function effect(kind,power=10,weapon=0){
 if(!audible()||!fx)return
 const {ctx,bus,noise}=fx,now=performance.now(),t=ctx.currentTime
 if(ctx.state==='closed')return
 // Original music and effects share one stereo stream. Never double
 // them with synthetic shots. A silent or missing device can fall back.
 if(hasOriginal())return
 function envelope(start,level,length){
   const amp=ctx.createGain(),a=t+start
   amp.gain.setValueAtTime(0,a)
   amp.gain.linearRampToValueAtTime(level,a+.003)
   amp.gain.exponentialRampToValueAtTime(.0001,a+length)
   amp.connect(bus)
   return amp
 }
 function hit(start,end,level,length,delay=0,type='sine'){
   const source=ctx.createOscillator(),a=t+delay
   source.type=type
   source.frequency.setValueAtTime(start,a)
   source.frequency.exponentialRampToValueAtTime(end,a+length)
   source.connect(envelope(delay,level,length))
   source.start(a);source.stop(a+length+.005)
 }
 function burst(hz,level,length,delay=0){
   const source=ctx.createBufferSource(),band=ctx.createBiquadFilter()
   source.buffer=noise
   band.type='bandpass';band.Q.value=.68
   band.frequency.setValueAtTime(hz,t+delay)
   band.frequency.exponentialRampToValueAtTime(hz*.31,t+delay+length)
   source.connect(band);band.connect(envelope(delay,level,length))
   source.start(t+delay);source.stop(t+delay+length)
 }
 switch(kind){
   case 'botwin':monsterCue(null,now,true);break
   case 'spawn':
   case 'defeat':{
     const falling=kind==='defeat',heavy=power>=165
     const length=falling?.43:heavy?.69:.53
     const pitch=(heavy?96:167)*(falling?1.6:1)
     const mouth=ctx.createBiquadFilter(),amp=ctx.createGain()
     mouth.type='bandpass';mouth.Q.value=1.7
     mouth.frequency.setValueAtTime(falling?1650:550,t)
     mouth.frequency.linearRampToValueAtTime(heavy?730:1280,t+length*.34)
     mouth.frequency.exponentialRampToValueAtTime(falling?310:610,t+length)
     amp.gain.setValueAtTime(0,t)
     amp.gain.linearRampToValueAtTime(.45,t+.035)
     amp.gain.linearRampToValueAtTime(.34,t+length*.59)
     amp.gain.exponentialRampToValueAtTime(.0001,t+length)
     mouth.connect(amp);amp.connect(bus)
     // Two rough vocal folds through a changing formant, with a breath attack.
     for(const ratio of [1,.942]){
       const o=ctx.createOscillator()
       o.type='sawtooth'
       for(let i=0;i<=32;i++){
         const x=i/32
         const contour=falling?1.2-.96*x:.72+.52*Math.sin(4*x)
         const rasp=1+.093*Math.sin(i*2.13)+.057*Math.sin(i*5.43)
         o.frequency.linearRampToValueAtTime(pitch*ratio*contour*rasp,t+x*length)
       }
       o.connect(mouth);o.start(t);o.stop(t+length)
     }
     burst(falling?3300:1800,.30,.31)
     break
   }
   case 'trigger':
   case 'fire':{
     // A confirmed meter update can arrive well after the press. Use it
     // to fill sustained fire only, without doubling the attack on a tap.
     if(now-lastFire<(kind==='trigger'?82:330))return
     lastFire=now
     const scale=1-Math.log10(Math.max(1,power))*.095
     const fast=weapon===1
     burst(fast?4300:2550,.48,.085)
     hit((fast?930:510)*scale,fast?156:87,.4,.19,0,'triangle')
     hit(230*scale,60,.37,.24)
     hit((fast?2700:1590)*scale,fast?670:315,.135,.095,.004)
     break
   }
   case 'bot':
     if(now-lastAI<210||now-lastFire<65)return
     lastAI=now
     burst(1850,.16,.07)
     hit(440,97,.14,.15,0,'triangle');break
   case 'auto':burst(3200,.19,.06);hit(1020,580,.14,.08);break
   case 'power':hit(830,340,.21,.09);burst(3500,.24,.055);break
   case 'weapon':
     burst(4100,.35,.12);burst(2000,.43,.12,.09)
     hit(390,1520,.26,.155,0,'triangle');hit(910,240,.20,.17,.10);break
   case 'win':{
     monsterCue(null,now,true)
     if(now-lastWin<90)return
     lastWin=now
     burst(1650,.58,.18)
     hit(315,57,.35,.28,0,'triangle')
     const rings=power>=100?3:2
     for(let i=0;i<rings;i++){
       const d=.045+i*.069
       hit(1710+i*95,1640+i*95,.23,.32,d)
       hit(2950+i*212,2900+i*212,.095,.18,d)
     }
     break
   }
   case 'return':
     for(let i=0;i<4;i++){
       burst(3200,.26,.09,i*.066)
       hit(1850-i*107,1460-i*107,.22,.22,i*.066)
     }
     break
   case 'coin':
     burst(3800,.35,.08);hit(1520,1500,.29,.36);hit(3240,3080,.12,.24)
     hit(2150,2100,.24,.33,.073);hit(470,160,.22,.14,.12,'triangle');break
   default:hit(720,1290,.21,.22);hit(1660,1740,.09,.22,.02)
 }
}
button.onclick=e=>{
 e.stopPropagation()
 muted=!muted&&(ready(native)||ready(fx))
 try{localStorage.setItem('dcity-muted',muted?'1':'0')}catch{}
 if(!muted){unlock();window.cabinet?.effect?.('check')}
 gain(native);gain(fx);show()
}
for(const type of ['pointerdown','touchend','keydown','click']){
 window.addEventListener(type,e=>{
   if(!button.contains(e.target)&&!e.repeat&&(entered||e.target.closest?.('#enter')))unlock()
 },{capture:true,passive:true})
}
document.addEventListener('visibilitychange',()=>{
 gain(native);gain(fx)
 if(entered&&!document.hidden)unlock()
})
window.addEventListener('pagehide',()=>{entered=false;gain(native);gain(fx)})
setInterval(detect,100)
show()
export function enterAudio(){
 entered=true
 window.cabinet.effect=(kind,power,weapon)=>{try{effect(kind,power,weapon)}catch{/* Sound never interrupts a wallet transaction. */}}
 unlock()
 window.cabinet.effect('check')
}
