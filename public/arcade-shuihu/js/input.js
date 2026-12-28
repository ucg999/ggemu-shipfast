'use strict';
// 键盘、页面切换
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]') || e.target.closest?.('input,select,textarea,button,a'))return;
  if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
  if(panel){
    if(e.key==='Escape')closePanel();
    else if(panel==='book'&&(e.key==='ArrowLeft'||e.key==='ArrowRight'))book(page+(e.key==='ArrowLeft'?-1:1));
    else if(panel==='wallet'){
      if(/^[0-9]$/.test(e.key))typeAmount(e.key);
      else if(e.key==='Backspace')typeAmount('退格');
      else if(e.key==='Delete')typeAmount('清空');
    }
    return;
  }
  if(e.code==='Space'||e.code==='Enter'){e.preventDefault();window.ShuihuWallet?.run(primary)}
  // GGEMU 的体感和远程输入会发 S 键，在宿主里不开调试面板
  if(e.key==='Escape' && demo)exitDemo();
  if(e.key==='Escape' && auto)toggleAuto();
  if(e.key>='1'&&e.key<='9'&&!dice&&!bonus)preview(+e.key-1);
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)auto=false;
});
