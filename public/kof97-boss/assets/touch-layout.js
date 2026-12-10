(() => {
  'use strict';
  const phone=matchMedia('(hover:none) and (pointer:coarse)'), key='kof97-touch-layout-v1';
  const controls=[document.querySelector('.controls .dpad'),...document.querySelectorAll('.action-buttons [data-bit]')];
  const id=e=>e.dataset.bit||'stick', name=e=>e.dataset.bit?e.textContent.trim():'摇杆';
  const tools=document.createElement('div'); tools.id='touch-layout-tools';
  tools.setAttribute('aria-label','手机按键设置');
  tools.innerHTML='<span>拖动按键</span><label><span></span> <input aria-label="所选按键大小" type="range" min="60" max="160" step="5"></label><output></output><button type="button" data-reset>恢复默认</button><button type="button" data-done>完成</button>';
  document.body.append(tools);
  const slider=tools.querySelector('input'), limit=(v,a,b)=>Math.max(a,Math.min(b,v));
  let saved={};try{saved=JSON.parse(localStorage.getItem(key))||{};}catch{}
  let editing=false,selected=controls[0],drag=null,frame=0;
  const mode=()=>document.body.classList.contains('manual-landscape')?'rotated':innerWidth>innerHeight?'landscape':'portrait';
  function entry(el){return saved[mode()]?.[id(el)]||{x:0,y:0,s:1};}
  function put(el,data){(saved[mode()]||={})[id(el)]=data;}
  // Measure screen-space translation so dragging also works inside a rotated or scaled cabinet.
  function paint(el){
    el.style.removeProperty('transform');
    if(!phone.matches)return;
    const {x,y,s}=entry(el);if(![x,y,s].every(Number.isFinite)||(!x&&!y&&s===1))return;
    const base=getComputedStyle(el).transform;
    const set=(a,b)=>el.style.setProperty('transform','translate('+a+'px,'+b+'px) '+(base==='none'?'':base)+' scale('+limit(s,.6,1.6)+')','important');
    set(0,0);const r=el.getBoundingClientRect();
    set(10,0);const h=el.getBoundingClientRect();set(0,10);const v=el.getBoundingClientRect();
    const a=(h.x-r.x)/10,b=(v.x-r.x)/10,c=(h.y-r.y)/10,d=(v.y-r.y)/10,det=a*d-b*c;
    const dx=limit(x*innerWidth,-r.left,innerWidth-r.right),dy=limit(y*innerHeight,-r.top,innerHeight-r.bottom);
    if(Math.abs(det)>.001)set((d*dx-b*dy)/det,(a*dy-c*dx)/det);else set(0,0);
  }
  function render(){for(const el of controls)paint(el);}
  function select(el){selected.classList.remove('touch-layout-selected');selected=el;el.classList.add('touch-layout-selected');slider.value=String(Math.round(entry(el).s*100));tools.querySelector('label span').textContent=name(el);tools.querySelector('output').textContent=slider.value+'%';}
  function finish(){if(!editing)return;editing=false;drag=null;document.body.classList.remove('editing-touch-layout');selected.classList.remove('touch-layout-selected');try{localStorage.setItem(key,JSON.stringify(saved));}catch{}window.dispatchEvent(new Event('kof97-panel-close'));}
  document.querySelectorAll('.touch-layout-open').forEach(button=>button.onclick=()=>{editing=true;window.dispatchEvent(new Event('kof97-panel-open'));document.body.classList.add('editing-touch-layout');select(selected);});
  tools.querySelector('[data-done]').onclick=finish;
  tools.querySelector('[data-reset]').onclick=()=>{delete saved[mode()];render();select(selected);};
  slider.oninput=()=>{put(selected,{...entry(selected),s:Number(slider.value)/100});paint(selected);tools.querySelector('output').textContent=slider.value+'%';};
  for(const el of controls){
    el.addEventListener('pointerdown',e=>{if(!editing)return;e.stopImmediatePropagation();e.preventDefault();if(drag)return;select(el);drag={el,p:e.pointerId,x:e.clientX,y:e.clientY};el.setPointerCapture(e.pointerId);},true);
    el.addEventListener('pointermove',e=>{if(!drag||drag.p!==e.pointerId||drag.el!==el)return;e.stopImmediatePropagation();const r=el.getBoundingClientRect(),dx=limit(e.clientX-drag.x,-r.left,innerWidth-r.right),dy=limit(e.clientY-drag.y,-r.top,innerHeight-r.bottom);drag.x=e.clientX;drag.y=e.clientY;const old=entry(el);put(el,{...old,x:old.x+dx/innerWidth,y:old.y+dy/innerHeight});paint(el);},true);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,e=>{if(editing){e.stopImmediatePropagation();if(drag?.p===e.pointerId)drag=null;}},true);
  }
  function refresh(){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!phone.matches)finish();render();if(editing)select(selected);});}
  new MutationObserver(refresh).observe(document.body,{attributes:true,attributeFilter:['class']});
  window.addEventListener('resize',refresh);phone.addEventListener('change',refresh);refresh();
})();
