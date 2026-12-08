(function(){
 'use strict';
 // Knights World kr_23e.8f: 6B22 object pools; AD6C native join flow.
 // RAM is observed only. All game actions use the original virtual input ports.
 var P1=0xffab9c,STRIDE=0x120;
 function bot(){return {enabled:true,joinMode:'random',seed:((Date.now()^Math.floor(Math.random()*4294967296))>>>0)||1234567,coinQueued:false,reservedCoins:0,coinDue:-1,coinUntil:-1,joinAt:-1,joinDue:-1,nextDecision:0,nextPunch:0,punchUntil:0,pad:0,target:0,previousHp:0,hitChain:0,lastHit:-1000,nextSpecial:0,specialUntil:-1,jumpAt:-1000,nextJump:0,guardAt:-1000,guardJumpAt:-1,guardDir:1,guardHop:false,nextGuard:0,guardCount:0,guardHopCount:0,counterUntil:-1,mountTarget:0,mountSince:0,mountJumpAt:-1000,nextMountJump:0,ignoredHorse:0,ignoreHorseUntil:0,mounted:false,followUntil:0,strikeKind:'',strikeAt:-1000,strikeDir:1,strikeTarget:0,nextStrike:0,strikeCount:0,mode:'waiting'};}
 function makeState(){return {policyVersion:2,humanSlot:1,enabled:true,players:[bot(),bot()]};}
 function getBot(m,p){return m&&m.companionState&&p>=2&&p<=3?m.companionState.players[p-2]:null;}
 function rnd(s,n){var x=s.seed>>>0||1234567;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed%n;}
 function applySlot(m,slot,pad,start){if(!m||slot<1||slot>3)return;if(slot<=2){var shift=slot===1?0:8,mask=255<<shift,bit=slot===1?16:32;m.bus.in1=(m.bus.in1&~mask)|((255^(pad&63))<<shift);m.bus.system8=(m.bus.system8|bit)&~(start?bit:0);}else m.bus.in2=(m.bus.in2&64)|(63^(pad&63))|(start?0:128);}
 function coinSlot(m,slot,down){if(!m||slot<1||slot>3)return;var mask=slot<=2?1<<(slot-1):64,key=slot<=2?'system8':'in2';if(down)m.bus[key]&=~mask;else m.bus[key]|=mask;}
 function actor(b,at){var x=b.read16(at+16);return {at:at,flag:b.read8(at),hp:b.read16(at+8),x:x&32768?x-65536:x,y:b.read16(at+24)};}
 function alive(a){return !!(a.flag&3)&&a.hp>0&&a.hp<1024&&a.y<2048;}
 function queueCoin(m,p){var s=getBot(m,p);if(!s)return false;s.reservedCoins++;s.coinQueued=true;if(s.reservedCoins===1)s.coinDue=m.bus.frame+(!alive(actor(m.bus,P1+(p-1)*STRIDE))&&s.joinMode==='random'?1200+rnd(s,2401):1);return true;}
 function tickCoin(m,s,p){var f=m.bus.frame;if(s.coinUntil>=0){coinSlot(m,p,f<s.coinUntil);if(f<s.coinUntil)return;s.coinUntil=-1;s.coinDue=Math.max(s.coinDue,f+4);}if(s.coinQueued&&s.enabled&&alive(actor(m.bus,P1))&&f>=s.coinDue){s.reservedCoins--;s.coinQueued=s.reservedCoins>0;s.coinUntil=f+12;s.coinDue=f+16;s.joinDue=f;coinSlot(m,p,true);}}
 function enemy(b,at){var a=actor(b,at),kind=b.read8(at+14);return (kind===1||kind===6)&&b.read8(at+15)!==24&&!horseBody(b,at)&&(a.flag&3)&&a.hp>0&&a.hp<32768&&a.y<2048?a:null;}
 function horseBody(b,at){return (at===0xffe1fc||at===0xffe2bc)&&(b.read8(at)&3)&&b.read8(at+15)<=1;}
 function riding(b,at){var stage=b.read8(at+0x5c),horse=0xff0000|b.read16(at+0x3c);return (stage===1||stage===2)&&horseBody(b,horse)&&((stage===1&&b.read8(horse+12)===1&&b.read16(horse+0x3c)===(at&65535))||(stage===2&&b.read8(horse+12)===2));}
 function freeHorse(b,at){return horseBody(b,at)&&b.read8(at+12)===0&&b.read8(at+2)===2;}
 function horseGoal(m,s,p,me,f){var b=m.bus,best=null,cost=1e9,lead=actor(b,P1);
  for(var at=0xffe1fc;at<0xffe37c;at+=192){if(!freeHorse(b,at)||s.ignoredHorse===at&&f<s.ignoreHorseUntil)continue;var horse=actor(b,at),d=Math.abs(horse.x-me.x)+Math.abs(horse.y-me.y)*3;if(d>220)continue;
   var mate=getBot(m,p===2?3:2);if(mate&&mate.enabled&&mate.mountTarget===at)continue;
   var humanDistance=Math.abs(horse.x-lead.x)+Math.abs(horse.y-lead.y)*3;if(alive(lead)&&humanDistance<55&&humanDistance<d)continue;
   if(d<cost){cost=d;best=horse;}}
  if(best){if(s.mountTarget!==best.at)s.mountSince=f;else if(f-s.mountSince>240){s.ignoredHorse=best.at;s.ignoreHorseUntil=f+360;return null;}}return best;
 }
 function blocker(b,me,dir,range){for(var p=1;p<=3;p++){var a=actor(b,P1+(p-1)*STRIDE);if(a.at===me.at||!alive(a))continue;var dx=(a.x-me.x)*dir;if(dx>=-8&&dx<range&&Math.abs(a.y-me.y)<14)return a;}return null;}
 function guardInput(b,s,me,f){
  var phase=f-(typeof s.guardAt==='number'?s.guardAt:-1000);if(phase<0||phase>36)return null;
  var forward=s.guardDir>0?1:2,back=s.guardDir>0?2:1,action=b.read8(me.at+3);
  if(s.guardHop&&action===16&&phase>=10&&s.guardJumpAt<0){s.guardJumpAt=f;s.guardHopCount=(s.guardHopCount||0)+1;}
  if(s.guardJumpAt>=0){var hop=f-s.guardJumpAt;s.mode='guard-jump';if(hop<4)return back|32;if(hop<24)return back;s.guardAt=-1000;s.counterUntil=f+40;return 0;}
  if(phase>=24){s.guardAt=-1000;s.counterUntil=f+40;s.mode='counterattack';return 0;}
  s.mode='guarding';if(phase<2)return forward;if(phase===2)return 0;if(phase===3)return 16;return back|16;
 }
 function strikeInput(b,s,me,f){
  if(!s.strikeKind)return null;var phase=f-s.strikeAt,target=enemy(b,s.strikeTarget);
  if(phase<0||phase>42||s.mounted||!target||Math.abs(target.y-me.y)>26||b.read8(me.at+2)!==2||f-s.lastHit<2){s.strikeKind='';return null;}
  var forward=s.strikeDir>0?1:2;s.mode=s.strikeKind==='dash'?'dash-slash':'heavy-slash';
  if(s.strikeKind==='heavy'){if(phase<2)return forward;if(phase<4)return 0;if(phase===4)return 16;if(phase<14)return forward|16;if(phase<32)return 0;s.strikeKind='';s.nextDecision=f;return 0;}
  if(phase<2)return 0;if(phase<4)return forward;if(phase<7)return 0;if(phase<18)return forward;if(phase<24)return forward|16;if(phase<38)return 0;s.strikeKind='';s.nextDecision=f;return 0;
 }
 function tickBot(m,s,p){var b=m.bus,f=b.frame,at=P1+(p-1)*STRIDE,me=actor(b,at),lead=actor(b,P1),credit=b.read8(0xffa450+(p-1));
  if(!alive(me)){
   applySlot(m,p,0,false);s.target=0;s.pad=0;s.strikeKind='';s.guardAt=-1000;s.guardJumpAt=-1;
   if(!alive(lead)){s.mode='waiting';return;}
   if(s.coinQueued){s.mode='waiting-random';return;}
   if(s.joinAt<0){if(!credit||credit>99){s.mode='waiting-credit';s.joinDue=-1;return;}if(s.joinDue<0)s.joinDue=s.joinMode==='immediate'?f:f+1200+rnd(s,2401);if(f<s.joinDue){s.mode='waiting-random';return;}s.joinAt=f;s.steps=1+rnd(s,3);s.direction=rnd(s,2)?1:2;}
   var phase=f-s.joinAt,pad=0;
   for(var c=0;c<s.steps;c++)if(phase>=60+c*24&&phase<68+c*24)pad=s.direction;
   if(phase>=160&&phase<168||phase>=220&&phase<228||phase>=300&&phase<308)pad=16;
   applySlot(m,p,pad,phase<12);s.mode='joining';if(phase>420){s.joinAt=-1;s.joinDue=-1;}return;
  }
  s.joinAt=-1;s.joinDue=-1;s.mounted=riding(b,at);
  if(f<(s.followUntil||0)&&alive(lead)){var leadPad=(~b.in1)&15,heading=leadPad&2?-1:leadPad&1?1:(b.read8(P1+31)&32?-1:1),fx=lead.x-heading*32-me.x,fy=lead.y+(p===2?12:-12)-me.y,followPad=0;
   if(Math.abs(fx)>14)followPad|=fx>0?1:2;if(Math.abs(fy)>6)followPad|=fy>0?8:4;
   s.target=0;s.attack=false;s.mountTarget=0;s.guardAt=-1000;s.guardJumpAt=-1;s.jumpAt=-1000;s.specialUntil=-1;s.nextDecision=f;s.pad=followPad;s.padOutput=followPad;s.strikeKind='';s.mode='regrouping';applySlot(m,p,followPad,false);return;
  }
  if(s.mounted){s.strikeKind='';s.mountTarget=0;s.guardAt=-1000;s.guardJumpAt=-1;s.specialUntil=-1;s.jumpAt=-1000;}
  if(f>=s.nextDecision){s.nextDecision=f+2;s.pad=0;var best=null,cost=1e9;
   // 16 native enemy slots (6B22). Native 24354 changes bosses to category 6; retain both 1 and 6.
   for(var a=0xffb37c;a<0xffbf7c;a+=192){var e=enemy(b,a);if(!e)continue;var dx=e.x-me.x,dy=e.y-me.y,score=Math.abs(dx)+Math.abs(dy)*4;if(Math.abs(dx)>550)continue;
    var mate=getBot(m,p===2?3:2);if(mate&&mate.enabled&&mate.target===a&&Math.abs(dx)>80)score+=90;
    if(a===s.target)score-=10;if(score<cost){cost=score;best=e;}
   }
   s.target=best?best.at:0;var dx=(best?best.x:lead.x+100)-me.x,dy=(best?best.y:lead.y+(p===2?18:-18))-me.y,dir=dx>=0?1:-1;
   s.face=dir;s.attack=false;s.mode=best?'fighting':'advancing';
   if(Math.abs(dy)>6)s.pad|=dy>0?8:4;
   if(Math.abs(dx)>(best?34:24))s.pad|=dir>0?1:2;
   if(best&&Math.abs(dx)<(s.mounted?100:72)&&Math.abs(dy)<(s.mounted?22:18))s.attack=true;
   if(s.previousHp>me.hp){s.hitChain=f-s.lastHit<180?s.hitChain+1:1;s.lastHit=f;}s.previousHp=me.hp;
   if(!s.mounted&&best&&s.hitChain>=2&&me.hp>12&&f>=s.nextSpecial){s.specialUntil=f+8;s.nextSpecial=f+120;s.hitChain=0;}
   if(!s.strikeKind&&!s.mounted&&best&&f>=(s.counterUntil||-1)&&Math.abs(dx)>75&&Math.abs(dx)<160&&Math.abs(dy)<12&&f>=s.nextJump){s.jumpAt=f;s.nextJump=f+180+rnd(s,120);}
   if(!s.mounted&&best&&Math.abs(dx)<110&&Math.abs(dy)<22&&f>=(s.nextGuard||0)&&f>=(s.counterUntil||-1)&&b.read8(at+2)===2&&b.read8(at+0x2d)===0&&(b.read8(at+3)===0||b.read8(at+3)===2)){
    var facing=b.read8(best.at+31)&32,facesMe=(best.x>me.x)?!!facing:!facing;
    var threat=b.read8(best.at+0x61)!==0||f-s.lastHit<35||(b.read8(best.at+14)===6&&Math.abs(dx)<90);
    if(facesMe&&threat&&(!s.strikeKind||b.read8(best.at+0x61)!==0&&Math.abs(dx)<65)){s.guardAt=f;s.guardDir=dir;s.guardHop=me.hp<35||f-s.lastHit<60||(s.guardCount||0)%3===1;s.guardJumpAt=-1;s.guardCount=(s.guardCount||0)+1;s.nextGuard=f+100+rnd(s,61);s.jumpAt=-1000;s.specialUntil=-1;s.strikeKind='';}
   }
   var mount=!s.mounted&&(!best||Math.abs(dx)>90||Math.abs(dy)>30)?horseGoal(m,s,p,me,f):null;s.mountTarget=mount?mount.at:0;
   if(mount){var hx=mount.x-me.x,hy=mount.y-me.y;s.mode='boarding-horse';s.strikeKind='';s.attack=false;s.target=0;s.pad=0;s.guardAt=-1000;s.jumpAt=-1000;s.specialUntil=-1;
    if(Math.abs(hx)>12)s.pad|=hx>0?1:2;if(Math.abs(hy)>5)s.pad|=hy>0?8:4;
    if(b.read8(mount.at+0x5e)===0&&b.read8(at+0x67)&&b.read16(at+0x3c)===(mount.at&65535)&&f>=(s.nextMountJump||0)){s.mountJumpAt=f;s.nextMountJump=f+80;}
   }
   if(!s.mounted&&!mount&&!s.strikeKind&&best&&Math.abs(dy)<12&&Math.abs(dx)<190&&Math.abs(dx)>22&&f>=(s.nextStrike||0)&&f-s.lastHit>40&&f-s.guardAt>40&&f>=s.specialUntil&&b.read8(at+2)===2&&b.read8(at+3)===0&&!blocker(b,me,dir,110)){
    var percival=b.read8(at+0xb0)===2,kind=percival&&Math.abs(dx)>=85?'dash':Math.abs(dx)<85?'heavy':'';
    if(kind){s.strikeKind=kind;s.strikeAt=f;s.strikeDir=dir;s.strikeTarget=best.at;s.nextStrike=f+125+rnd(s,61);s.strikeCount=(s.strikeCount||0)+1;s.jumpAt=-1000;s.attack=false;}
   }
  }
  var pad=s.pad,air=f-s.jumpAt;
  if(!s.mounted&&s.mode==='boarding-horse'&&f-s.mountJumpAt<55){pad=f-s.mountJumpAt<4?32:0;}
  else if(f<s.specialUntil){pad|=48;s.mode='special';}
  else if(air>=0&&air<4){pad|=32;s.mode='jump-attack';}
  else if(air>=8&&air<23)pad|=16;
  else if(s.attack){if(f>=s.nextPunch){s.punchUntil=f+3;s.nextPunch=f+6;}if(f<s.punchUntil)pad|=16;}
  var strike=strikeInput(b,s,me,f);if(strike!==null)pad=strike;
  if(pad&16){var dir=pad&2?-1:pad&1?1:s.face,friend=blocker(b,me,dir,78);if(!friend&&f<s.specialUntil)friend=blocker(b,me,-dir,78);if(friend){pad=friend.y>=me.y?4:8;s.strikeKind='';s.mode='avoiding-teammate';}}
  var defense=guardInput(b,s,me,f);if(defense!==null)pad=defense;
  s.padOutput=pad;applySlot(m,p,pad,false);
 }
 function release(m){for(var p=2;p<=3;p++)applySlot(m,p,0,false);}
 function tick(m){if(!m||!m.companionState)return;for(var p=2;p<=3;p++){var s=getBot(m,p);if(window.UcgCompanionGate&&!window.UcgCompanionGate.allow(p,window.ARCADE_COMPANION.websiteSlots(m).includes(p))){window.ARCADE_COMPANION.applySlot(m,p,0,false);continue;}tickCoin(m,s,p);if(s.enabled)tickBot(m,s,p);else applySlot(m,p,0,false);}}
 function setMode(m,mode,p){var s=getBot(m,p||2);if(!s)return 'off';if(['random','immediate','off'].indexOf(mode)<0)mode='random';s.joinMode=mode;s.enabled=mode!=='off';s.followUntil=0;s.strikeKind='';s.mountTarget=0;s.mountJumpAt=-1000;s.guardAt=-1000;s.guardJumpAt=-1;s.joinAt=-1;s.joinDue=-1;if(s.coinQueued&&mode==='immediate')s.coinDue=m.bus.frame;applySlot(m,p||2,0,false);m.companionState.enabled=m.companionState.players.some(function(v){return v.enabled;});return mode;}
 function recoverAll(m){var out={reset:0,rescue:0};if(!m)return out;for(var p=2;p<=3;p++){var s=getBot(m,p);if(!s.enabled)continue;applySlot(m,p,0,false);s.nextDecision=m.bus.frame;s.nextPunch=m.bus.frame;s.punchUntil=-1;s.pad=0;s.padOutput=0;s.target=0;s.jumpAt=-1000;s.specialUntil=-1;s.hitChain=0;s.joinAt=-1;s.joinDue=-1;s.guardAt=-1000;s.guardJumpAt=-1;s.counterUntil=-1;s.mountTarget=0;s.mountJumpAt=-1000;s.nextMountJump=m.bus.frame;s.ignoredHorse=0;s.ignoreHorseUntil=-1;s.strikeKind='';s.nextStrike=m.bus.frame;s.followUntil=alive(actor(m.bus,P1+(p-1)*STRIDE))?m.bus.frame+180:0;out.reset++;if(s.followUntil)out.rescue++;}return out;}
 window.ARCADE_COMPANION={makeState:makeState,tick:tick,release:release,setEnabled:function(m,on){for(var p=2;p<=3;p++)setMode(m,on?'random':'off',p);return !!on;},setMode:setMode,getBot:getBot,recoverAll:recoverAll,queueCoin:queueCoin,humanSlot:function(){return 1;},physicalSlot:function(m,p){return p;},applySlot:applySlot,coinSlot:coinSlot};
 window.ARCADE_COMPANION.websiteSlots=function(machine){
  var players=[1];
  for(var player=2;player<=3;player++){
   var slot=player;
   if(alive(actor(machine.bus,P1+(slot-1)*STRIDE)))players.push(player);
  }
  return players;
 };
})();
