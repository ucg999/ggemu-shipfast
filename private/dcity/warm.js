// One empty local cabinet may start behind the seat picker. No wallet or room is
// opened here. The live iframe stays in #app: moving it would restart the VM.
export function lobbyBoot({canStart}){
 const fishing=location.pathname.startsWith('/api/ylwq/'),game=fishing?'ylwq':'dcity'
 const main=document.querySelector('main'),app=main.querySelector('#app')
 const note=document.querySelector('#warmStatus')
 let item=null,claimed=false,attempted=false,delay
 function label(text){if(note&&note.textContent!==text)note.textContent=text}
 function source(){
   if(fishing)return 'engine/boxedwine.html?root=wine-core.zip&app=fish.zip&p=YLWQ.exe&auto=true&audioFreq=22050&rootBase=../data/&appBase=../data/&storage=memory&resolution=1440x900&wine-override=dcity'
   const wine=sessionStorage.getItem('dcity-compat')==='1'?'nomono':'dcity'
   return 'engine/boxedwine.html?root=wine-core.zip&app=dcity.zip&p=MadDemonCity_dcity.exe&auto=true&audioFreq=22050&wine-override='+wine+'&rootBase=../data/&appBase=../data/&storage=memory&resolution=1280x800'
 }
 function create(){
   const f=document.createElement('iframe')
   f.tabIndex=-1;f.inert=true;f.title=fishing?'鱼乐无穷99炮原版画面':'疯狂魔鬼城原版画面'
   f.src=source()
   app.append(f)
   return f
 }
 function cleanup(){
   if(!item)return
   clearInterval(item.poll);clearTimeout(item.expire);item.unlock?.()
   main.classList.remove('warming')
   main.inert=false
   item=null
 }
 function discard(){
   item?.f.remove();cleanup();label('')
 }
 function preview(){
   const info=item
   if(!info||claimed||document.hidden)return
   try{
     const w=info.f.contentWindow,b=w.boot
     if(b?.error){discard();return}
     const state=w.demonState?.()
     if(!state?.hud||!b?.complete){
       label(b?.total&&!b.complete?'准备资源 '+Math.floor(100*b.received/b.total)+'%':b?.phase?b.phase+'…':state?'载入画面…':'启动机台…')
       return
     }
     if(state.seats.some(Boolean)){discard();return}
     if(w.demonPause()){
       clearInterval(info.poll)
       info.paused=true
       label('机台已就绪')
       clearTimeout(info.expire)
       info.expire=setTimeout(discard,120000)
     }
   }catch{discard()}
 }
 function allowed(){
   return !attempted&&!claimed&&!document.hidden&&canStart()&&window===parent&&
     location.pathname==='/api/'+game+'/index.html'&&
     !navigator.connection?.saveData&&(!navigator.deviceMemory||navigator.deviceMemory>=4)&&navigator.locks
 }
 function schedule(){
   if(claimed)return
   clearTimeout(delay)
   if(item&&(!canStart()||item.f.getAttribute('src')!==source())){
     discard();attempted=false
   }
   if(!allowed()||fishing&&location.hash==='#offline')return
   delay=setTimeout(async()=>{
     if(!allowed())return
     try{
       const locks=await navigator.locks.query()
       if(!allowed()||locks.held.some(l=>l.name===game+'-session'))return
       await navigator.locks.request(game+'-preview',{ifAvailable:true},lock=>{
         if(!lock||!allowed())return
         attempted=true
         main.inert=true;main.classList.add('warming')
         const f=create()
         item={f,paused:false,poll:setInterval(preview,260),expire:setTimeout(discard,180000)}
         preview()
         if(item)return new Promise(resolve=>{item.unlock=resolve})
       })
     }catch{discard()}
   },80)
 }
 function hidden(){if(!document.hidden)schedule()}
 function leave(){if(!claimed)discard()}
 document.addEventListener('visibilitychange',hidden)
 window.addEventListener('pagehide',leave)
 function claim(joining){
   claimed=true;clearTimeout(delay)
   document.removeEventListener('visibilitychange',hidden)
   window.removeEventListener('pagehide',leave)
   if(joining||item?.f.getAttribute('src')!==source())discard()
   const current=item
   cleanup()
   let used=false
   return {
     cancel(){if(!used)current?.f.remove()},
     async mount(){
       if(used)throw Error('机台已启动')
       used=true
       if(current){
         const w=current.f.contentWindow
         try{
           if(!w.boot?.error&&(!current.paused||await w.demonResume())){
             const state=w.demonState?.()
             if(!current.paused||state?.hud&&state.seats.every(v=>v===0))return current.f
           }
         }catch{}
         current.f.remove()
       }
       return create()
     }
   }
 }
 return {schedule,claim}
}
