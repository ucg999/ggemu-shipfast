(function(){
 'use strict';
 // WOF World 921031: player BE1C/BEFC/BFDC (E0), HP82, X4/Y8; native enemy pool C0BC/D23C.
 // Read-only observation; all actions, start and coins use original input ports.
 var BASE=0xffbe1c,STEP=224;
 function bot(){return {enabled:true,joinMode:'random',reservedCoins:0,paidCredits:0,coinDue:-1,coinUntil:-1,wasActive:false,seed:((Date.now()^Math.floor(Math.random()*4294967296))>>>0)||1,joinDue:-1,joinAt:-1,steps:1,direction:1,nextDecision:0,movePad:0,padOutput:0,target:0,nextPunch:0,attackCount:0,attackStyle:0,punchUntil:-1,jumpAt:-1000,jumpDir:1,nextJump:0,skillAt:-1000,nextSkill:0,skillKind:0,chainStarted:false,chainEndAt:-1,grabTarget:0,grabAt:-1,grabKind:0,grabHits:0,grabRemaining:3,grabNextPress:0,grabJumpAt:-1,lootTarget:0,lootSince:0,lootSkip:0,lootSkipUntil:0,previousHp:0,lastHit:-1000,hitChain:0,specialAt:-1000,nextSpecial:0,followUntil:0,mode:'waiting'};}
 function makeState(){return {policyVersion:1,humanSlot:1,enabled:true,players:[bot(),bot()]};}
 function getBot(m,p){return m&&m.companionState&&p>=2&&p<=3?m.companionState.players[p-2]:null;}
 function rnd(s,n){var x=s.seed>>>0||1;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed%n;}
 function actor(b,at){return {at:at,flag:b.read8(at),phase:b.read8(at+40),hp:b.read16(at+130),x:b.read16(at+4),y:b.read16(at+8)};}
 function alive(a){return !!(a.flag&1)&&a.phase===2&&a.hp>0&&a.hp<4096;}
 function enemy(b,at){var e=actor(b,at);return !!(e.flag&1)&&e.hp>0&&e.hp<8192&&e.y<512?e:null;}
 function applySlot(m,p,pad,start){if(!m||p<1||p>3)return;
  // Avoid an incidental punch picking up food when a teammate is already full.
  if(p>1&&(pad&16)&&m.bus.read8(BASE+(p-1)*STEP+41)!==4&&m.bus.read16(BASE+(p-1)*STEP+130)>=104){
    var playerAt=BASE+(p-1)*STEP,px=m.bus.read16(playerAt+4),py=m.bus.read16(playerAt+8);
    for(var foodAt=0xffaf1c;foodAt<0xffbe1c;foodAt+=192){
      var sub=m.bus.read16(foodAt+38);
      if(m.bus.read8(foodAt)===1&&m.bus.read16(foodAt+32)===1&&sub<=16&&sub%4===0&&m.bus.read16(foodAt+40)===0x200&&Math.abs(m.bus.read16(foodAt+4)-px)<28&&Math.abs(m.bus.read16(foodAt+8)-py)<12){pad&=~16;break;}
    }
  }
if(p<=2){var shift=p===1?0:8,mask=255<<shift,bit=p===1?16:32;m.bus.in1=(m.bus.in1&~mask)|((255^(pad&63))<<shift);m.bus.system8=(m.bus.system8|bit)&~(start?bit:0);}else m.bus.in2=(m.bus.in2&64)|(63^(pad&63))|(start?0:128);}
 function coinSlot(m,p,on){if(!m||p<1||p>3)return;var key=p<=2?'system8':'in2',bit=p<=2?1<<(p-1):64;if(on)m.bus[key]&=~bit;else m.bus[key]|=bit;}
 // Each manual 1P coin reserves at most one coin for each enabled native teammate slot.
 function queueCoin(m,p){var s=getBot(m,p);if(!s||!s.enabled)return false;s.reservedCoins++;if(s.reservedCoins===1)s.coinDue=m.bus.frame+(s.joinMode==='immediate'||alive(actor(m.bus,BASE+(p-1)*STEP))?1:900+rnd(s,901));return true;}
 function tickCoin(m,s,p){var f=m.bus.frame;if(s.coinUntil>=0){coinSlot(m,p,f<s.coinUntil);if(f<s.coinUntil)return;s.coinUntil=-1;s.coinDue=Math.max(s.coinDue,f+4);}if(s.enabled&&s.reservedCoins>0&&alive(actor(m.bus,BASE))&&f>=s.coinDue){s.reservedCoins--;s.paidCredits++;s.coinUntil=f+12;s.coinDue=f+16;s.joinDue=f+24;coinSlot(m,p,true);}}
 // Down+jump, then wait for the original action to end. No direction prebuffer.
 function chainInput(m,s,me){
  if(s.skillKind!==2||s.skillAt<0)return null;
  var b=m.bus,f=b.frame,age=f-s.skillAt,act=b.read16(me.at+42),z=b.read16(me.at+12);
  if(age>150||b.read8(me.at+41)!==0){s.skillAt=-1000;return null;}
  if((act&0xff00)===0x0a00||(act&0xff00)===0x1000||z>0&&z<32768)s.chainStarted=true;
  if(s.chainEndAt<0){
   if(age<4){s.mode='chain-down-jump';return 36;}
   if(s.chainStarted&&act===0&&z===0)s.chainEndAt=f;
   else {if(!s.chainStarted&&age>12){s.skillAt=-1000;return null;}s.mode='chain-wait-end';return 0;}
  }
  var phase=f-s.chainEndAt;
  if(phase>=12){s.skillAt=-1000;return null;}
  s.mode='chain-after-end-technique';return phase<4?4:phase<6?8:24;
 }
 function tickBot(m,s,p){var b=m.bus,f=b.frame,me=actor(b,BASE+(p-1)*STEP),lead=actor(b,BASE);
  if(!alive(me)){
   s.wasActive=false;applySlot(m,p,0,false);s.padOutput=0;s.target=0;s.jumpAt=-1000;s.hitChain=0;s.previousHp=me.hp;
   if(!alive(lead)){s.mode='waiting';s.joinAt=-1;return;}
   if(s.joinAt<0&&!s.paidCredits&&!b.read16(0xff62f6+(p-1)*16)){s.mode=s.reservedCoins?'waiting-random':'waiting-credit';return;}
   if(s.joinDue<0)s.joinDue=s.joinMode==='immediate'?f+12:f+900+rnd(s,901);
   if(f<s.joinDue){s.mode='waiting-random';return;}
   if(s.joinAt<0){var mate=getBot(m,p===2?3:2);if(mate&&mate.enabled&&mate.joinAt>=0&&!alive(actor(b,BASE+((p===2?3:2)-1)*STEP))){s.mode='waiting-turn';return;}s.joinAt=f;s.steps=rnd(s,5);s.direction=rnd(s,2)?1:2;}
   var phase=f-s.joinAt,pad=0;for(var c=0;c<s.steps;c++)if(phase>=55+c*20&&phase<62+c*20)pad=s.direction;
   if(phase>=200&&phase<207||phase>=260&&phase<267||phase>=320&&phase<327)pad=s.direction;if(phase>=170&&phase<178||phase>=220&&phase<228||phase>=280&&phase<288||phase>=340&&phase<348)pad=16;
   applySlot(m,p,pad,phase<12);s.mode='joining';if(phase>400){s.joinAt=-1;s.joinDue=-1;}return;
  }
  if(!s.wasActive){if(s.paidCredits>0)s.paidCredits--;s.wasActive=true;}s.joinAt=-1;s.joinDue=-1;
  if(s.previousHp>me.hp&&f-s.specialAt>70){s.hitChain=f-s.lastHit<210?s.hitChain+1:1;s.lastHit=f;s.jumpAt=-1000;s.skillAt=-1000;}s.previousHp=me.hp;
  if(s.hitChain>=2&&me.hp>8&&f>=s.nextSpecial){s.specialAt=f;s.nextSpecial=f+150;s.hitChain=0;s.jumpAt=-1000;}
  // Native grab relationship: holder +68 -> victim, victim +6A -> holder,
  // holder main substate 04. No RAM writes or forced animation changes.
  var held=0xff0000|b.read16(me.at+104);
  var grabbing=b.read8(me.at+41)===4&&held>=0xffc0bc&&held<0xffd23c&&(held-0xffc0bc)%224===0&&(b.read8(held)&1)&&b.read16(held+106)===(me.at&65535);
  if(grabbing){
    if(s.grabTarget!==held){s.grabTarget=held;s.grabAt=f;s.grabKind=rnd(s,4);s.grabHits=0;s.grabRemaining=3;s.grabNextPress=f+3;s.grabJumpAt=-1;}
    s.jumpAt=-1000;s.skillAt=-1000;s.specialAt=-1000;s.hitChain=0;
    var remaining=b.read8(me.at+184);
    if(remaining<=3&&remaining<s.grabRemaining){s.grabHits+=s.grabRemaining-remaining;s.grabRemaining=remaining;}
    var grabAction=b.read16(me.at+42),grabCharacter=b.read16(me.at+32);
    var grabPad=0,ready=grabAction===2||grabAction===6&&(grabCharacter===1||grabCharacter===3);
    // Fresh presses only when the native grab animation accepts another action.
    // Native +B8 decreases on completed grab hits, not on button submission.
    if(ready&&f>=s.grabNextPress&&!(b.read8(me.at+176)&128)){
      if(s.grabKind===1){grabPad=32;s.grabJumpAt=f;}
      else if(s.grabKind===0||s.grabKind===2&&s.grabHits>=2)grabPad=16|(b.read8(me.at+22)?2:1);
      else if(s.grabHits<3)grabPad=16;
      s.grabNextPress=f+8;
    }
    if(s.grabKind===1&&s.grabJumpAt>=0&&f-s.grabJumpAt>=2&&f-s.grabJumpAt<5)grabPad=16;
    s.padOutput=grabPad;s.mode=['grab-throw','grab-slam','grab-two-throw','grab-three-punch'][s.grabKind];applySlot(m,p,grabPad,false);return;
  }
  s.grabTarget=0;s.grabAt=-1;
  if(f<s.followUntil&&alive(lead)){var fx=lead.x+(p===2?-26:26)-me.x,fy=lead.y+(p===2?12:-12)-me.y;s.mode='regrouping';s.padOutput=(Math.abs(fx)>18?(fx>0?1:2):0)|(Math.abs(fy)>6?(fy>0?8:4):0);applySlot(m,p,s.padOutput,false);return;}
  var chainPad=chainInput(m,s,me);
  if(chainPad!==null){s.padOutput=chainPad;applySlot(m,p,chainPad,false);return;}
  // WOF native pickups: AF1C, 20 slots of C0 bytes. Type 1 is food/score;
  // food subtype offsets 0/4/8/12/16 restore HP, other subtypes are score only.
  // Current held-weapon pointer is +8C. All pickup actions use normal punch input.
  if(f-s.specialAt>=12&&f-s.lastHit>16&&b.read16(me.at+12)===0){
    var loot=null,lootCost=1e9,needFood=me.hp<104,hasWeapon=!!b.read16(me.at+140);
    for(var item=0xffaf1c;item<0xffbe1c;item+=192){
      if(b.read8(item)!==1||b.read16(item+40)!==0x200||b.read8(item+42)!==0||b.read16(item+12)!==0)continue;
      if(item===s.lootSkip&&f<s.lootSkipUntil)continue;
      var type=b.read16(item+32),sub=b.read16(item+38),food=type===1&&sub<=16&&sub%4===0;
      if(food?!needFood:(hasWeapon||[0,2,3,4,5].indexOf(type)<0))continue;
      var ix=b.read16(item+4),iy=b.read16(item+8),lx=ix-me.x,ly=iy-me.y;
      var range=food?(me.hp<52?260:170):150;
      if(Math.abs(lx)>range||Math.abs(ly)>60||alive(lead)&&Math.abs(ix-lead.x)>300)continue;
      var pickCost=Math.abs(lx)+Math.abs(ly)*3-(food?(104-me.hp)*2:0);
      var teammate=getBot(m,p===2?3:2);if(teammate&&teammate.lootTarget===item)pickCost+=90;
      if(pickCost<lootCost){lootCost=pickCost;loot={at:item,x:ix,y:iy,food:food};}
    }
    if(loot){
      if(s.lootTarget!==loot.at){s.lootTarget=loot.at;s.lootSince=f;}
      if(f-s.lootSince<180){
        var px=loot.x-me.x,py=loot.y-me.y;
        var pickupPad=(Math.abs(px)>10?(px>0?1:2):0)|(Math.abs(py)>4?(py>0?8:4):0);
        if(Math.abs(px)<20&&Math.abs(py)<9&&f%8<2)pickupPad|=16;
        s.jumpAt=-1000;s.skillAt=-1000;s.padOutput=pickupPad;s.mode=loot.food?'seeking-heal':'seeking-weapon';applySlot(m,p,pickupPad,false);return;
      }
      s.lootSkip=loot.at;s.lootSkipUntil=f+300;
    }
  }
  s.lootTarget=0;
  if(f>=s.nextDecision){s.nextDecision=f+2;s.movePad=0;s.attack=false;var best=null,cost=1e9;
   for(var at=0xffc0bc;at<0xffd23c;at+=224){var e=enemy(b,at);if(!e)continue;var dx=e.x-me.x,dy=e.y-me.y;if(Math.abs(dx)>480||alive(lead)&&Math.abs(e.x-lead.x)>360)continue;var score=Math.abs(dx)+Math.abs(dy)*4,mate=getBot(m,p===2?3:2);if(mate&&mate.target===at&&Math.abs(dx)>65)score+=65;if(s.target===at)score-=8;if(score<cost){cost=score;best=e;}}
   s.target=best?best.at:0;var dx=(best?best.x:lead.x+45)-me.x,dy=(best?best.y:lead.y+(p===2?15:-15))-me.y,dir=dx>=0?1:2;
   s.mode=best?'fighting':'following';if(Math.abs(dy)>5)s.movePad|=dy>0?8:4;if(Math.abs(dx)>(best?38:22))s.movePad|=dir;
   var face=b.read8(me.at+22)?2:1;s.turnOnly=!!best&&Math.abs(dx)>4&&face!==dir;if(s.turnOnly)s.movePad|=dir;
   if(best&&!s.turnOnly&&Math.abs(dx)<82&&Math.abs(dy)<12)s.attack=true;
   if(best&&!s.turnOnly&&Math.abs(dx)<100&&Math.abs(dy)<14&&f>=s.nextSkill&&f-s.lastHit>30&&b.read16(me.at+12)===0&&b.read16(me.at+40)===0x200&&b.read16(me.at+42)===0){s.skillAt=f;s.chainStarted=false;s.chainEndAt=-1;s.skillKind=b.read16(me.at+32)===3?(rnd(s,100)<20?2:rnd(s,2)):rnd(s,3);s.nextSkill=f+(b.read16(me.at+32)===3?240+rnd(s,181):75+rnd(s,56));s.jumpAt=-1000;}
   if(best&&!s.turnOnly&&Math.abs(dx)>75&&Math.abs(dx)<145&&Math.abs(dy)<12&&f>=s.nextJump&&f-s.lastHit>40&&b.read16(me.at+12)===0){s.jumpAt=f;s.jumpDir=dir;s.nextJump=f+180+rnd(s,121);}
  }
  var pad=s.movePad,air=f-s.jumpAt;
  if(f-s.specialAt<12){pad=(f-s.specialAt)%6<3?48:0;s.mode='special';}
  else if(s.skillKind===2&&s.skillAt>=0){var firstChain=chainInput(m,s,me);if(firstChain!==null)pad=firstChain;}
  else if(f-s.skillAt>=0&&f-s.skillAt<16){var phase=f-s.skillAt;pad=s.skillKind===1?(phase<6?36:0):(phase<4?4:phase<6?0:phase<10?8:24);s.mode=s.skillKind===1?'down-jump':'down-up-punch';}
  else if(air>=0&&air<4){pad=s.jumpDir|32;s.mode='jumping-attack';}
  else if(air>=9&&air<18){pad=s.jumpDir|16;s.mode='jumping-attack';}
  else if(s.attack&&!s.turnOnly){
    if(f>=s.nextPunch){if(s.attackCount%4===0)s.attackStyle=rnd(s,3);s.attackCount++;s.punchUntil=f+2;s.nextPunch=f+6;}
    if(f<s.punchUntil){pad=(pad&3)|16|(s.attackStyle===1?4:s.attackStyle===2?8:0);s.mode=['punch-burst','down-punch-burst','up-punch-burst'][s.attackStyle];}
  }
  s.padOutput=pad;applySlot(m,p,pad,false);
 }
 function release(m){for(var p=2;p<=3;p++)applySlot(m,p,0,false);}
 function tick(m){if(!m||!m.companionState)return;for(var p=2;p<=3;p++){var s=getBot(m,p);if(window.UcgCompanionGate&&!window.UcgCompanionGate.allow(p,window.ARCADE_COMPANION.websiteSlots(m).includes(p))){window.ARCADE_COMPANION.applySlot(m,p,0,false);continue;}tickCoin(m,s,p);if(s.enabled)tickBot(m,s,p);else applySlot(m,p,0,false);}}
 function setMode(m,mode,p){var s=getBot(m,p||2);if(!s)return 'off';if(['random','immediate','off'].indexOf(mode)<0)mode='random';s.joinMode=mode;s.enabled=mode!=='off';s.joinAt=-1;s.joinDue=-1;s.jumpAt=-1000;s.skillAt=-1000;s.chainStarted=false;s.chainEndAt=-1;s.followUntil=0;if(mode==='immediate'&&s.reservedCoins>0)s.coinDue=m.bus.frame;applySlot(m,p||2,0,false);m.companionState.enabled=m.companionState.players.some(function(v){return v.enabled;});return mode;}
 function recoverAll(m){var out={reset:0,rescue:0};if(!m)return out;for(var p=2;p<=3;p++){var s=getBot(m,p);if(!s.enabled)continue;applySlot(m,p,0,false);s.nextDecision=m.bus.frame;s.movePad=0;s.padOutput=0;s.target=0;s.nextPunch=m.bus.frame;s.punchUntil=-1;s.jumpAt=-1000;s.skillAt=-1000;s.chainStarted=false;s.chainEndAt=-1;s.specialAt=-1000;s.hitChain=0;s.joinAt=-1;s.joinDue=-1;s.followUntil=alive(actor(m.bus,BASE+(p-1)*STEP))?m.bus.frame+180:0;out.reset++;if(s.followUntil)out.rescue++;}return out;}
 window.ARCADE_COMPANION={makeState:makeState,tick:tick,release:release,setMode:setMode,getBot:getBot,setEnabled:function(m,on){for(var p=2;p<=3;p++)setMode(m,on?'random':'off',p);return !!on;},recoverAll:recoverAll,queueCoin:queueCoin,humanSlot:function(){return 1;},physicalSlot:function(m,p){return p;},applySlot:applySlot,coinSlot:coinSlot};
 window.ARCADE_COMPANION.websiteSlots=function(machine){
  var players=[1];
  for(var player=2;player<=3;player++){
   var slot=player;
   if(alive(actor(machine.bus,BASE+(slot-1)*STEP)))players.push(player);
  }
  return players;
 };
})();






