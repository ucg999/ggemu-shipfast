(function(){
 'use strict';
 var gameId=document.documentElement.dataset.arcadeGame||'raiden',controlsKey=gameId+'-web-controls';
 var desktopAperture=document.documentElement.hasAttribute('data-desktop-aperture') && window.matchMedia('(min-width: 1000px) and (hover: hover) and (pointer: fine)').matches;
 var defaults={up:'KeyW',down:'KeyS',left:'KeyA',right:'KeyD',fire:'KeyJ',bomb:'KeyK',coin:'Digit5',start:'Digit1'};
 var labels={up:'上',down:'下',left:'左',right:'右',fire:'射击',bomb:'炸弹',coin:'投币',start:'开始'},bits={up:6,down:7,left:5,right:4,fire:0,bomb:1,coin:2,start:3};
 if(gameId!=='raiden'&&gameId!=='fireshrk'){labels.fire='攻击';labels.bomb='跳跃';}
 labels.fire='轻拳';labels.bomb='轻脚';
 Object.assign(defaults,{mediumPunch:'KeyU',mediumKick:'KeyI',heavyPunch:'KeyO',heavyKick:'KeyL'});
 Object.assign(labels,{mediumPunch:'中拳',mediumKick:'中脚',heavyPunch:'重拳',heavyKick:'重脚'});
 Object.assign(bits,{mediumPunch:8,mediumKick:9,heavyPunch:10,heavyKick:11});
 var config={keys:defaults,pad:{up:12,down:13,left:14,right:15,fire:0,bomb:1,coin:8,start:9,mediumPunch:2,mediumKick:3,heavyPunch:4,heavyKick:5},filter:'CRT'};
 try{var stored=JSON.parse(localStorage.getItem(controlsKey)||'null');if(stored){if(!stored.version){var old={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight',fire:'KeyZ',bomb:'KeyX',coin:'Digit5',start:'Enter'};Object.keys(old).forEach(function(action){if(stored.keys&&stored.keys[action]===old[action])stored.keys[action]=defaults[action];});}config={keys:Object.assign({},defaults,stored.keys),pad:Object.assign({},config.pad,stored.pad),filter:stored.filter||'CRT'};}}catch(e){}
 var desktopFilterKey=controlsKey+'-desktop-filter';
 var standardFilter=config.filter;
 if(desktopAperture){config.filter='CRT Aperture';try{config.filter=localStorage.getItem(desktopFilterKey)||config.filter;}catch(e){}}
 var pressed={},owned=0,capture=null,panel=null,overlay=null,padWas=[],autoFire=false,singleAction=null;
 Object.keys(config.keys).forEach(function(action){if(!Object.prototype.hasOwnProperty.call(bits,action))delete config.keys[action];});
 function save(){config.version=2;var stored=Object.assign({},config);if(desktopAperture){stored.filter=standardFilter;localStorage.setItem(desktopFilterKey,config.filter);}localStorage.setItem(controlsKey,JSON.stringify(stored));updateLabels();}
 function apply(){if(window.applyWebPictureFilter)window.applyWebPictureFilter(config.filter);document.querySelectorAll('[data-web-filter]').forEach(function(button){button.setAttribute('aria-pressed',String(button.getAttribute('data-web-filter')===config.filter));});}
 function update(pad){var game=window.__arcadeGame;if(!game||!game.keypad)return;var next=0;if(!game.paused&&!overlay&&!document.hidden)Object.keys(bits).forEach(function(action){if(pressed[action]||pad&&pad[action]||action==='fire'&&autoFire&&performance.now()%100<50)next|=1<<bits[action];});game.keypad.currentDown=(game.keypad.currentDown|owned)&~next;owned=next;}
 function keyboard(event,down){
  if(capture&&down){event.preventDefault();event.stopImmediatePropagation();if(event.code==='Escape'){capture=null;render();return;}if(capture.type==='keys'){config.keys[capture.action]=event.code;capture=null;save();render();}return;}
  if(overlay||/INPUT|SELECT|TEXTAREA/.test(event.target.tagName))return;
  var found=false;Object.keys(config.keys).forEach(function(action){if(config.keys[action]===event.code){pressed[action]=down;found=true;}});
  if(found){event.preventDefault();event.stopImmediatePropagation();update();}
 }
 window.addEventListener('keydown',function(e){keyboard(e,true);},true);window.addEventListener('keyup',function(e){keyboard(e,false);},true);
 window.addEventListener('blur',function(){pressed={};update();});
 function poll(){
  var states={},pads=navigator.getGamepads?Array.from(navigator.getGamepads()):[],buttons=[];
  pads.forEach(function(pad){if(!pad)return;pad.buttons.forEach(function(button,index){if(button.pressed)buttons[index]=true;});if(!capture){states.left=states.left||pad.axes[0]<-.3;states.right=states.right||pad.axes[0]>.3;states.up=states.up||pad.axes[1]<-.3;states.down=states.down||pad.axes[1]>.3;}});
  if(capture&&capture.type==='pad'){for(var i=0;i<buttons.length;i++)if(buttons[i]&&!padWas[i]){config.pad[capture.action]=i;capture=null;save();render();break;}}
  Object.keys(config.pad).forEach(function(action){states[action]=states[action]||buttons[config.pad[action]];});padWas=buttons;
  update(states);requestAnimationFrame(poll);
 }
 function render(){
  panel.replaceChildren();var title=document.createElement('h2');title.textContent='操作设置';panel.appendChild(title);
  Object.keys(bits).filter(function(action){return !singleAction||singleAction===action;}).forEach(function(action){var row=document.createElement('div');row.className='web-map-row';var label=document.createElement('b');label.textContent=labels[action];row.appendChild(label);['keys','pad'].forEach(function(type){var button=document.createElement('button');button.textContent=capture&&capture.action===action&&capture.type===type?'请按下按键…':type==='keys'?pretty(config.keys[action]):'手柄按钮 '+config.pad[action];button.onclick=function(){capture={action:action,type:type};render();};row.appendChild(button);});panel.appendChild(row);});
  var note=document.createElement('p');note.textContent='点击对应按钮后按下新按键。手柄 / USB摇杆连接后，先按任意按钮激活；左摇杆支持方向控制。';panel.appendChild(note);
  var close=document.createElement('button');close.textContent='完成';close.onclick=function(){overlay.remove();overlay=null;capture=null;pressed={};if(window.__webResumeInput&&window.__arcadeGame)window.__arcadeGame.runStable();};panel.appendChild(close);
 }
 function pretty(code){return String(code).replace(/^Key|^Digit/,'');}
 function updateLabels(){if(window.updateRaidenKeyLabels)window.updateRaidenKeyLabels(config.keys);var hint=document.querySelector('.web-keyboard-help');if(hint)hint.textContent='移动 '+['up','down','left','right'].map(function(k){return pretty(config.keys[k]);}).join(' / ')+'　射击 '+pretty(config.keys.fire)+'　炸弹 '+pretty(config.keys.bomb)+'　投币 '+pretty(config.keys.coin)+'　开始 '+pretty(config.keys.start);}
 function openSettings(action){if(overlay)return;singleAction=action||null;var game=window.__arcadeGame;window.__webResumeInput=game&&!game.paused;if(game)game.pause();overlay=document.createElement('div');overlay.className='web-settings-overlay';panel=document.createElement('section');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','操作设置');overlay.appendChild(panel);document.body.appendChild(overlay);render();;if(action){capture={action:action,type:'keys'};render();}}

 window.remapRaidenKey=function(action){if(Object.prototype.hasOwnProperty.call(bits,action))openSettings(action);};
 function init(){
  var filters=document.createElement('div');filters.className='web-filter-options';filters.setAttribute('role','group');filters.setAttribute('aria-label','画面滤镜');
  var filterNames=['原画','增强','点对点','CRT'];
  if(desktopAperture)filterNames.push('CRT Aperture');
  filterNames.forEach(function(name){var option=document.createElement('button');option.textContent=name;option.type='button';option.setAttribute('data-web-filter',name);option.onclick=function(){config.filter=name;save();apply();};filters.appendChild(option);});
  document.querySelector('[data-action="hold-settings"]').insertAdjacentElement('afterend',filters);
  apply();var button=document.createElement('button');button.textContent='操作设置';button.onclick=function(){openSettings();};document.querySelector('#utility-menu .utility-options').insertBefore(button,document.querySelector('[data-action="close-menu"]'));if(gameId==='raiden'){var rapid=document.createElement('button');rapid.type='button';rapid.className='web-auto-fire';rapid.textContent='连击';rapid.setAttribute('aria-pressed','false');rapid.addEventListener('pointerdown',function(event){event.preventDefault();event.stopPropagation();autoFire=!autoFire;rapid.setAttribute('aria-pressed',String(autoFire));update();});rapid.onclick=function(event){event.preventDefault();if(event.detail===0){autoFire=!autoFire;rapid.setAttribute('aria-pressed',String(autoFire));update();}};var actionGroup=document.querySelector('.action-buttons');actionGroup.appendChild(rapid);function positionRapid(){var shot=document.querySelector('[data-key="0"]');rapid.style.left=(shot.offsetLeft+shot.offsetWidth/2-24)+'px';rapid.style.top=(shot.offsetTop-30)+'px';}positionRapid();window.addEventListener('resize',positionRapid);}updateLabels();requestAnimationFrame(poll);}
 window.addEventListener('load',init);
})();
