'use strict';
// 启动与预加载（最后加载）
prepareFont();
for(const key of ['bg-main','bg-dice','bg-bonus','tip-press-start','boss-0 (1)','left_0_ (1)','right_0_ (1)'])image(key);
for(let i=1;i<=9;i++)[icon(i),icon(i,'b'),'GUNDONG_'+i,'line_0'+i].forEach(image);
requestAnimationFrame(render);

for(let i=1;i<=5;i++)image('BORDER_0'+i);
for(let i=1;i<=25;i++)if(i!==4)image('machine2-'+i);
for(let i=1;i<=6;i++){image('machine1-'+i);image('Jg_0'+i)}
for(let i=1;i<=9;i++)image('Pb_0'+i);
for(const key of ['btn-collect','btn-stop','btn-manual','btn-sound-off','btn-small','btn-tie','btn-big'])image(key);

// 首屏素材全部加载完（GGEMU 据此报告就绪并自动开播）
const imagesReady=Promise.all([...cache.values()].filter(im=>im instanceof HTMLImageElement&&!im.complete)
  .map(im=>new Promise(done=>{im.addEventListener('load',done);im.addEventListener('error',done)})));
if(useBus)['gundong_1','fx_reel_stop','fx_collect','fx_bet','fx_line_select'].forEach(loadSound);
