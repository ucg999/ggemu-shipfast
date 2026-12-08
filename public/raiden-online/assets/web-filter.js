(function(){
 'use strict';
 var options=document.createElement('div');options.className='picture-filter-options';options.hidden=true;
 var modes={'原画':'original','增强':'enhanced','点对点':'gb','CRT':'crt'};
 if(window.arcadeCrtApertureShader)modes['CRT Aperture']='crt-aperture';
 Object.keys(modes).forEach(function(name){var button=document.createElement('button');button.setAttribute('data-picture-filter',modes[name]);options.appendChild(button);});document.body.appendChild(options);
 var screen=document.getElementById('screen');
 var shell=screen.closest('.console-shell');
 var layer=document.createElement('div');
 layer.className='web-game-filter-layer';
 shell.appendChild(layer);
 var mask=document.createElement('img');mask.className='gb-video-mask web-filter-mask';mask.src='/raiden-online/assets/gb-mask.png';mask.hidden=true;mask.alt='';layer.appendChild(mask);
 var crt=document.createElement('canvas');crt.id='crt-video-mask';crt.className='web-filter-mask';crt.hidden=true;layer.appendChild(crt);
 function layout(){
 var bounds=screen.getBoundingClientRect(), outer=shell.getBoundingClientRect();
 var rotated=document.body.classList.contains('manual-landscape');
 var scale=(rotated?outer.height:outer.width)/shell.clientWidth||1;
 layer.style.left=((rotated?bounds.top-outer.top:bounds.left-outer.left)/scale)+'px';
 layer.style.top=((rotated?outer.right-bounds.right:bounds.top-outer.top)/scale)+'px';
 layer.style.width=screen.clientWidth+'px';
 layer.style.height=screen.clientHeight+'px';
 var width=Math.max(1,screen.clientWidth),height=Math.max(1,screen.clientHeight);if(crt.width===width&&crt.height===height&&crt.dataset.drawn)return;crt.width=width;crt.height=height;crt.dataset.drawn="1";if(window.createGgemuCrt)window.createGgemuCrt(crt.getContext('2d'))(0,0,crt.width,crt.height);}
 window.applyWebPictureFilter=function(name){var button=options.querySelector('[data-picture-filter="'+(modes[name]||'original')+'"]');if(button)button.click();layout();};
 if(typeof ResizeObserver==='function')new ResizeObserver(layout).observe(screen);
 new MutationObserver(layout).observe(document.body,{attributes:true,attributeFilter:['class']});
 window.addEventListener('resize',layout);window.addEventListener('load',layout);layout();
})();
