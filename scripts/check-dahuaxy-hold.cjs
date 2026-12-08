const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(){
 let now=0,id=0,allowed=true;const timers=new Map(),events={},documentEvents={};
 const buttons=['ControlLeft','AltLeft','Space','ArrowDown'].map(code=>({dataset:{code,key:code},disabled:false,events:{},addEventListener(type,fn){this.events[type]=fn;},setPointerCapture(){}}));
 const overlay={style:{},hidden:true,textContent:''};const window={UcgCoinTrial:{check:()=>true},Module:{},dahuaxyWallet:{canPlay:()=>allowed},addEventListener(type,fn){(events[type]??=[]).push(fn);}};
 const context={window,Module:window.Module,document:{hidden:false,getElementById:id=>id==='canvas'?{clientWidth:512,focus(){}}:id==='bet-step-current'?overlay:id==='history'?{setAttribute(){}}:{},querySelectorAll:()=>buttons,addEventListener(type,fn){documentEvents[type]=fn;}},setTimeout(fn,delay){timers.set(++id,{at:now+delay,fn});return id;},clearTimeout(id){timers.delete(id);}};
 const code=fs.readFileSync('public/arcade-dahuaxy/player.js','utf8').split('let payoutBusy=false;')[0];
 vm.createContext(context);vm.runInContext(code+'\ngame.loaded=true;buttons.forEach(b=>b.disabled=false);',context);
 const advance=ms=>{const end=now+ms;while(true){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();}now=end;};
 const fire=(b,type)=>b.events[type]?.({button:0,pointerId:1,preventDefault(){}});
 return {overlay,buttons,window,context,advance,fire,events,setAllowed:value=>allowed=value};
}
test('each of the three bet buttons pulses immediately, repeats and stops on release without an extra click',()=>{
 for(const [index,bit] of [256,512,1024].entries()){
  const t=setup(),button=t.buttons[index];t.fire(button,'pointerdown');assert.equal(t.window.Module.dahuaxyInputMask,bit);
  t.advance(35);assert.equal(t.window.Module.dahuaxyInputMask,0);t.advance(315);assert.equal(t.window.Module.dahuaxyInputMask,bit);
  t.advance(35);t.advance(85);assert.equal(t.window.Module.dahuaxyInputMask,bit);t.fire(button,'pointerup');assert.equal(t.window.Module.dahuaxyInputMask,0);
  button.onclick({detail:1});t.advance(1000);assert.equal(t.window.Module.dahuaxyInputMask,0);
 }
});
test('cancel, focus loss, page exit and wallet release stop every held bet',()=>{
 for(const action of ['pointercancel','lostpointercapture','blur','pagehide','wallet']){
  const t=setup(),button=t.buttons[0];t.fire(button,'pointerdown');
  if(action==='wallet')t.window.dahuaxyReleaseInputs();else if(t.events[action])t.events[action].forEach(fn=>fn());else t.fire(button,action);
  t.advance(2000);assert.equal(t.window.Module.dahuaxyInputMask,0);
 }
});
test('wallet blocking stops repeats, keyboard clicks still work and the denomination button stays unchanged',()=>{
 const t=setup(),button=t.buttons[0];t.fire(button,'pointerdown');t.setAllowed(false);t.advance(1000);assert.equal(t.window.Module.dahuaxyInputMask,0);
 t.setAllowed(true);button.onclick({detail:0});assert.equal(t.window.Module.dahuaxyInputMask,256);
 assert.equal(t.buttons[3].events.pointerdown,undefined);
});

test('the compact step label follows the original native 1/10/100/random modes',()=>{const t=setup();for(const value of [1,10,100]){t.window.dahuaxyUpdateBetStep({betStep:value,randomBet:false});assert.equal(t.overlay.textContent,'×'+value);}t.window.dahuaxyUpdateBetStep({betStep:100,randomBet:true});assert.equal(t.overlay.textContent,'×?');});
