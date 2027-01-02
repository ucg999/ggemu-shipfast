// The playfield shares the existing fire input. A tap never inserts coins or changes seats.
export function enableTouch({down,up,stop,steer}){
 const clearStick=bindStick(steer)
 const $=q=>document.querySelector(q)
 const stage=$('#stage'),fire=$('[data-k=L]'),body=document.body,rotate=$('#rotate')
 const small=matchMedia('(max-width: 900px), (max-height: 600px), (pointer:coarse)')
 const tall=matchMedia('(orientation:portrait)')
 const fullscreen=()=>document.fullscreenElement||document.webkitFullscreenElement
 let turning=false,portrait=false,pointer=null,guard=0,previous=''
 // Keep the canvas mounted. Only the grid changes when the toolbar folds.
 const main=$('main'),menu=document.createElement('button')
 menu.type='button';menu.id='wideMenu'
 $('footer').append(menu)
 const immersive=!!$('#autoFire')
 let expanded=false,pendingCoin=false,previousCredit=0,ownsWideScreen=false
 function fitCabinet(){
   const root=$('#app iframe')?.contentDocument?.documentElement
   root?.classList.toggle('dcity-wide',immersive&&expanded)
 }
 $('#app').addEventListener('load',fitCabinet,true)
 // Keep two taps as two game inputs. Only the playfield traps drags
 // outside expanded mode, so the lobby and forms can still scroll.
 const block=e=>{
   if(!body.classList.contains('phone')||!e.cancelable)return
   if(expanded||stage.contains(e.target)||e.target.closest?.('.joystick,#autoFire,#wideMenu'))e.preventDefault()
 }
 for(const name of ['touchmove','gesturestart','gesturechange','dblclick']){
   main.addEventListener(name,block,{passive:false})
 }
 async function fullOnGesture(){
   if(!body.classList.contains('playwide')||fullscreen()||window!==parent||!document.fullscreenEnabled)return
   try{
     await document.documentElement.requestFullscreen({navigationUI:'hide'})
     ownsWideScreen=true
     if(!body.classList.contains('playwide'))exitWideScreen()
   }catch{/* Keep the visual-viewport layout when fullscreen is unavailable. */}
 }
 function showLarge(on){
   if(expanded!==on){reset();expanded=on}
   main.classList.toggle('large-view',on)
   fitCabinet()
   menu.textContent=on?(immersive?'还原':'菜单'):'放大'
   menu.setAttribute('aria-label',on?(immersive?'还原到竖屏':'还原操作面板'):'全屏游戏')
   menu.setAttribute('aria-controls','stage')
   menu.setAttribute('aria-expanded',String(!on))
 }
 menu.onclick=()=>{
   if(!expanded){showLarge(true);void fullOnGesture();return}
   if(immersive){restorePortrait();return}
   showLarge(false)
 }
 $('#deposit').addEventListener('click',()=>{pendingCoin=true;if(immersive)void fullOnGesture()})
 function updateCredit(){
   const credit=Number($('#credit').textContent)||0
   if(credit>previousCredit&&(pendingCoin||previousCredit===0)&&$('#result').hidden){
     if(body.classList.contains('playwide')&&credit>=Number($('#power').value))showLarge(true)
     pendingCoin=false
   }
   if(!credit&&previousCredit>0)showLarge(false)
   previousCredit=credit
 }
 new MutationObserver(updateCredit).observe($('#credit'),{childList:true,characterData:true,subtree:true})
 function release(cancel=false){
   if(pointer===null)return
   const id=pointer;pointer=null
   stage.classList.remove('firing')
   if(stage.hasPointerCapture(id))stage.releasePointerCapture(id)
   if(cancel){clearStick();stop()}
   else up()
 }
 function reset(){
   clearStick()
   if(pointer!==null)release(true)
   else stop()
   guard=performance.now()+220
 }
 function layout(){
   // A manual override lasts only until the viewport catches up. Changes in
   // browser toolbar height must not undo the player's choice.
   if(immersive){
     if(tall.matches)portrait=false
     else turning=false
   }
   const phone=small.matches||turning
   const wide=phone&&!portrait&&(turning||!tall.matches)
   const fallback=turning&&tall.matches
   const sideways=phone&&portrait&&!tall.matches
   const angle=screen.orientation?.angle??window.orientation??90
   const reverse=sideways&&(angle===270||angle===-90)
   const key=[phone,wide,fallback,sideways,reverse].join(':')
   if(key!==previous){if(previous)reset();previous=key}
   body.classList.toggle('phone',phone)
   const entering=wide&&!body.classList.contains('playwide')
   body.classList.toggle('playwide',wide)
   body.classList.toggle('portrait-view',sideways)
   body.classList.toggle('portrait-reverse',reverse)
   body.classList.toggle('turned',fallback)
   if(!wide||entering)showLarge(wide&&Number($('#credit').textContent)>=Number($('#power').value)&&$('#result').hidden)
   if(!wide&&ownsWideScreen)exitWideScreen()
   rotate.textContent=immersive?(wide?'竖屏':'横屏'):turning?'还原':tall.matches?'横屏':'全屏'
   rotate.setAttribute('aria-label',rotate.textContent)
   rotate.setAttribute('aria-pressed',String(immersive?wide:turning))
   rotate.hidden=!phone||(!immersive&&!turning&&!tall.matches&&(!document.fullscreenEnabled||window!==parent))
 }
 function exitWideScreen(){
   ownsWideScreen=false
   if(fullscreen())void document.exitFullscreen?.().catch(()=>{})
 }
 function restorePortrait(){
   turning=false
   portrait=!tall.matches
   layout()
 }
 rotate.onclick=()=>{
   if(immersive&&body.classList.contains('playwide')){restorePortrait();return}
   if(!immersive&&turning){
     turning=false
     if(ownsWideScreen)exitWideScreen()
     layout();return
   }
   portrait=false
   turning=tall.matches
   layout()
   void fullOnGesture()
 }
 function fullscreenChanged(){
   if(!fullscreen()&&ownsWideScreen){
     ownsWideScreen=false
     turning=false
     showLarge(false)
   }
   layout()
 }
 document.addEventListener('fullscreenchange',fullscreenChanged)
 document.addEventListener('webkitfullscreenchange',fullscreenChanged)
 window.addEventListener('resize',layout)
 tall.addEventListener('change',layout)
 small.addEventListener('change',layout)
 screen.orientation?.addEventListener?.('change',layout)
 window.addEventListener('orientationchange',()=>{reset();requestAnimationFrame(layout)})
 window.addEventListener('blur',()=>release(true))
 document.addEventListener('visibilitychange',()=>{if(document.hidden)release(true)})
 stage.addEventListener('pointerdown',e=>{
   if(e.button!==0||(!small.matches&&!turning&&e.pointerType!=='touch')||pointer!==null||performance.now()<guard)return
   if(immersive&&expanded&&e.target===stage&&fire.disabled&&$('#splash').hidden&&$('#result').hidden&&!$('#deposit').disabled){
     showLarge(false);return
   }
   if(e.target!==stage||document.hidden||fire.disabled||!$('#splash').hidden||!$('#result').hidden)return
   e.preventDefault()
   pointer=e.pointerId
   stage.setPointerCapture(pointer)
   stage.classList.add('firing')
   down()
 })
 for(const event of ['pointerup','pointercancel','lostpointercapture']){
   stage.addEventListener(event,e=>{if(e.pointerId===pointer)release(event!=='pointerup')})
 }
 stage.addEventListener('contextmenu',e=>{if(small.matches||turning)e.preventDefault()})
 function sync(){
   const armed=!fire.disabled&&$('#splash').hidden&&$('#result').hidden
   stage.classList.toggle('armed',armed)
   if(!armed)release(true)
   if(expanded&&!$('#result').hidden)showLarge(false)
   if(expanded&&immersive&&fire.disabled&&!$('#refund').disabled&&Number($('#credit').textContent)<Number($('#power').value))showLarge(false)
 }
 const observe=new MutationObserver(sync)
 for(const node of [fire,$('#splash'),$('#result')])observe.observe(node,{attributes:true,attributeFilter:['hidden','disabled']})
 const message=$('#msg')
 const compact=()=>{
   const value=message.textContent
   const low=Number($('#credit').textContent)<Number($('#power').value)
   const short=(low&&/^(已加 |已到账 |每发消耗|长按发炮|余分不足)/.test(value))?'分数不足，降炮值或加币':
    value.startsWith('选择面额')?'选面额后投币':value.startsWith('已加 ')||value.startsWith('已到账 ')||value.startsWith('长按发炮')?'点画面发炮 · 长按连发':
    value.startsWith('每发消耗')?'每发 '+$('#power').value+' 分':value.startsWith('本机启动')?'载入中 · 不扣币':
    value.startsWith('已切换武器')?'武器已切换':value.startsWith('正在核对')?'核对中…':''
   if(short!==message.dataset.short)message.dataset.short=short
 }
 const shortMessage=new MutationObserver(compact)
 for(const node of [message,$('#credit')])shortMessage.observe(node,{childList:true,characterData:true,subtree:true})
 const trial=$('#trial')
 function shortStatus(){
   const value=trial.textContent
   const label={'本地测试 · 不限局数':'试玩','本机同屏或双窗口':'本机','同一局域网加入':'局域网','等待连接':'连接中','座位和余分已保留':'已留座'}[value]
   const net=value.match(/往返 (\d+) ms/)
   const short=label||(net?net[1]+' ms':'')
   if(trial.dataset.short!==short)trial.dataset.short=short
 }
 new MutationObserver(shortStatus).observe(trial,{childList:true,characterData:true,subtree:true})
 showLarge(false);shortStatus();sync();compact();layout()
}

