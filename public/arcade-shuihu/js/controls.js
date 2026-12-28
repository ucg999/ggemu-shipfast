'use strict';
// 底部按钮与线路按钮（每帧绘制，同时登记点击区域）
const buttonImage={
  最大押注:'btn-max-bet',押注:'btn-bet',半比:'btn-half',比倍:'btn-gamble',双比:'btn-double',
  手动:'btn-manual',自动:'btn-auto',开始:'btn-start',得分:'btn-collect',全停:'btn-stop'
};
const lineY=[345,210,480,165,525,255,435,287,403];
function drawControls(){
  button(mute?'开启声音':'关闭声音',mute?'btn-sound-off':'btn-sound-on',bonus?1290:1230,bonus?25:45,bonus?41:62,bonus?41:62,()=>{
    mute=!mute;hush();if(!mute)sound('fx_bet');save();
  });
  button('说明','btn-help',bonus?1340:1320,bonus?25:45,bonus?51:79,bonus?43:68,()=>book(1));
  if(dice){
    ['小','和','大'].forEach((side,i)=>{
      button(side,'btn-'+sideKey[side],539+i*240,680,110,73,()=>guess(side),state==='choose');
      if(state==='choose')button('押'+side,'',489+i*288,514,260,110,()=>guess(side));
    });
    button('得分','btn-collect',1160,679,80,80,cash,state==='choose');
    return;
  }
  if(bonus){
    button('停止转动','',779,472,680,125,stopBonus,state==='bonus');
    if(state==='bonus')button('全停','btn-stop',895,332,60,60,stopBonus);
    return;
  }
  const idle=state==='idle',win=state==='win';
  lineY.forEach((y,i)=>[279,1279].forEach(x=>button('第'+(i+1)+'线','',x,y,50,Math.min(42,i===7||i===8?32:40),()=>preview(i))));
  const list=[
    ['最大押注',()=>wager(bets.at(-1)),idle],
    ['押注',()=>wager(bets[(bets.indexOf(bet)+1)%bets.length]),idle],
    // 比倍按钮始终正常显示，能不能按由 compare 判断
    ['半比',()=>compare(.5),true],['比倍',()=>compare(1),true],
    ['双比',()=>compare(2),true],
    [auto?'手动':'自动',toggleAuto,state!=='reward'&&!demo]
  ];
  list.forEach(([name,fn,enabled],i)=>button(name,buttonImage[name],271+i*176.4,673,110,75,fn,enabled));
  const name=idle?'开始':win?'得分':state==='reward'?'开始':'全停';
  button(name,buttonImage[name],1302,670,100,100,primary);
}
