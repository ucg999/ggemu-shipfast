(() => {
  'use strict';
  const actions = [[1,'左'],[2,'右'],[4,'上'],[8,'下'],[16,'轻拳'],[32,'轻脚'],[64,'重拳'],[128,'重脚'],[48,'回避'],[192,'还击'],[112,'爆气']];
  const keys = ['ArrowLeft KeyA','ArrowRight KeyD','ArrowUp KeyW','ArrowDown KeyS','KeyZ KeyJ','KeyX KeyK','KeyC KeyU','KeyV KeyI','','',''];
  const pads = ['b14 a0-','b15 a0+','b12 a1-','b13 a1+','b0','b1','b2','b3','','',''];
  const makeDefaults = () => ({key:keys.map(v=>v.split(' ').filter(Boolean)),pad:pads.map(v=>v.split(' ').filter(Boolean))});
  const storageKey='kof97-boss:desktop-controls:v1', $=id=>document.getElementById(id);
  let single=null; let map=makeDefaults(), capture=null, previous=new Set(), last=0, focused=true;
  const pressed=new Set(), dialog=$('desktop-controls'), note=$('binding-note');
  try { const saved=JSON.parse(localStorage.getItem(storageKey));
    if(saved && ['key','pad'].every(k=>Array.isArray(saved[k])&&saved[k].length===actions.length&&saved[k].every(a=>Array.isArray(a)&&a.every(s=>typeof s==='string')))) map=saved;
  } catch {}
  function save(){updateBadges();try{localStorage.setItem(storageKey,JSON.stringify(map));}catch{note.textContent='此浏览器无法保存，设置仅本次有效。';}}
  function emit(mask){if(mask!==last){last=mask;window.dispatchEvent(new CustomEvent('kof97-desktop-input',{detail:{mask}}));}}
  function update(){let mask=0;if(focused&&!document.hidden&&!document.querySelector('dialog[open]'))actions.forEach(([bit],i)=>{if(map.key[i].some(k=>pressed.has(k))||map.pad[i].some(k=>previous.has(k)))mask|=bit;});emit(mask);}
  function label(v){if(/^b\d+$/.test(v))return '手柄按钮 '+Number(v.slice(1));if(/^a\d+[+-]$/.test(v))return '轴 '+(Number(v.slice(1,-1))+1)+v.slice(-1);return v.replace(/^Key|^Digit/,'').replace('Arrow','方向').replace('Left','左').replace('Right','右').replace('Up','上').replace('Down','下');}
  function render(){const rows=$('binding-rows');rows.replaceChildren();
    for(const s of ['动作','键盘','手柄 / 摇杆']){const el=document.createElement('strong');el.textContent=s;rows.append(el);}
    actions.forEach(([,name],i)=>{if(single!==null&&single!==i)return;const el=document.createElement('span');el.textContent=name;rows.append(el);
      for(const k of ['key','pad']){const b=document.createElement('button');b.type='button';b.textContent=capture?.k===k&&capture.i===i?'请按下按键…':(map[k][i].map(label).join(' / ')||'未绑定');b.setAttribute('aria-label',name+' '+(k==='key'?'键盘':'手柄')+' '+b.textContent);b.onclick=()=>{capture={k,i};render();note.textContent='正在设置'+name+'，请'+(k==='key'?'按键。':'按按钮或推动摇杆。');};rows.append(b);}
    });
  }
  function bind(value){const {k,i}=capture;map[k]=map[k].map(a=>a.filter(x=>x!==value));map[k][i]=[value];capture=null;note.textContent='已设置';save();render();}
  function openSettings(i=null){single=i;capture=i===null?null:{k:'key',i};pressed.clear();emit(0);window.dispatchEvent(new Event('kof97-panel-open'));render();note.textContent='';dialog.showModal();}
  $('desktop-controls-open').onclick=()=>openSettings();
  dialog.onclose=()=>{capture=null;pressed.clear();window.dispatchEvent(new Event('kof97-panel-close'));};
  $('binding-close').onclick=()=>dialog.close();
  $('binding-reset').onclick=()=>{capture=null;map=makeDefaults();note.textContent='已恢复默认';save();render();};
  window.addEventListener('keydown',e=>{
    if(dialog.open){if(capture){e.preventDefault();e.stopImmediatePropagation();if(e.code==='Escape'){capture=null;render();note.textContent='已取消';}else if(capture.k==='key'&&!e.repeat)bind(e.code);}return;}
    if(!e.isTrusted||document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable=true]')||e.metaKey||e.ctrlKey||e.altKey)return;
    if(map.key.some(a=>a.includes(e.code))){e.preventDefault();pressed.add(e.code);update();}
    else if(e.code==='KeyR'&&!e.repeat)$('reset').click();
  },true);
  window.addEventListener('keyup',e=>{if(e.isTrusted){pressed.delete(e.code);update();}});
  function clear(){pressed.clear();previous.clear();emit(0);}
  window.addEventListener('blur',()=>{focused=false;clear();});window.addEventListener('focus',()=>{focused=true;});
  document.addEventListener('visibilitychange',clear);
  window.addEventListener('kof97-input-mode-change',clear);
  const desktop=matchMedia('(hover:hover) and (pointer:fine)');
  const badges=actions.map(([bit,name],i)=>{
    const button=document.createElement('button');button.type='button';button.className='kof-key-label';
    button.onclick=()=>openSettings(i);document.body.append(button);return button;
  });
  const pickerKeys=document.createElement('div');pickerKeys.className='picker-key-labels';
  pickerKeys.setAttribute('aria-label','点击键位改键');
  const hint=document.createElement('strong');hint.textContent='点击键位改键';pickerKeys.append(hint);
  const pickerBadges=actions.map(([,name],i)=>{
    const b=document.createElement('button');b.type='button';b.onclick=()=>openSettings(i);pickerKeys.append(b);return b;
  });
  $('begin').before(pickerKeys);
  function updateBadges(){
    if(!desktop.matches)return;
    actions.forEach(([bit,name],i)=>{
      const target=document.querySelector(bit<16?'.controls .dpad':'.controls [data-bit="'+bit+'"]'),r=target.getBoundingClientRect(),b=badges[i];
      const preferred=keys[i].split(' ').pop(),key=map.key[i].includes(preferred)?preferred:map.key[i][0];
      b.textContent=key?label(key):'—';pickerBadges[i].textContent=name+' '+b.textContent;b.title=name+'：'+b.textContent+'，点击修改';b.setAttribute('aria-label',b.title);
      const w=b.offsetWidth||34,h=22;
      const x=bit===1?r.left-w-2:bit===2?r.right+2:r.left+(r.width-w)/2;
      const y=bit===4?r.top-h-3:bit===1||bit===2?r.top+(r.height-h)/2:r.bottom+3;
      b.style.left=Math.max(2,Math.min(innerWidth-w-2,x))+'px';b.style.top=Math.max(2,Math.min(innerHeight-h-2,y))+'px';
    });
  }
  const schedule=()=>requestAnimationFrame(updateBadges);
  new ResizeObserver(schedule).observe(document.querySelector('.controls'));
  new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class']});
  desktop.addEventListener('change',schedule);window.addEventListener('resize',schedule);schedule();
  function poll(){let devices=[];try{devices=Array.from(navigator.getGamepads?.()||[]).filter(p=>p?.connected);}catch{}
    const active=new Set();for(const p of devices){p.buttons.forEach((b,i)=>{if(b.pressed)active.add('b'+i);});p.axes.forEach((v,i)=>{if(Math.abs(v)>.55)active.add('a'+i+(v>0?'+':'-'));});}
    if(dialog.open){$('pad-name').textContent=devices.map(p=>p.id).join('、')||'未检测到手柄，连接后请按一下设备上的按钮。';
      if(capture?.k==='pad'){const v=[...active].find(x=>!previous.has(x));if(v)bind(v);}}
    previous=active;update();requestAnimationFrame(poll);
  }poll();
})();
