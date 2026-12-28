'use strict';
// 舞台缩放、横竖屏适配、屏幕坐标换算
let stageScale=1, portrait=false, pixelRatio=1, stageCenterY=innerHeight/2;
function resize(){
  const barHeight=document.getElementById('wallet-bar').getBoundingClientRect().height;
  const w=innerWidth,h=Math.max(1,innerHeight-barHeight);
  stageCenterY=(innerHeight+barHeight)/2;
  canvas.style.top=stageCenterY+'px';
  portrait=h>w;
  stageScale=Math.min((portrait?w:h)/720,(portrait?h:w)/1240);
  canvas.style.transform='translate(-50%,-50%) rotate('+(portrait?90:0)+'deg) scale('+stageScale+')';
  // 画布按实际显示像素绘制，保证文字清晰；逻辑坐标始终是 1558×720。
  // 上限 1.8 倍（约 360 万像素），宽高取偶数，录屏编码才稳定
  pixelRatio=Math.min(1.8,Math.max(1,stageScale*(devicePixelRatio||1)));
  const width=Math.round(779*pixelRatio)*2,height=Math.round(360*pixelRatio)*2;
  // 尺寸没变就不重设，避免打断正在进行的录屏
  if(canvas.width===width&&canvas.height===height)return;
  canvas.width=width;canvas.height=height;
  ctx.setTransform(width/1558,0,0,height/720,0,0);
}
function toStage(e){
  const dx=e.clientX-innerWidth/2,dy=e.clientY-stageCenterY;
  return {x:779+(portrait?dy:dx)/stageScale,y:360+(portrait?-dx:dy)/stageScale};
}
addEventListener('resize',resize);resize();
new ResizeObserver(resize).observe(document.getElementById('wallet-bar'));