// Each drag owns just one pointer. A second finger can continue firing.
function bindStick(steer){
 const pad=document.querySelector('.joystick')
 const buttons=Object.fromEntries([...pad.querySelectorAll('[data-k]')].map(b=>[b.dataset.k,b]))
 const codes={ArrowLeft:'A',ArrowRight:'D',ArrowUp:'W',ArrowDown:'S',KeyA:'A',KeyD:'D',KeyW:'W'}
 if(document.body.classList.contains('ylwq')){delete codes.ArrowUp;delete codes.ArrowDown;delete codes.KeyW}
 const vectors={A:[-1,0],D:[1,0],W:[0,-1],S:[0,1]}
 let pointer=null,current='',key='',pulse=0
 function point(k,x=0,y=0){
   const scale=21/Math.max(1,Math.hypot(x,y))
   pad.style.setProperty('--dx',x*scale+'%')
   pad.style.setProperty('--dy',y*scale+'%')
   if(k===current)return
   if(current){
     buttons[current].classList.remove('down')
     steer(current,false)
   }
   current=k
   if(k){
     buttons[k].classList.add('down')
     steer(k,true)
   }
 }
 function clear(){
   const id=pointer
   pointer=null;key=''
   clearTimeout(pulse)
   pad.classList.remove('held')
   point('')
   if(id!==null&&pad.hasPointerCapture(id))pad.releasePointerCapture(id)
 }
 function move(e){
   if(e.pointerId!==pointer)return
   const r=pad.getBoundingClientRect()
   let x=2*(e.clientX-r.left)/r.width-1,y=2*(e.clientY-r.top)/r.height-1
   const view=document.body.classList
   if(view.contains('turned')||view.contains('portrait-reverse'))[x,y]=[y,-x]
   else if(view.contains('portrait-view'))[x,y]=[-y,x]
   if(view.contains('ylwq'))y=0
   const radius=Math.hypot(x,y)
   if(radius<(current ? .16 : .24)){point('');return}
   // Keep the chosen axis steady when the thumb wobbles near a diagonal.
   const bias=(current==='A'||current==='D') ? .14 : current ? -.14 : 0
   point(Math.abs(x)+bias*radius>Math.abs(y)?(x<0?'A':'D'):(y<0?'W':'S'),x,y)
 }
 pad.addEventListener('pointerdown',e=>{
   if(e.button!==0||pointer!==null||buttons.A.disabled||document.hidden)return
   e.preventDefault()
   clear()
   pointer=e.pointerId
   pad.setPointerCapture(pointer)
   pad.classList.add('held')
   move(e)
 })
 pad.addEventListener('pointermove',move)
 for(const event of ['pointerup','pointercancel','lostpointercapture']){
   pad.addEventListener(event,e=>{if(e.pointerId===pointer)clear()})
 }
 pad.addEventListener('contextmenu',e=>e.preventDefault())
 window.addEventListener('keydown',e=>{
   const k=codes[e.code]
   if(!k||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('dialog,select,input,textarea,[contenteditable]'))return
   if(buttons[k].disabled||document.hidden)return
   e.preventDefault()
   if(e.repeat||pointer!==null)return
   clearTimeout(pulse)
   key=e.code;point(k,...vectors[k])
 })
 window.addEventListener('keyup',e=>{if(key&&key===e.code)clear()})
 for(const [k,b] of Object.entries(buttons))b.onclick=e=>{
   if(e.detail||pointer!==null||key||b.disabled)return
   clearTimeout(pulse)
   point(k,...vectors[k])
   pulse=setTimeout(clear,160)
 }
 window.addEventListener('blur',clear)
 window.addEventListener('pagehide',clear)
 window.addEventListener('resize',clear)
 window.visualViewport?.addEventListener('resize',clear)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()})
 new MutationObserver(()=>{
   if(buttons.A.disabled&&(pointer!==null||current))clear()
 }).observe(buttons.A,{attributes:true,attributeFilter:['disabled']})
 return clear
}


