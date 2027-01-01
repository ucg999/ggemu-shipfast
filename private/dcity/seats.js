// Only used in a new two-seat demo cabinet, before any deposit.
const wait=ms=>new Promise(done=>setTimeout(done,ms))
// The lobby and the room may meet midway through calibration. Never inject
// two sets of key probes into the same cabinet.
const checks=new WeakMap()
export function preparePair(w,progress=()=>{}){
 let check=checks.get(w)
 if(!check){
   check={progress}
   checks.set(w,check)
   check.ready=calibrate(w,n=>check.progress(n))
 }else check.progress=progress
 return check.ready
}
async function calibrate(w,progress){
 const key=(k,d)=>k===' '?w.Module._boxedwineEmscriptenKey(44,32,+d):w.demonInput(k,d)
 const tap=async k=>{key(k,true);await wait(180);key(k,false);await wait(200)}
 const scan=async()=>{
   const keys=['A','D','L'],remaining=[]
   for(const k of keys)key(k,true)
   await wait(150)
   const r=w.HEAPU32
   // The cabinet maintains separate button banks and a shared keyboard mirror.
   for(let j=0;j<r.length-2;j++){
     if((r[j]>>>8)===0x101 && (r[j+1]&0xffffff)===0x100)remaining.push(j*4+1)
   }
   let list=remaining
   for(const [i,k] of keys.entries()){
     key(k,false)
     const end=performance.now()+300
     // Observe the actual release instead of sleeping through all four seats.
     // Keep candidates only after every independent key transition.
     do{
       await wait(35)
       const u=w.HEAPU8
       if(list.every(j=>!u[j+[0,1,4][i]]))break
     }while(performance.now()<end)
     const u=w.HEAPU8
     list=list.filter(j=>!u[j+[0,1,4][i]]&&(i===2||u[j+4]))
   }
   return list
 }
 if(w.demonState().seats.some(Boolean))throw Error('请使用空机进入')
 await w.demonSetup()
 const focus=await w.demonSelector()
 const guns=[],banks=[],all=[],mappings=[]
 const r=w.HEAPU32
 for(let j=r.indexOf(0x42040000,5);j>=5;j=r.indexOf(0x42040000,j+1))if(!r[j-1]&&!r[j+1]&&r[j-2]===10&&r[j-5]<2&&r[j-3]===r[j-5])guns.push(j-5)
 for(let n=0;n<4;n++){
   focus(n)
   let group=await scan()
   if(!group.length){await wait(180);group=await scan()}
   all.push(group)
   // K changes the empty seat's power. Confirm it, then restore the default.
   key('K',true)
   let sel=[]
   try{
     const end=performance.now()+450
     do{
       await wait(35)
       sel=guns.filter(i=>w.HEAPU32[i+3]>0&&w.HEAPU32[i+3]!==10&&w.HEAPU32[i+3]<=1000)
     }while(!sel.length&&performance.now()<end)
   }finally{key('K',false)}
   await wait(95)
   if(sel.length!==1)throw Error('未确认 '+(n+1)+'P 炮台，请重新进入')
   mappings.push(sel[0]);w.HEAPU32[sel[0]+3]=10
   progress(n+1)
 }
 for(const group of all){
   const unique=group.filter(i=>all.filter(g=>g.includes(i)).length===1)
   if(unique.length!==1)throw Error('未确认独立按键，请重新进入')
   banks.push(unique[0])
 }
 if(new Set(mappings).size!==4)throw Error('未确认四个座位')
 focus(0)
 function settings(n){
   const r=w.HEAPU32,g=mappings[n]
   if(r[g+3]<1||r[g+3]>1000||r[g]>4)throw Error('炮台异常')
   return {power:r[g+3],weapon:r[g]}
 }
 return {
   settings,
   set(n,v){
     if(!Number.isInteger(v)||v<1||v>1000)return
     settings(n);w.HEAPU32[mappings[n]+3]=v
   },
   input(n,k,down){
     // The native button order in each confirmed seat is A, D, W, S, L.
     const offset={A:0,D:1,W:2,S:3,L:4}[k]
     if(banks[n]&&Number.isInteger(offset))w.HEAPU8[banks[n]+offset]=+down
   },
   async action(n,amount){
     focus(n)
     try{
       if(amount){w.demonCoin(amount);await tap('O')}
       else{
         const prior=settings(n).weapon
         for(let j=0;j<3&&settings(n).weapon===prior;j++)await tap('S')
       }
     }finally{focus(0)}
   }
 }
}
