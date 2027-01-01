// Only the emulator and this tab's short arcade effects are routed here.
// Keep the OS volume and the browser's own mute setting untouched.
const button=document.createElement('button')
button.id='sound';button.type='button'
button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path class="waves" d="M16 9q3 3 0 6M19 6q6 6 0 12"/><path class="cross" d="m16 9 6 6m0-6-6 6"/></svg>'
document.querySelector('#stage').append(button)
const hooked=new WeakSet(),samples=new Float32Array(4096)
let muted=false,native,fx,entered=false,lastAI=-Infinity
try{muted=localStorage.getItem('dcity-muted')==='1'}catch{}
function audible(){return !muted&&entered&&!document.hidden}
function gain(channel){
 if(!channel||channel.ctx.state==='closed')return
 const {ctx,out}=channel
 out.gain.setTargetAtTime(audible()?1:0,ctx.currentTime,.009)
}
function channel(ctx){
 const meter=ctx.createAnalyser(),out=ctx.createGain()
 meter.fftSize=samples.length
 out.gain.value=audible()?1:0
 meter.connect(out);out.connect(ctx.destination)
 ctx.addEventListener('statechange',show)
 return {ctx,meter,out,peak:-Infinity}
}
function ready(c){return c?.ctx.state==='running'}
function show(){
 const on=!muted&&(ready(native)||ready(fx))
 const recent=performance.now()-Math.max(native?.peak??-Infinity,fx?.peak??-Infinity)<850
 const state=muted?'已静音':!on?'点击开启声音':recent?'播放中':native?.peak>0?'原声已开启':'音效已开启'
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
}
function detect(){
 const m=document.querySelector('#app iframe')?.contentWindow?.Module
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
   if(!fx&&Audio)fx=channel(new Audio({latencyHint:'interactive'}))
   for(const c of [native,fx]){
     if(!c)continue
     if(!ready(c)&&c.ctx.state!=='closed')void c.ctx.resume().catch(show)
     gain(c)
   }
 }catch{/* Leave the game usable on browsers without Web Audio. */}
 show()
}
// Short, non-musical effects. No downloads and no dependency on the VM clock.
function effect(kind,power=10){
 if(!audible()||!fx||native?.peak>0&&ready(native))return
 const {ctx,meter}=fx,t=ctx.currentTime
 if(ctx.state==='closed')return
 function hit(start,end,level,length,delay=0,type='sine'){
   const source=ctx.createOscillator(),amp=ctx.createGain(),a=t+delay
   source.type=type
   source.frequency.setValueAtTime(start,a)
   source.frequency.exponentialRampToValueAtTime(end,a+length)
   amp.gain.setValueAtTime(.0001,a)
   amp.gain.linearRampToValueAtTime(level,a+.004)
   amp.gain.exponentialRampToValueAtTime(.0001,a+length)
   source.connect(amp);amp.connect(meter)
   source.start(a);source.stop(a+length+.01)
 }
 switch(kind){
   case 'fire':{
     const scale=1-Math.log10(Math.max(1,power))*.09
     hit(460*scale,65,.26,.22,0,'triangle')
     hit(1660*scale,270,.09,.10)
     break
   }
   case 'bot':
     if(performance.now()-lastAI<280)return
     lastAI=performance.now()
     hit(340,80,.052,.15,0,'triangle');break
   case 'power':hit(730,410,.1,.07);break
   case 'weapon':hit(390,1520,.13,.155,0,'triangle');hit(910,270,.10,.14,.10);break
   case 'win':hit(1280,1830,.14,.21);hit(2510,2640,.055,.28,.03);break
   case 'return':hit(1630,860,.135,.25);hit(2310,1700,.06,.24,.055);break
   case 'coin':hit(1520,1500,.18,.34);hit(3240,3080,.07,.24);hit(2150,2100,.13,.29,.073);break
   default:hit(720,1290,.15,.22);hit(1660,1740,.055,.22,.02)
 }
}
button.onclick=e=>{
 e.stopPropagation()
 muted=!muted&&(ready(native)||ready(fx))
 try{localStorage.setItem('dcity-muted',muted?'1':'0')}catch{}
 if(!muted){unlock();effect('check')}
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
 window.cabinet.effect=(kind,power)=>{try{effect(kind,power)}catch{/* Sound never interrupts a wallet transaction. */}}
 unlock()
 window.cabinet.effect('check')
}