// The layout viewport can include browser chrome. Fit the visible rectangle
// on toolbar transitions as well as on device rotation and fullscreen changes.
export function watchViewport(){
 const view=window.visualViewport,root=document.documentElement
 let raf=0,last=''
 function measure(){
   raf=0
   // Let the browser handle pinch zoom without scaling the page twice.
   if(view&&Math.abs(view.scale-1)>.02)return
   const width=Math.floor(Math.min(view?.width||innerWidth,innerWidth))
   const height=Math.floor(Math.min(view?.height||innerHeight,innerHeight))
   if(width<1||height<1)return
   const x=Math.max(0,Math.ceil(view?.offsetLeft||0)),y=Math.max(0,Math.ceil(view?.offsetTop||0))
   const rect=[width,height,x,y].join('/')
   if(rect===last)return
   last=rect
   root.style.setProperty('--visible-w',width+'px')
   root.style.setProperty('--visible-h',height+'px')
   root.style.setProperty('--visible-x',x+'px')
   root.style.setProperty('--visible-y',y+'px')
   root.classList.toggle('compact-lobby',width>height&&height<=405&&width>=510)
 }
 function schedule(){if(!raf)raf=requestAnimationFrame(measure)}
 view?.addEventListener('resize',schedule)
 view?.addEventListener('scroll',schedule)
 window.addEventListener('resize',schedule)
 window.addEventListener('orientationchange',schedule)
 window.addEventListener('pageshow',schedule)
 document.addEventListener('fullscreenchange',schedule)
 document.addEventListener('webkitfullscreenchange',schedule)
 measure()
}
