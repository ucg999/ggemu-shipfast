'use strict';
// 画布内 UI：点击区域、按钮、文字、面板外框
const uiFont='system-ui,"PingFang SC","Microsoft YaHei",sans-serif';
let hits=[], pointer=null, pressed='', isDown=false;
const tinted=new Map();

// x、y 为中心点。后登记的区域在上层。
const contains=(b,p)=>!!p&&Math.abs(p.x-b.x)<=b.w/2&&Math.abs(p.y-b.y)<=b.h/2;
function hitAt(p){return hits.findLast?hits.findLast(b=>contains(b,p)):[...hits].reverse().find(b=>contains(b,p))}
function hot(name,x,y,w,h,action,enabled=true,layer=''){
  const area={name,x,y,w,h,action,enabled};
  hits.push(area);
  if(!enabled)return 'disabled';
  if(panel!==layer||!contains(area,pointer))return '';
  return isDown?(pressed===name?'active':''):'hover';
}
function updateCursor(){
  const b=hitAt(pointer),cursor=b&&b.enabled&&b.action&&b.name!=='遮罩'?'pointer':'default';
  if(canvas.style.cursor!==cursor)canvas.style.cursor=cursor;
}
canvas.addEventListener('pointermove',e=>{pointer=toStage(e)});
canvas.addEventListener('pointerleave',()=>{pointer=null});
canvas.addEventListener('pointerdown',e=>{
  if(e.button)return;
  pointer=toStage(e);isDown=true;pressed=hitAt(pointer)?.name||'';
});
addEventListener('pointerup',e=>{isDown=false;if(e.pointerType!=='mouse')pointer=null});
addEventListener('pointercancel',()=>{isDown=false;pressed='';pointer=null});
canvas.addEventListener('click',e=>{
  const b=hitAt(toStage(e));
  if(b&&b.name===pressed&&b.enabled&&b.action)window.ShuihuWallet?.run(b.action);
  pressed='';
});

// 禁用态：压暗并降低饱和度
function dimmed(name){
  const im=image(name);
  if(!im.naturalWidth)return null;
  if(!tinted.has(name)){
    const layer=document.createElement('canvas');
    layer.width=im.width;layer.height=im.height;
    const c=layer.getContext('2d');
    c.drawImage(im,0,0);
    c.globalCompositeOperation='saturation';c.fillStyle='rgba(128,128,128,.4)';c.fillRect(0,0,im.width,im.height);
    c.globalCompositeOperation='source-over';c.fillStyle='rgba(0,0,0,.38)';c.fillRect(0,0,im.width,im.height);
    c.globalCompositeOperation='destination-in';c.drawImage(im,0,0);
    tinted.set(name,layer);
  }
  return tinted.get(name);
}
function button(name,img,x,y,w,h,action,enabled=true){
  const look=hot(name,x,y,w,h,action,enabled);
  if(!img)return;
  if(look==='disabled'){
    const im=dimmed(img);
    if(im)ctx.drawImage(im,x-w/2,y-h/2,w,h);
    return;
  }
  if(look==='active'){draw(img,x,y+h*.02,w*.97,h*.97);return}
  draw(img,x,y,w,h);
  if(look==='hover'){
    ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=.15;
    draw(img,x,y,w,h);ctx.restore();
  }
}
function roundBox(x,y,w,h,r){
  ctx.beginPath();ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
}
function textButton(text,x,y,w,h,action,enabled=true,size=22){
  const look=hot(text,x,y,w,h,action,enabled,panel);
  ctx.save();
  if(look==='active')y+=1;
  if(!enabled)ctx.globalAlpha=.45;
  const g=ctx.createLinearGradient(0,y-h/2,0,y+h/2);
  g.addColorStop(0,'#755029');g.addColorStop(1,'#422510');
  roundBox(x-w/2+1,y-h/2+1,w-2,h-2,10);
  ctx.fillStyle=look==='hover'||look==='active'?'#8b5821':g;ctx.fill();
  ctx.lineWidth=2;ctx.strokeStyle='#e7b965';ctx.stroke();
  write(text,x,y,size,'#ffeaca',600,'center');
  ctx.restore();
}
// y 为文字中线
function write(text,x,y,size,color='#ffeaca',weight=400,align='left'){
  ctx.font=weight+' '+size+'px '+uiFont;
  ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;
  ctx.fillText(text,x,y);
  return ctx.measureText(text).width;
}
// 自动换行，返回下一行的 y
function paragraph(text,x,y,width,size,lineHeight){
  ctx.font='400 '+size+'px '+uiFont;
  let row='';
  for(const c of text){
    if(ctx.measureText(row+c).width>width&&!'，。、：）'.includes(c)){
      write(row,x,y,size);y+=lineHeight;row='';
    }
    row+=c;
  }
  write(row,x,y,size);
  return y+lineHeight;
}
function notice(text){
  write(text,779,130,23,'#fff099',900,'center');
  write(text,779,129,23,'#55170a',900,'center');
}
function frame(y,h,title,subtitle){
  const x=354,w=850;
  hits.push({name:'面板',x:779,y:y+h/2,w,h,enabled:true});
  roundBox(x,y,w,h,20);ctx.fillStyle='#25170ded';ctx.fill();
  ctx.lineWidth=1;ctx.strokeStyle='#dfb15a';
  roundBox(x+.5,y+.5,w-1,h-1,20);ctx.stroke();
  roundBox(x+3.5,y+3.5,w-7,h-7,17);ctx.stroke();
  const tw=write(title,x+44,y+52,36,'#ffda84',700);
  if(subtitle)write(subtitle,x+44+tw+12,y+56,21,'#ecd5ae',700);
}
