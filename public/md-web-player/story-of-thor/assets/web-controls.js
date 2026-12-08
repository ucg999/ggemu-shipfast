(function () {
  'use strict';
  var storageKey='ucg999-md-story-of-thor-web-input-v1';
  var defaults={UP:'KeyW',DOWN:'KeyS',LEFT:'KeyA',RIGHT:'KeyD',A:'KeyJ',B:'KeyK',C:'KeyL',X:'KeyU',Y:'KeyI',Z:'KeyO',MODE:'Digit2',START:'Digit1'};
  var config={keys:Object.assign({},defaults),pad:{UP:12,DOWN:13,LEFT:14,RIGHT:15,A:0,B:1,C:2,X:3,Y:4,Z:5,MODE:8,START:9}},capture=null,lastButtons=[],status,waitingNeutral=false;
  var desktop=matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)'),labels={},positionPending=false;
  try { var saved=JSON.parse(localStorage.getItem(storageKey)||'null'); if(saved)Object.keys(defaults).forEach(function(k){if(typeof saved.keys?.[k]==='string')config.keys[k]=saved.keys[k];if(Number.isInteger(saved.pad?.[k])&&saved.pad[k]>=0&&saved.pad[k]<32)config.pad[k]=saved.pad[k];}); } catch (e) {}
  window.MD_WEB_KEYS={};
  function apply() { Object.keys(window.MD_WEB_KEYS).forEach(function(k){delete window.MD_WEB_KEYS[k];});Object.keys(config.keys).forEach(function(k){window.MD_WEB_KEYS[config.keys[k]]=k;});try{localStorage.setItem(storageKey,JSON.stringify(config));}catch(e){}refreshLabels();refreshRows(); }
  function pretty(code){return ({ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',Space:'空格'})[code]||code.replace(/^Key|^Digit/,'');}
  function refreshRows(){document.querySelectorAll('[data-md-map]').forEach(function(b){if(capture?.button===b)return;var a=b.dataset.mdMap;b.textContent=b.dataset.mapType==='keys'?pretty(config.keys[a]):'手柄 '+config.pad[a];});}
  function open(action,trigger) {
    var selected=typeof action==='string'&&defaults[action]?action:null;
    waitingNeutral=true;
    capture=null;var panel=window.MD_UI.panel('操作设置');
    Object.keys(defaults).filter(function(a){return !selected||a===selected;}).forEach(function(action){
      var row=document.createElement('div');row.className='md-web-map-row';var label=document.createElement('b');label.textContent=action;row.appendChild(label);
      ['keys','pad'].forEach(function(type){var button=document.createElement('button');button.dataset.mdMap=action;button.dataset.mapType=type;button.textContent=type==='keys'?pretty(config.keys[action]):'手柄 '+config.pad[action];button.onclick=function(){capture={action:action,type:type,button:button};button.textContent='请按下按键…';};row.appendChild(button);if(selected&&type==='keys'){capture={action:action,type:type,button:button};button.textContent='请按下按键…';}});panel.appendChild(row);
    });
    status=document.createElement('p');status.textContent=selected?'直接按下新键即可生效，Esc 取消修改。':'点击对应按键后，按下新键。手柄左摇杆支持方向；设置自动保留。';panel.appendChild(status);
    if(capture)capture.button.focus();
    var close=document.querySelector('.md-close');close.addEventListener('click',function(){capture=null;if(trigger?.isConnected&&trigger.getClientRects().length)trigger.focus();});
  }
  window.addEventListener('keydown',function(e){if(!capture||e.code==='Tab')return;e.preventDefault();e.stopImmediatePropagation();if(e.code==='Escape'){capture=null;refreshRows();status.textContent='已取消修改';return;}if(capture.type==='keys'&&!e.repeat&&e.code&&e.code!=='Unidentified'){var action=capture.action,old=config.keys[action];Object.keys(config.keys).forEach(function(a){if(a!==action&&config.keys[a]===e.code)config.keys[a]=old;});config.keys[action]=e.code;capture=null;apply();status.textContent='已保存，关闭后立即使用新按键';}},true);
  function positionLabels(){
    if(!desktop.matches)return;
    var dpad=document.querySelector('.dpad').getBoundingClientRect();
    Object.keys(labels).forEach(function(action){var b=labels[action],target=document.querySelector('.controls [data-btn="'+action+'"]'),r=target.getBoundingClientRect(),w=b.offsetWidth,h=b.offsetHeight,x=r.left+(r.width-w)/2,y=r.bottom+5;
      if(action==='UP'){x=dpad.left+(dpad.width-w)/2;y=dpad.top-h-6;}
      if(action==='DOWN'){x=dpad.left+(dpad.width-w)/2;y=dpad.bottom+6;}
      if(action==='LEFT'||action==='RIGHT'){x=action==='LEFT'?dpad.left-w-6:dpad.right+6;y=dpad.top+(dpad.height-h)/2;}
      b.style.left=Math.max(4,Math.min(innerWidth-w-4,x))+'px';b.style.top=Math.max(4,Math.min(innerHeight-h-4,y))+'px';
    });
  }
  function scheduleLabels(){if(positionPending||!desktop.matches)return;positionPending=true;requestAnimationFrame(function(){positionPending=false;positionLabels();});}
  function refreshLabels(){Object.keys(labels).forEach(function(action){var b=labels[action];b.textContent=pretty(config.keys[action]);b.title=action+'：'+pretty(config.keys[action])+'，点击改键';b.setAttribute('aria-label',b.title);});scheduleLabels();}
  Object.keys(defaults).forEach(function(action){var b=document.createElement('button');b.type='button';b.className='md-web-key-label';b.dataset.mdKeyLabel=action;b.onclick=function(){open(action,b);};labels[action]=b;document.body.appendChild(b);});
  window.addEventListener('resize',scheduleLabels);desktop.addEventListener('change',scheduleLabels);
  new MutationObserver(scheduleLabels).observe(document.querySelector('.controls'),{subtree:true,attributes:true,attributeFilter:['class','style','hidden']});
  new MutationObserver(scheduleLabels).observe(document.body,{attributes:true,attributeFilter:['class']});
  function poll() {
    var pads=[],buttons=[],axes=[0,0];try{pads=Array.from(navigator.getGamepads?.()||[]);}catch(e){}
    pads.forEach(function(p){if(!p)return;p.buttons.forEach(function(b,i){buttons[i]=buttons[i]||b.pressed;});if(Math.abs(p.axes[0]||0)>.3)axes[0]=p.axes[0];if(Math.abs(p.axes[1]||0)>.3)axes[1]=p.axes[1];});
    if(capture&&!capture.button.isConnected)capture=null;
    if(capture?.type==='pad'){for(var i=0;i<buttons.length;i++)if(buttons[i]&&!lastButtons[i]){config.pad[capture.action]=i;capture=null;apply();status.textContent='已保存手柄按键';break;}}
    if(!buttons.some(Boolean)&&Math.abs(axes[0])<=.3&&Math.abs(axes[1])<=.3)waitingNeutral=false;
    var mask=0;
    if(window.GENESIS_GAME_BOOTED&&!window.GENESIS_GAME_PAUSED&&!document.hidden&&!capture&&!waitingNeutral){Object.keys(config.pad).forEach(function(action){if(buttons[config.pad[action]])mask|=window['GENESIS_BTN_'+action]||0;});if(axes[0]<-.3)mask|=window.GENESIS_BTN_LEFT;if(axes[0]>.3)mask|=window.GENESIS_BTN_RIGHT;if(axes[1]<-.3)mask|=window.GENESIS_BTN_UP;if(axes[1]>.3)mask|=window.GENESIS_BTN_DOWN;}
    window.MD_WEB_PAD_MASK=mask;lastButtons=buttons;requestAnimationFrame(poll);
  }
  window.MD_WEB_CONTROLS={open:open};apply();requestAnimationFrame(poll);
}());
