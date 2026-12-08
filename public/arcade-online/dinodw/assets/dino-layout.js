(function(){'use strict';function layout(){
var shell=document.querySelector('.console-shell'),frame=document.querySelector('.screen-frame');
document.body.classList.toggle('dino-wide',shell.clientWidth>shell.clientHeight);
frame.style.width='';frame.style.top='';
if(window.paintWholeConsole)window.paintWholeConsole(true);
}
window.addEventListener('resize',layout);
new MutationObserver(layout).observe(document.body,{attributes:true,attributeFilter:['class']});
document.querySelector('[data-action="orientation"]').addEventListener('click',function(){setTimeout(layout,0);});
layout();})();