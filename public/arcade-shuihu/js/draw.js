'use strict';
// 画布绘制基础函数
function sequence(prefix,frame,count,x,y,w,h){
  const key=i=>prefix+(prefix.startsWith('Ha_')?'(':' (')+(1+i%count)+')';
  for(let i=1;i<=3;i++)image(key(frame+i));
  const current=key(frame);
  if(image(current).naturalWidth)draw(current,x,y,w,h);
  else draw(key(Math.max(0,frame-1)),x,y,w,h);
}
function draw(name,x,y,w,h){
  const im=image(name);
  if(!im.naturalWidth)return;
  w=w||im.width;h=h||im.height;
  ctx.drawImage(im,x-w/2,y-h/2,w,h);
}
const digits=[[52,61,25,38],[59,201,14,37],[26,310,23,37],[57,104,22,38],[3,403,25,37],[82,60,22,38],[94,3,25,38],[41,258,23,37],[20,158,25,38],[50,158,25,38]];
function number(value,x,y,width,height=30){
  const text=String(Number(value.toFixed(2)));
  const font=image('credit score Atlas');
  if(!font.width)return;
  const step=Math.min(height*.75,width/text.length);
  ctx.save();
  ctx.shadowColor='#ff3b19';ctx.shadowBlur=4*pixelRatio;
  for(const [i,c] of [...text].entries()){
    const [a,b,w,h]=digits[c]||[98,46,8,9];
    const dx=x+step*(i-(text.length-1)/2), sw=w*step/29;
    ctx.drawImage(font,a-1,511-b-h,w+2,h+2,dx-sw/2,y+height/2-height*h/38,sw,height*h/38);
  }
  ctx.restore();
}
function label(text,x,y,size=24){
  ctx.save();
  ctx.font='900 '+size+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.lineWidth=5;ctx.lineJoin='round';ctx.strokeStyle='#361404';ctx.fillStyle='#ffe78f';
  ctx.strokeText(text,x,y);ctx.fillText(text,x,y);ctx.restore();
}
function prepareFont(){
  const font=image('credit score Atlas');
  font.onload=()=>{
    const layer=document.createElement('canvas');
    layer.width=layer.height=512;
    const c=layer.getContext('2d');c.drawImage(font,0,0);
    c.globalCompositeOperation='source-in';c.fillStyle='#ff6034';c.fillRect(0,0,512,512);
    cache.set('credit score Atlas',layer);
  };
}
