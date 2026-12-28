'use strict';
// 游戏流程：转动、结算、比倍、小玛莉
function change(mode,delay=0){
  state=mode;since=now();due=delay?since+delay:0;
  selectedHit=-1;line=-1;
}
function cash(){
  if(state!=='win' && state!=='choose')return;
  credit+=score;score=0;outcome=empty();dice=null;
  hush();sound('fx_collect');
  change('idle',auto?450:0);save();
}
function wager(value){
  if(state!=='idle')return;
  bet=value;save();sound('fx_bet');
}
function toggleAuto(){
  auto=!auto;
  if(auto && state==='idle')spin();
  else if(auto && state==='win')cash();
}
function spin(){
  if(state!=='idle')return;
  if(credit<total()){auto=false;return}
  if(!ShuihuWallet.canStart()){auto=false;return}
  credit-=total();score=0;outcome=empty();hush();
  board=Rules.roll();
  spinAudio=sound('gundong_1',true,.45);
  change('spin',1520);save();
}
function finish(){
  if(state!=='spin')return;
  silence(spinAudio);
  sound('fx_reel_stop',false,.55);
  outcome=Rules.evaluate(board,bet);
  score=outcome.win;
  if(!outcome.hits.length){
    change('idle',auto?480:0);
  }else{
    const go=outcome.bonus>0;
    change(go?'reward':'win',go?2100:auto?2100:0);
  }
  save();
}
// 连最低押注都不够时，按开始键重新领取积分
const broke=()=>!demo&&credit<bets[0]*9;

function primary(){
  if(state==='idle'){
    spin();
  }
  else if(state==='spin')finish();
  else if(state==='win'||state==='choose')cash();
  else if(state==='reward')enterBonus();
  else if(state==='bonus')stopBonus();
}
function compare(factor){
  if(state!=='win'||!score)return;
  const amount=factor===.5?Math.ceil(score/2):score*factor;
  if(amount>credit+score)return;
  credit+=score-amount;score=amount;auto=false;
  dice={stake:amount};hush();sound('dice_cup');
  change('choose');save();
}
function guess(side){
  if(state!=='choose')return;
  const a=1+random(6),b=1+random(6);
  const result=Rules.dice(a,b);
  dice={...result,a,b,pick:side,stake:score};
  score=0;save();
  sound('fx_dice_roll-'+(1+random(5)));change('roll',1480);
}
function settleDice(){
  dice.hit=dice.side===dice.pick;
  score=dice.hit?dice.stake*dice.mult:0;
  history=[...history,dice.side].slice(-8);
  hush();sound('fx_'+(dice.a+dice.b)+'dian');
  change('revealed',2600);save();
}
function enterBonus(){
  bonus={left:outcome.bonus,slot:0,icons:[1,2,3,4]};
  outcome=empty();hush();sound('fx_bonus_start');startBonus();
}
function startBonus(){
  bonus.icons=Array.from({length:4},()=>1+random(8));
  bonus.start=bonus.slot;bonus.slot=random(24);
  bonus.steps=48+(bonus.slot-bonus.start+24)%24;
  change('bonus',2250);
}
function stopBonus(){
  if(state!=='bonus')return;
  const result=Rules.bonus(bonus.icons,bonus.slot);
  bonus.result=result;bonus.add=result.mult*bet;
  score+=bonus.add;
  if(!result.match)bonus.left--;
  sound(result.mult?'fx_bonus_win':'fx_reel_stop',false,.4);
  change('bonusEnd',1450);save();
}
function tick(t){
  if(!due||t<due)return;
  due=0;
  switch(state){
    case 'idle':if(auto)spin();break;
    case 'spin':finish();break;
    case 'reward':enterBonus();break;
    case 'win':if(auto)cash();break;
    case 'roll':settleDice();break;
    case 'revealed':
      dice=null;outcome=empty();
      change(score?'win':'idle');break;
    case 'bonus':stopBonus();break;
    case 'bonusEnd':
      if(bonus.left)startBonus();
      else{bonus=null;change(score?'win':'idle',auto?1400:0)}
  }
}
function preview(i){
  if(state==='spin')return;
  line=i;lineEnd=now()+1700;sound('fx_line_select',false,.35);
}
