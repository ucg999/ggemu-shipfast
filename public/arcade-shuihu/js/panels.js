'use strict';
// 存取分、说明书、验奖、设置面板（全部在画布内绘制）
function openPanel(id){
  if(id!=='book')return;
  if(!menuStart){
    menuStart=now();paused=[...sounds].filter(a=>!a.paused);
    paused.forEach(a=>a.pause());
  }
  panel=id;resetArmed=false;
}
function closePanel(){
  if(!menuStart)return;
  const elapsed=now()-menuStart;
  since+=elapsed;if(due)due+=elapsed;lineEnd+=elapsed;
  menuStart=0;panel='';
  for(const a of paused)if(sounds.has(a))a.play().catch(()=>{});
}
function drawPanel(){
  hits=[{name:'遮罩',x:779,y:360,w:1558,h:720,action:closePanel,enabled:true}];
  ctx.fillStyle='#0b0705da';ctx.fillRect(0,0,1558,720);
  drawBook();
}

function book(n){
  page=(n+3)%4+1;openPanel('book');
}
function drawBook(){
  hits.push({name:'面板',x:779,y:331,w:852,h:639,enabled:true});
  draw('manual-'+page,779,331,852,639);
  textButton('上一页',574,685,118,46,()=>book(page-1));
  write(page+' / 4',676,685,22,'#ffeaca',400,'center');
  textButton('下一页',778,685,118,46,()=>book(page+1));
  textButton('返回游戏',940,685,150,46,closePanel);
}
