(function(){
 'use strict';
 // Dino World cde_23a: native player table B274/180; enemy pool C8F4/E0.
 // Observes native RAM; movement/combat/coins all go through real input ports.
 var BASE=0xffb274,STEP=0x180;
 function bot(){return {pressureUntil:-1,pressureDir:0,pressureSerial:0,nextPressure:0,enabled:true,joinMode:'random',seed:((Date.now()^Math.floor(Math.random()*4294967296))>>>0)||1,reservedCoins:0,coinDue:-1,coinUntil:-1,joinAt:-1,joinDue:-1,steps:0,direction:1,pad:0,target:0,nextDecision:0,nextPunch:0,punchUntil:-1,previousHp:0,movePad:0,weaponTarget:0,motionAt:-1000,nextMotion:0,motionCount:0,specialPending:-1,specialCount:0,lastHit:-1000,hitChain:0,specialUntil:-1,nextSpecial:0,jumpAt:-1000,jumpDir:1,jumpFireAt:-1,kickCount:0,nextJump:0,dashAt:-1000,dashDir:1,dashStyle:0,dashSerial:0,dashFireAt:-1,runPunchCount:0,runJumpCount:0,nextDash:0,runAt:-1000,runDir:1,nextRun:0,runCount:0,followUntil:0,mode:'waiting'};}
 function makeState(){return {policyVersion:3,humanSlot:1,enabled:true,players:[bot(),bot()]};}
 function getBot(m,p){return m&&m.companionState&&p>=2&&p<=3?m.companionState.players[p-2]:null;}
 function rnd(s,n){var x=s.seed>>>0||1;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed%n;}
 function actor(b,at){return {at:at,flag:b.read8(at),phase:b.read8(at+4),hp:b.read16(at+0x6c),x:b.read16(at+8),y:b.read16(at+16)};}
 function alive(a){return a.flag>0&&a.flag<4&&a.phase===2&&a.hp>0&&a.hp<1024;}
 function applySlot(m,p,pad,start){if(!m||p<1||p>3)return;if(p<=2){var shift=p===1?0:8,mask=255<<shift,bit=p===1?16:32;m.bus.in1=(m.bus.in1&~mask)|((255^(pad&63))<<shift);m.bus.system8=(m.bus.system8|bit)&~(start?bit:0);}else m.bus.in2=(m.bus.in2&64)|(63^(pad&63))|(start?0:128);}
 function coinSlot(m,p,on){if(!m||p<1||p>3)return;var key=p<=2?'system8':'in2',bit=p<=2?1<<(p-1):64;if(on)m.bus[key]&=~bit;else m.bus[key]|=bit;}
 function queueCoin(m,p){var s=getBot(m,p);if(!s)return false;s.reservedCoins++;if(s.reservedCoins===1)s.coinDue=m.bus.frame+(s.joinMode==='random'&&!alive(actor(m.bus,BASE+(p-1)*STEP))?900+rnd(s,901):1);return true;}
 function tickCoin(m,s,p){var f=m.bus.frame;if(s.coinUntil>=0){coinSlot(m,p,f<s.coinUntil);if(f<s.coinUntil)return;s.coinUntil=-1;s.coinDue=Math.max(s.coinDue,f+4);}if(s.enabled&&s.reservedCoins>0&&alive(actor(m.bus,BASE))&&f>=s.coinDue){s.reservedCoins--;s.coinUntil=f+12;s.coinDue=f+16;s.joinDue=f;coinSlot(m,p,true);}}
 function target(b,at){var a=actor(b,at);return alive(a)?a:null;}
 function follow(me,lead,p){var dx=lead.x+(p===2?-28:28)-me.x,dy=lead.y+(p===2?16:-16)-me.y,pad=0;if(Math.abs(dx)>20)pad|=dx>0?1:2;if(Math.abs(dy)>7)pad|=dy>0?8:4;return pad;}
 function weapon(m,b,s,me,p){
  if(b.read16(me.at+0xb6))return null;
  // Native pickup list built by the original collision code (5AA2).
  var count=b.read16(0xffe9ee),list=0xff0000|b.read16(0xffe9f0),best=null,cost=1e9;
  if(count>96||list<0xff8000||list+count*2>0x1000000)return null;
  for(var i=0;i<count;i++){var at=0xff0000|b.read16(list+i*2),code=b.read16(at+0xa0);
   if(at<0xff8000||at>0xfffe00||b.read8(at)!==1||b.read8(at+4)!==2||b.read8(at+5)!==0||code<1||code>=0x20a)continue;
   var item=actor(b,at),dx=item.x-me.x,dy=item.y-me.y,d=Math.abs(dx)+Math.abs(dy)*3;
   if(Math.abs(dx)>200||Math.abs(dy)>70)continue;
   var mate=getBot(m,p===2?3:2);if(mate&&mate.weaponTarget===at&&at!==s.weaponTarget)continue;
   if(d<cost){cost=d;best=item;}
  }return best;
 }
 function tickBot(m,s,p){var b=m.bus,f=b.frame,me=actor(b,BASE+(p-1)*STEP),lead=actor(b,BASE);
  if(!alive(me)){s.pressureUntil=-1;
   applySlot(m,p,0,false);s.target=0;s.movePad=0;s.padOutput=0;s.dashAt=-1000;s.runAt=-1000;s.motionAt=-1000;s.weaponTarget=0;
   if(!alive(lead)){s.joinAt=-1;s.mode='waiting';return;}
   if(s.reservedCoins>0){s.mode='waiting-random';return;}
   if(s.joinDue<0){var credit=b.read8(0xff847d+(p-1)*16);if(!credit||credit>99){s.mode='waiting-credit';return;}s.joinDue=s.joinMode==='immediate'?f:f+900+rnd(s,901);}if(f<s.joinDue){s.mode='waiting-random';return;}
   if(s.joinAt<0){s.joinAt=f;s.steps=1+rnd(s,4);s.direction=rnd(s,2)?1:2;}
   var phase=f-s.joinAt,pad=0;for(var c=0;c<s.steps;c++)if(phase>=60+c*24&&phase<68+c*24)pad=s.direction;
   if(phase>=180&&phase<188||phase>=240&&phase<248||phase>=320&&phase<328)pad=16;
   applySlot(m,p,pad,phase<12);s.mode='joining';if(phase>420){s.joinAt=-1;s.joinDue=-1;}return;
  }
  s.joinAt=-1;s.joinDue=-1;
  var ownSpecial=b.read8(me.at+0xc8)===17||b.read16(me.at+6)===14;
  if(s.previousHp>me.hp&&!ownSpecial&&f>=s.specialUntil){s.hitChain=f-s.lastHit<210?s.hitChain+1:1;s.lastHit=f;s.pressureUntil=-1;s.dashAt=-1000;s.runAt=-1000;s.motionAt=-1000;s.jumpAt=-1000;}
  s.previousHp=me.hp;
  if(s.specialPending>=0&&ownSpecial){s.specialPending=-1;s.specialUntil=f+45;s.nextSpecial=f+100;s.specialCount=(s.specialCount||0)+1;s.hitChain=0;}
  if(s.hitChain>=2&&f>=s.nextSpecial&&me.hp>1&&s.specialPending<0){s.specialPending=f;s.nextSpecial=f+90;s.hitChain=0;s.motionAt=-1000;s.dashAt=-1000;s.jumpAt=-1000;}
  if(f<s.followUntil&&alive(lead)){s.movePad=follow(me,lead,p);s.padOutput=s.movePad;s.target=0;s.dashAt=-1000;s.runAt=-1000;s.motionAt=-1000;s.weaponTarget=0;s.pressureUntil=-1;s.mode='regrouping';applySlot(m,p,s.movePad,false);return;}
  if(f>=s.nextDecision){s.nextDecision=f+2;s.movePad=0;var best=null,cost=1e9;
   for(var at=0xffc8f4;at<0xffddf4;at+=224){var e=target(b,at);if(!e)continue;var dx=e.x-me.x,dy=e.y-me.y;if(Math.abs(dx)>500)continue;var score=Math.abs(dx)+Math.abs(dy)*4,mate=getBot(m,p===2?3:2);if(s.supportLevel&&alive(lead))score+=(Math.abs(e.x-lead.x)+Math.abs(e.y-lead.y)*3)*s.supportLevel*.12;if(mate&&mate.target===at&&Math.abs(dx)>80)score+=65;if(at===s.target)score-=8;if(score<cost){cost=score;best=e;}}
   s.target=best?best.at:0;var dx=(best?best.x:lead.x+(s.supportLevel?(p===2?-32:32):65))-me.x,dy=(best?best.y:lead.y+(p===2?16:-16))-me.y,dir=dx>=0?1:2;
   s.mode=best?'fighting':'advancing';s.attack=false;s.weaponTarget=0;
   if(Math.abs(dy)>5)s.movePad|=dy>0?8:4;if(Math.abs(dx)>(best?32:24))s.movePad|=dir;
   var face=b.read8(me.at+0x24)?1:2;s.turnOnly=!!best&&face!==dir&&Math.abs(dx)>5;
   if(s.turnOnly)s.movePad|=dir;
   if(best&&Math.abs(dx)<70&&Math.abs(dy)<12&&!s.turnOnly)s.attack=true;
   var activeSequence=f<s.pressureUntil||f-s.jumpAt<65||f-s.dashAt<65||f-s.motionAt<12||f-s.runAt<60;
   var item=activeSequence?null:weapon(m,b,s,me,p);
   if(item&&(!best||Math.abs(dx)>175||Math.abs(dy)>38||Math.abs(item.x-me.x)<18&&Math.abs(item.y-me.y)<5&&Math.abs(dx)>65)){
    s.weaponTarget=item.at;s.target=0;s.pressureUntil=-1;s.mode='picking-weapon';s.attack=false;s.turnOnly=false;s.movePad=0;s.dashAt=-1000;s.runAt=-1000;s.motionAt=-1000;s.jumpAt=-1000;
    var wx=item.x-me.x,wy=item.y-me.y;if(Math.abs(wx)>10)s.movePad|=wx>0?1:2;if(Math.abs(wy)>2)s.movePad|=wy>0?8:4;
    if(Math.abs(wx)<15&&Math.abs(wy)<5)s.attack=true;
   }
   var grounded=b.read16(me.at+0xc)===0,free=b.read8(me.at+5)===0&&b.read8(me.at+6)===0;
   // Close open ground by running before selecting a mid-range jumping move.
   if(!s.weaponTarget&&!activeSequence&&free&&grounded&&s.specialPending<0&&f>=s.specialUntil&&f-s.lastHit>25&&f>=s.nextRun&&b.read16(me.at+0xb6)!==0x20a&&Math.abs(dx)>(best?105:80)&&Math.abs(dy)<28&&!(best&&!b.read16(me.at+0xb6)&&Math.abs(dx)>175&&Math.abs(dx)<265&&Math.abs(dy)<12&&f>=s.nextDash)){s.runAt=f;s.runDir=dir;s.nextRun=f+75;s.runCount=(s.runCount||0)+1;activeSequence=true;s.motionAt=-1000;s.dashAt=-1000;s.jumpAt=-1000;}
   if(!s.weaponTarget&&best&&free&&grounded&&!activeSequence&&!s.turnOnly&&s.specialPending<0&&f>=s.specialUntil&&f-s.lastHit>35){
    // Long kick is a distinct mid-range choice, including while holding a normal weapon.
    // Do not let pickup decisions or another move replace it after takeoff.
    if(b.read16(me.at+0xb6)!==0x20a&&Math.abs(dx)>65&&Math.abs(dx)<175&&Math.abs(dy)<16&&f>=s.nextJump){s.jumpAt=f;s.jumpDir=dir;s.jumpFireAt=-1;s.nextJump=f+160+rnd(s,81);s.dashAt=-1000;s.runAt=-1000;s.motionAt=-1000;}
    else if(!b.read16(me.at+0xb6)){
     if(Math.abs(dx)>18&&Math.abs(dx)<85&&Math.abs(dy)<10&&f>=s.nextMotion){s.motionAt=f;s.nextMotion=f+200+rnd(s,121);s.dashAt=-1000;s.jumpAt=-1000;}
     else if(Math.abs(dx)>130&&Math.abs(dx)<265&&Math.abs(dy)<12&&f>=s.nextDash){s.dashAt=f;s.dashDir=dir;s.dashStyle=(s.dashSerial||0)%2;s.dashSerial=(s.dashSerial||0)+1;s.dashFireAt=-1;s.nextDash=f+170+rnd(s,121);s.jumpAt=-1000;}
    }
   }
   if(s.attack&&free&&grounded&&f-s.motionAt>=12&&f-s.dashAt>=65&&f-s.jumpAt>=65&&!activeSequence&&!s.turnOnly&&b.read16(me.at+0xb6)!==0x20a&&s.specialPending<0&&f>=s.specialUntil&&f>=s.nextPressure){
    var style=(s.pressureSerial||0)%3;s.pressureSerial=(s.pressureSerial||0)+1;s.nextPressure=f+75+rnd(s,46);
    if(style){s.pressureDir=style===1?4:8;s.pressureUntil=f+30;s.nextPunch=f;}
   }
   if(!s.weaponTarget&&!activeSequence&&free&&grounded&&!s.turnOnly&&s.specialPending<0&&f>=s.specialUntil&&f-s.jumpAt>65&&f-s.dashAt>65&&f-s.motionAt>12&&f-s.lastHit>30&&f>=s.nextRun&&b.read16(me.at+0xb6)!==0x20a&&Math.abs(dx)>(best?175:95)&&Math.abs(dy)<24){s.runAt=f;s.runDir=dir;s.nextRun=f+55;s.runCount=(s.runCount||0)+1;}
  }
  var pad=s.movePad||0,air=f-s.jumpAt,dash=f-s.dashAt,motion=f-s.motionAt;
  if(s.specialPending>=0){var attempt=f-s.specialPending;s.mode='special';pad=attempt%6<3?48:0;if(attempt>60)s.specialPending=-1;}
  else if(motion>=0&&motion<12&&s.target){s.mode='down-up-punch';if(motion<2)pad=0;else if(motion<4)pad=4;else if(motion===4)pad=0;else if(motion<7)pad=8;else if(motion<10)pad=24;else pad=0;
   if(b.read16(me.at+6)===0x430){s.motionCount=(s.motionCount||0)+1;s.motionAt=-1000;}
  }
  else if(dash>=0&&dash<65){
   var action=b.read16(me.at+6);s.mode=s.dashStyle?'run-jump-punch':'running-attack';
   if(dash<2)pad=0;else if(dash<5)pad=s.dashDir;else if(dash<8)pad=0;
   else if(!s.dashStyle){
    if(s.dashFireAt<0&&action===512&&dash>=15){s.dashFireAt=f;s.runPunchCount=(s.runPunchCount||0)+1;}
    pad=s.dashDir|(s.dashFireAt>=0&&f-s.dashFireAt<3?16:0);
    if(s.dashFireAt>=0&&f-s.dashFireAt>22)s.dashAt=-1000;
   }else{
    if(dash>=14&&dash<17)pad=s.dashDir|32;
    else{var jumpHeight=b.read16(me.at+12)-b.read16(me.at+84)-b.read16(me.at+86);
     if(s.dashFireAt<0&&action===0x408&&jumpHeight>=24){s.dashFireAt=f;s.runJumpCount=(s.runJumpCount||0)+1;}
     pad=s.dashDir|(s.dashFireAt>=0&&f-s.dashFireAt<3?16:0);
    }
   }
  }
  else if(air>=0&&air<65){
   s.mode='diagonal-long-kick';if(!s.kickConfirmed&&b.read16(me.at+6)===0x40c){s.kickConfirmed=true;s.kickCount=(s.kickCount||0)+1;}var height=b.read16(me.at+12)-b.read16(me.at+84)-b.read16(me.at+86);
   if(air<3)pad=s.jumpDir|32;
   else{if(s.jumpFireAt<0&&b.read16(me.at+6)===0x400&&height>=40){s.jumpFireAt=f;s.kickConfirmed=false;}
    pad=s.jumpDir|(s.jumpFireAt>=0&&f-s.jumpFireAt<3?20:0);
   }
   if(air>12&&height===0)s.jumpAt=-1000;
  }
  else if(f-s.runAt>=0&&f-s.runAt<60){
   var run=f-s.runAt,goal=s.target?target(b,s.target):null,goalX=goal?goal.x:lead.x+65,goalY=goal?goal.y:lead.y+(p===2?16:-16),rx=goalX-me.x,ry=goalY-me.y;
   s.mode=goal?'running-to-enemy':'running-follow';
   if(run<2)pad=0;else if(run<4)pad=s.runDir;else if(run<6)pad=0;
   else if(Math.abs(rx)<(goal?45:28)||Math.abs(ry)>38||Math.abs(rx)>8&&(rx>0?1:2)!==s.runDir){s.runAt=-1000;s.nextDecision=f;pad=0;}
   else pad=s.runDir|(Math.abs(ry)>7?(ry>0?8:4):0);
  }
  else if(f<s.pressureUntil&&s.target&&!s.weaponTarget){
   var pressureEnemy=target(b,s.target);
   if(s.turnOnly||b.read16(me.at+0xb6)===0x20a||!pressureEnemy||Math.abs(pressureEnemy.x-me.x)>85||Math.abs(pressureEnemy.y-me.y)>26||b.read16(me.at+0xc)!==0){s.pressureUntil=-1;pad=0;}
   else{s.mode=s.pressureDir===4?'down-rapid-punch':'up-rapid-punch';pad=s.pressureDir;if(f>=s.nextPunch){s.punchUntil=f+2;s.nextPunch=f+6;}if(f<s.punchUntil)pad|=16;}
  }
  else if(s.attack&&!s.turnOnly){if(f>=s.nextPunch){s.punchUntil=f+2;s.nextPunch=f+6;}if(f<s.punchUntil)pad|=16;}
  s.padOutput=pad;applySlot(m,p,pad,false);
 }
 function release(m){for(var p=2;p<=3;p++)applySlot(m,p,0,false);}
 function tick(m){if(!m||!m.companionState)return;for(var p=2;p<=3;p++){var s=getBot(m,p);if(window.UcgCompanionGate&&!window.UcgCompanionGate.allow(p,window.ARCADE_COMPANION.websiteSlots(m).includes(p))){window.ARCADE_COMPANION.applySlot(m,p,0,false);continue;}tickCoin(m,s,p);if(s.enabled)tickBot(m,s,p);else applySlot(m,p,0,false);}}
 function setMode(m,mode,p){var s=getBot(m,p||2);if(!s)return 'off';if(['random','immediate','off'].indexOf(mode)<0)mode='random';s.joinMode=mode;s.enabled=mode!=='off';s.joinAt=-1;s.pressureUntil=-1;s.followUntil=0;s.dashAt=-1000;s.jumpAt=-1000;s.motionAt=-1000;s.specialPending=-1;s.weaponTarget=0;if(mode==='immediate'&&s.reservedCoins>0)s.coinDue=m.bus.frame;applySlot(m,p||2,0,false);m.companionState.enabled=m.companionState.players.some(function(v){return v.enabled;});return mode;}
 function recoverAll(m){var out={reset:0,rescue:0};if(!m)return out;for(var p=2;p<=3;p++){var s=getBot(m,p);if(!s.enabled)continue;applySlot(m,p,0,false);s.nextDecision=m.bus.frame;s.pad=0;s.movePad=0;s.padOutput=0;s.target=0;s.weaponTarget=0;s.pressureUntil=-1;s.motionAt=-1000;s.specialPending=-1;s.nextPunch=m.bus.frame;s.punchUntil=-1;s.specialUntil=-1;s.jumpAt=-1000;s.dashAt=-1000;s.runAt=-1000;s.joinAt=-1;s.followUntil=alive(actor(m.bus,BASE+(p-1)*STEP))?m.bus.frame+180:0;out.reset++;if(s.followUntil)out.rescue++;}return out;}
 window.ARCADE_COMPANION={makeState:makeState,tick:tick,release:release,setEnabled:function(m,on){for(var p=2;p<=3;p++)setMode(m,on?'random':'off',p);return !!on;},setMode:setMode,getBot:getBot,recoverAll:recoverAll,queueCoin:queueCoin,humanSlot:function(){return 1;},physicalSlot:function(m,p){return p;},applySlot:applySlot,coinSlot:coinSlot};
 window.ARCADE_COMPANION.websiteSlots=function(machine){
  var players=[1];
  for(var player=2;player<=3;player++){
   var slot=player;
   if(alive(actor(machine.bus,BASE+(slot-1)*STEP)))players.push(player);
  }
  return players;
 };
})();




