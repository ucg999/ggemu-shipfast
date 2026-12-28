'use strict';
// 主画面、比倍、小玛莉的逐帧渲染
function drawMain(t,dt){
  const active=line>=0&&t<lineEnd;
  const hits=outcome.hits;
  let hit=null;
  if(hits.length&&!active){
    const index=Math.floor(dt/2250)%hits.length;
    hit=hits[index];
    if(selectedHit!==index){
      selectedHit=index;
      if(hit.icon)sound('Icon_0'+hit.icon+'_Win_winsound',false,.46);
    }
  }
  const track=active?line:hit?.line;
  const show=active?Rules.lines[line]:hit?.ids;
  const frame=Math.floor(dt/66);
  ctx.fillStyle='#352113';ctx.fillRect(303,135,945,415);
  board.forEach((n,i)=>{
    const col=i%5,row=Math.floor(i/5),x=411+col*183.5,y=209+row*136;
    const scrolling=state==='spin'&&dt<680+col*205;
    const picked=show?.includes(i);
    const base=icon(n,show&&!picked?'b':'a');
    if(scrolling){
      const offset=(dt*2.2+col*55)%136;
      const index=Math.floor((dt*2.2+col*55)/136);
      ctx.save();ctx.beginPath();ctx.rect(x-94,y-70,188,140);ctx.clip();
      for(let j=-1;j<=0;j++)draw('GUNDONG_'+(1+(index+row-j+3*col)%9),x,y+offset+j*136,190,139);
      ctx.restore();
    }else{
      draw(base,x,y,189,142);
      if(picked&&hit){
        sequence('Ha_0'+n+'_1',Math.floor(dt/72),winFrames[n],x,y,187,141);
      }
    }
  });
  draw('bg-main',779,360);
  draw('machine1-'+(1+Math.floor(t/135)%6),370,83,187,103);
  const k=1+Math.floor(t/120)%25;
  draw('machine2-'+(k===4?3:k),1185,83,199,103);
  if(state==='reward' && dt>420){
    sequence('longGuo',Math.floor((dt-420)/35),48,779,376,580,426);
  }
  if(track>=0){
    draw('line_0'+(track+1),779,[345,210,480,340,350,313,377,389,299][track]);
  }
  if(show)for(const i of show)draw('BORDER_0'+(1+frame%5),411+i%5*183.5,209+Math.floor(i/5)*136,183,139);
  lineY.forEach((y,i)=>{
    for(const x of [279,1279])draw((i+1)+'-'+(track===i?2:1),x,y,i>=7?34:39,i>=7?34:39);
  });
  if(active)notice('第 '+(line+1)+' 条派彩线');
  else if(state==='reward')notice('小玛莉  × '+outcome.bonus);
  else if(hit)notice((hit.line<0?'全盘':'第 '+(hit.line+1)+' 线')+'   × '+hit.mult+'    +'+(hit.mult*bet*(hit.line<0?9:1)));
  else if(state==='idle'&&credit<total())notice(broke()?'积分不足，请投币':'积分不足，请降低押注');
  else{
    const text=state==='spin'?'good-luck':state==='win'?'collect':auto?'auto-'+(22+Math.floor(t/180)%3):'press-start';
    draw('tip-'+text,779,129);
  }
  number(credit,337,600,206);number(showScore(),619,600,205);
  number(9,842,600,80);number(bet,1006,600,80);number(total(),1235,600,207);
}
function drawDice(t,dt){
  draw('bg-dice',779,360);
  if(state==='roll')draw('Jb_03',779,511);

  const reveal=state==='revealed',rolling=state==='roll';
  if(reveal&&dt>680&&!dice.spoken){dice.spoken=true;sound(dice.hit?'fx_dice_win':'fx_dice_lose')}
  const index=rolling?1:reveal?(dice.hit?2:3):0;
  const frame=Math.floor(dt/83);
  for(const [name,x,counts] of [['left',493,[29,31,31,27]],['right',1041,[29,18,26,31]],['boss',779,[25,14,15,26]]]){
    const key=name==='boss'?'boss-'+index:name+'_'+index+'_';
    const n=rolling?Math.min(counts[index],frame+1):1+frame%counts[index];
    sequence(key,n-1,counts[index],x,name==='boss'?272:267);
  }
  history.forEach((v,i)=>draw('Je_0'+('小和大'.indexOf(v)+1),555+i*64,48,62,66));
  if(reveal){
    draw('Jg_0'+dice.a,738,414);draw('Jg_0'+dice.b,820,414);
    label(dice.a+' + '+dice.b+'   '+dice.side+(dice.hit?'  × '+dice.mult:'  未猜中'),779,111,30);
    if(dice.hit&&dt>640)draw('Jf_01',779,321,278,57);
  }else if(rolling)draw('Jf_03',779,127,237,40);
  if(dice.pick){
    const multiplier=reveal&&dice.hit?dice.mult:1;
    const f=1+Math.min(multiplier===1?3:6,Math.floor(dt/95));
    draw('bet-'+sideKey[dice.pick]+'-'+multiplier+' ('+f+')',489+'小和大'.indexOf(dice.pick)*288,503);
  }
  number(credit,439,618,153);number(score,814,618,156);number(dice.stake,1202,618,153);
}
function ringPos(i){
  if(i<7)return [337+i*147,88];
  if(i<12)return [1219,88+(i-6)*93];
  if(i<19)return [1219-(i-12)*147,646];
  return [337,646-(i-18)*93];
}
function drawBonus(t,dt){
  const running=state==='bonus';
  const progress=Math.min(1,dt/2250);
  const pos=running?(bonus.start+Math.floor(bonus.steps*(1-(1-progress)**1.6)))%24:bonus.slot;
  const symbol=Rules.ring[pos];
  const [x,y]=ringPos(pos);
  bonus.icons.forEach((num,i)=>{
    const spinning=running&&dt<900+i*320;
    const cx=511+i*178;
    draw(spinning?'GUNDONG_'+(1+(i+Math.floor(t/61))%8):icon(num),cx,468,177,138);
  });
  draw('bg-bonus',779,360);
  if(!running&&bonus.result.extra)draw('Pd_0'+(bonus.result.extra===500?2:bonus.icons[0]===bonus.icons[1]?1:3),bonus.result.extra===500?779:bonus.icons[0]===bonus.icons[1]?541:1015,380);
  draw('Pb_0'+(9-symbol),x,y,pos===3?136:138,pos===3?114:87);
  if(!running){
    bonus.icons.forEach((num,i)=>{
      if(num===symbol||bonus.result.extra&&bonus.icons.filter(a=>a===num).length>=3)
        draw('BORDER_0'+(1+Math.floor(t/75)%5),511+i*178,468,171,128);
    });
    label((symbol?'':'EXIT  ')+(bonus.add?'+'+bonus.add:symbol?'再来一次':''),779,281,29);
  }
  label(bonus.left,817,331,27);
  label(credit,605,565);label(score,869,565);label(total(),1058,565);
}
function render(t){
  requestAnimationFrame(render);
  // 打开面板时游戏时间停在 menuStart，画面照常重绘
  if(menuStart)t=menuStart;
  else window.ShuihuWallet?.tick(t);
  const dt=Math.max(0,t-since);
  ctx.clearRect(0,0,1558,720);
  if(dice)drawDice(t,dt);
  else if(bonus)drawBonus(t,dt);
  else drawMain(t,dt);
  hits=[];
  drawControls();
  if(panel)drawPanel();
  updateCursor();
}
