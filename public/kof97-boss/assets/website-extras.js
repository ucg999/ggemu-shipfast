(function(){
 const easy=document.querySelector('[data-ui="easy-input"]');
 let enabled=true;try{enabled=localStorage.getItem('ucg-kof97-easy-input')!=='off';}catch{}
 function syncEasy(){window.kof97EasyEnabled=enabled;easy.textContent=enabled?'简易出招':'原版出招';easy.setAttribute('aria-pressed',String(enabled));window.dispatchEvent(new Event('kof97-input-mode-change'));}
 easy.addEventListener('click',()=>{enabled=!enabled;try{localStorage.setItem('ucg-kof97-easy-input',enabled?'on':'off');}catch{}syncEasy();});syncEasy();
 const orientation=document.querySelector('[data-ui="orientation"]'),fullscreen=document.querySelector('[data-ui="fullscreen"]');
 let manual=false;
 function layout(){
  document.body.classList.toggle('manual-landscape',manual&&innerHeight>innerWidth);
  document.body.classList.toggle('kof97-wide',manual||!!(document.fullscreenElement||document.webkitFullscreenElement)||(matchMedia('(hover:none)').matches&&innerWidth>innerHeight));
  orientation.textContent=manual?'还原':'横屏';orientation.setAttribute('aria-pressed',String(manual));
  fullscreen.textContent=(document.fullscreenElement||document.webkitFullscreenElement)?'退出全屏':'全屏';
 }
 orientation.addEventListener('click',()=>{manual=!manual;window.dispatchEvent(new Event('blur'));layout();});
 fullscreen.addEventListener('click',async()=>{
  try{
   if(document.fullscreenElement)await document.exitFullscreen();
   else if(document.webkitFullscreenElement)await document.webkitExitFullscreen();
   else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
   else if(document.documentElement.webkitRequestFullscreen)await document.documentElement.webkitRequestFullscreen();
   else throw Error('当前浏览器不支持全屏，请使用横屏');
  }catch(error){
   const toast=document.getElementById('display-message');toast.textContent=error.message.includes('不支持')?error.message:'未能进入全屏，请使用横屏';
   clearTimeout(toast.timer);toast.timer=setTimeout(()=>{toast.textContent='';},3500);
  }
  layout();
 });
 window.addEventListener('resize',layout);document.addEventListener('fullscreenchange',layout);document.addEventListener('webkitfullscreenchange',layout);layout();
})();
