(()=>{'use strict';
 const key='ucg999-tenkaibb-hand-count-v1';
 let count=Number(localStorage.getItem(key)||0),active=0,ptr=0,special=false,activePeriod=3,error=null;
 if(!Number.isSafeInteger(count)||count<0)error=Error('累计局数记录异常，请保留浏览器数据');
 function render(){if(error){const node=document.getElementById('account-status');if(node)node.textContent=error.message;}}
 function apply(enabled){if(!ptr)return;for(const p of window.TenkaiModePatches)HEAPU8[ptr+p.offset]=p[enabled?'special':'normal'];special=enabled;}
 // The supplied variant changes dealing, but leaves the native Yakuman event flag unset.
 // Arm the original event before Start; its own routines play the music and animation.
 function presentation(){const module=window.Module;if(!module?.ramPtr||module.ramLength!==8192||window.tenkaiNative?.read()?.mode!==2)return;const base=module.ramPtr;if(special){if(!HEAPU8[base+0xa8a]){HEAPU8[base+0xa8a]=1;HEAPU8[base+0xa8b]=1;HEAPU8[base+0xa8f]=0;HEAPU8[base+0xa91]=0;}}else{HEAPU8[base+0xa8a]=0;HEAPU8[base+0xa8b]=0;}}
 function prepare(armEvent=true){if(error)throw error;if(!active){activePeriod=3;apply((count+1)%3===0);if(!special||armEvent)presentation();}render();}
 const api=window.tenkaiModes={
  get ready(){return !!ptr&&!error;},
  attach(pointer,length){if(ptr||error)return;try{if(length!==0x50000||!pointer)throw Error('当前核心不支持双模式');for(const p of window.TenkaiModePatches){const value=HEAPU8[pointer+p.offset];if(value!==p.normal&&value!==p.special)throw Error('模式程序核对失败');}// Bank 1, PC 846E: use the native check at 8488 for all starts.
    // It charges the minimum only when the real RATE at 699F is zero.
    const branch=pointer+0x1846e;
    if(![0xc6,0xc8].includes(HEAPU8[branch])||HEAPU8[branch+1]!==0x18)throw Error('役满押分程序校验失败');
    HEAPU8[branch]=0xc8;
    ptr=pointer;prepare(false);}catch(e){error=e;render();}},
  prepare,
  begin(){if(active)return active;prepare();const next=count+1;localStorage.setItem(key,String(next));count=next;active=next;render();return active;},
  end(){active=0;prepare(false);},
  snapshot(){return{version:2,period:active?activePeriod:3,count,active,special};},
  restore(value){if(!value)return;const period=value.version===1?5:value.period;if(![1,2].includes(value.version)||![3,5].includes(period)||!Number.isSafeInteger(value.count)||value.count<0||!Number.isSafeInteger(value.active)||value.active<0||value.active>value.count||typeof value.special!=='boolean'||value.special!==((value.active||value.count+1)%period===0))throw Error('特殊配牌存档信息不完整');const next=Math.max(count,value.count);localStorage.setItem(key,String(next));count=next;active=value.active;activePeriod=active?period:3;apply(active?value.special:(count+1)%3===0);render();}
 };
 render();
})();
