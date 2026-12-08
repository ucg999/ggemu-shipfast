(function(){
  'use strict';
  // Captain Commando World: verified native player, victim and credit RAM.
  // Observe RAM only; drive independent P2/P3/P4 controls. Never insert a coin.
  var P1=0xffa994;
  function makeBot(){return {policyVersion:3,enabled:true,joinMode:'random',seed:((Date.now()^Math.floor(Math.random()*4294967296))>>>0)||1234567,joinRequested:false,joinAt:-1,joinDue:-1,lastDecision:-1,nextDecision:0,nextPunch:0,punchUntil:0,pad:0,attack:false,face:1,target:0,jumpAt:-1000,specialUntil:-1,nextCounterSpinAfter:0,specialCount:0,dashAt:-1000,dashKind:'',dashDirection:1,dashTarget:0,dashAttackAt:-1,dashJumpAt:-1,nextDash:0,dashCount:0,mode:'waiting'};}
  function makeState(){var players=[makeBot(),makeBot(),makeBot()];return {policyVersion:3,humanSlot:1,enabled:true,players:players};}
  function humanSlot(m){return m&&m.bus&&(m.bus.dips8[1]&192)===0?((m.companionState&&m.companionState.humanSlot)||1):1;}
  function physicalSlot(m,p){if(p===1)return humanSlot(m);var slots=[1,2,3,4],human=humanSlot(m);slots.splice(human-1,1);return slots[p-2];}
  function supported(m,p){return p===2||(m.bus.dips8[1]&192)===0;}
  function inputPad(m,slot){return (~(slot===1?m.bus.in1:(slot===2?m.bus.in1>>>8:(slot===3?m.bus.in2:m.bus.in3))))&63;}
  function applySlot(m,slot,pad,start){if(slot<=2){var shift=slot===1?0:8,mask=255<<shift,bit=slot===1?16:32;m.bus.in1=(m.bus.in1&~mask)|((255^(pad&63))<<shift);m.bus.system8=(m.bus.system8|bit)&~(start?bit:0);}else {var k=slot===3?'in2':'in3';m.bus[k]=(m.bus[k]&64)|(63^(pad&63))|(start?0:128);}}
  function getBot(m,p){return m&&m.companionState&&m.companionState.players[(p||2)-2];}
  function releasePlayer(m,p){if(m)applySlot(m,physicalSlot(m,p),0,false);}
  function release(m){for(var p=2;p<=4;p++)releasePlayer(m,p);}
  function apply(m,p,pad,start){applySlot(m,physicalSlot(m,p),pad,start);}
  // Each reservation originates from one authorized physical coin press. Native four-player
  // mode joins on coin; postpone that exact pulse, rather than fabricating an extra credit.
  function queueCoin(m,p){
    var s=getBot(m,p);if(!s||!supported(m,p)||(m.bus.dips8[1]&192)!==0)return false;
    var slot=physicalSlot(m,p),at=P1+(slot-1)*256;
    s.reservedCoins=(s.reservedCoins||0)+1;s.coinQueued=true;
    if(s.reservedCoins===1)s.coinDue=m.bus.frame+(s.joinMode==='random'&&!(m.bus.read8(at)&1)?1200+random(s,2401):1);
    return true;
  }
  function coinSlot(m,slot,down){var mask=slot<=2?1<<(slot-1):64,key=slot<=2?'system8':(slot===3?'in2':'in3');if(down)m.bus[key]&=~mask;else m.bus[key]|=mask;}
  function tickCoin(m,s,p){
    var f=m.bus.frame,slot=physicalSlot(m,p),lead=P1+(humanSlot(m)-1)*256;
    if(s.coinUntil>=0){coinSlot(m,slot,f<s.coinUntil);if(f>=s.coinUntil){s.coinUntil=-1;s.coinDue=Math.max(s.coinDue||0,f+4);}else return;}
    // Earlier saves used one boolean reservation; retain that paid coin on migration.
    if(s.coinQueued&&!s.reservedCoins)s.reservedCoins=1;
    if(s.coinQueued&&s.enabled&&valid(actor(m.bus,lead))&&m.bus.read8(lead+232)&&f>=s.coinDue){s.reservedCoins--;s.coinQueued=s.reservedCoins>0;s.coinUntil=f+12;s.joinDue=f;s.reservedCoinCount=(s.reservedCoinCount||0)+1;coinSlot(m,slot,true);}
  }
  function tick(m){if(!m||!m.companionState)return;for(var p=2;p<=4;p++){var s=getBot(m,p);if(!s)continue;if(window.UcgCompanionGate&&!window.UcgCompanionGate.allow(p,window.ARCADE_COMPANION.websiteSlots(m).includes(p))){window.ARCADE_COMPANION.applySlot(m,p,0,false);continue;}tickCoin(m,s,p);if(!s.enabled||!supported(m,p)){releasePlayer(m,p);continue;}tickBot(m,s,p);}}
  function random(s,n){var x=s.seed>>>0||1234567;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed%n;}
  function actor(b,at){var x=b.read16(at+10);return {at:at,active:!!(b.read8(at)&1),present:!!(b.read8(at)&3),x:x&32768?x-65536:x,y:b.read16(at+18),hp:b.read16(at+60)};}
  function targetable(a){return a.present&&a.hp>0&&a.hp<4096&&a.y>=0&&a.y<2048;}
  function valid(a){return a.active&&a.hp>0&&a.hp<4096&&a.y>=0&&a.y<2048;}
  function inPlay(b,at,a){return b.read8(at)!==0&&b.read8(at+232)>0&&a.hp>0&&a.hp<4096&&a.y>=0&&a.y<2048;}
  function stopDash(s,f){s.dashKind='';s.dashAt=-1000;s.dashAttackAt=-1;s.dashJumpAt=-1;s.nextDash=Math.max(s.nextDash||0,f+18);}
  function startDash(s,f,sign,target,kind){s.dashAt=f;s.dashDirection=sign;s.dashTarget=target;s.dashKind=kind;s.dashAttackAt=-1;s.dashJumpAt=-1;s.dashCount=(s.dashCount||0)+1;s.nextDash=f+70+random(s,41);s.jumpAt=-1000;}
  function dashInput(s,b,me,f){
    if(!s.dashKind)return null;
    var phase=f-s.dashAt;
    if(s.dashKind==='advance'){if(phase<0){s.dashAt=f;phase=0;}s.action=phase<8?'advance-tap':'advance-run';if(phase<2||phase>=5&&phase<8)return 0;if(phase<5)return 1;return 1|(s.pad&12);}
    var enemy=actor(b,s.dashTarget),dx=(enemy.x-me.x)*s.dashDirection,dy=Math.abs(enemy.y-me.y),camera=b.read16(0xffa832),dir=s.dashDirection>0?1:2;
    if(phase<0||phase>76||!enemyObject(b,s.dashTarget,enemy)||dy>30||(s.dashJumpAt<0&&dx<-15)||me.x-camera<20&&dir===2||me.x-camera>364&&dir===1){stopDash(s,f);return null;}
    // Release both axes first; the two distinct rising edges must reach the native core.
    if(phase<2||phase>=5&&phase<8){s.action='dash-tap';return 0;}
    if(phase<5){s.action='dash-tap';return dir;}
    var pad=dir;s.action='running';
    if(s.dashKind==='run-jump-punch'){
      if(s.dashJumpAt<0&&phase>=12&&(dx<=115||phase>=30))s.dashJumpAt=f;
      if(s.dashJumpAt>=0){var jump=f-s.dashJumpAt;s.action='run-jump';if(jump<4)pad|=32;else if(jump>=8&&jump<16){pad|=16;s.action='run-jump-punch';}else if(jump>=27){stopDash(s,f);return 0;}}
    }else {
      if(s.dashAttackAt<0&&phase>=12&&(dx<=60||phase>=40))s.dashAttackAt=f;
      if(s.dashAttackAt>=0){var attack=f-s.dashAttackAt;s.action='run-punch';if(attack<6)pad|=16;else if(attack>=18){stopDash(s,f);return 0;}}
    }
    return pad;
  }
  function robotObject(b,at){var entry=b.read16(at+52)*65536+b.read16(at+54);return entry>=0x9adea&&entry<0x9b800;}
  function friendlyVehicle(b,at){
    if(at<0xffad94||at>=0xffe994||(at-0xffad94)%192||!robotObject(b,at))return false;
    var owner=b.read16(at+104),index=(owner-(P1&65535))/256;
    return index>=0&&index<4&&index===Math.floor(index)&&b.read16(0xff0000|(owner+56))!==0&&b.read16(0xff0000|(owner+104))===(at&65535);
  }
  function allyInPath(b,me,sign,range,lane){
    var best=null,cost=1e9;
    function consider(a,wide){var dx=(a.x-me.x)*sign,dy=Math.abs(a.y-me.y);if(a.present&&dx>=-8&&dx<range&&dy<(wide?Math.max(lane,22):lane)&&Math.abs(dx)<cost){cost=Math.abs(dx);best=a;}}
    for(var i=0;i<4;i++){var at=P1+i*256;if(at===me.at||!b.read8(at+232))continue;var a=actor(b,at);if(!targetable(a))continue;var mounted=b.read16(at+56)!==0;consider(a,mounted);if(mounted){var vehicle=0xff0000|b.read16(at+104);if(friendlyVehicle(b,vehicle))consider(actor(b,vehicle),true);}}
    return best;
  }
  function enemyObject(b,at,a){var entry=b.read16(at+52)*65536+b.read16(at+54);return !friendlyVehicle(b,at)&&b.read8(at+1)===1&&targetable(a)&&a.hp!==777&&((entry>=0x20c1c&&entry<0x84000)||(entry>=0x9adea&&entry<0x9b800));}
  function freeVehicles(b){var list=[],count=b.read16(0xfff850),head=b.read16(0xfff84e);if(count>0&&count<=8&&head>=0xf800&&head+count*2<=0xffff)for(var i=0;i<count;i++){var at=0xff0000|b.read16(0xff0000|head+i*2);if(at>=0xffad94&&at<0xffe994&&(at-0xffad94)%192===0&&(b.read8(at)&3)&&b.read16(at+56)===4)list.push(at);}return list;}
  function supportGoal(m,s,player,me,best,near,f){
    var b=m.bus,base=P1+(physicalSlot(m,player)-1)*256,mounted=b.read16(base+56)!==0;
    if(mounted)return null;
    var goal=null,cost=1e9,armed=b.read8(base+117)&&b.read8(base+173),human=actor(b,P1+(humanSlot(m)-1)*256);
    for(var at=0xffad94;at<0xffe994;at+=192){
      if(!(b.read8(at)&3)||b.read8(at+22)!==5||b.read16(at+2)!==2||b.read8(at+117))continue;
      var shape=b.read16(at+56),food=shape>=32&&shape<=44&&shape%2===0||shape===62;
      if(!food&&(shape>=32||armed||shape===14&&b.read8(base+160)!==2))continue;
      if(food&&(me.hp>=64||human.hp<me.hp&&human.hp>0&&Math.abs(human.x-b.read16(at+10))<100&&me.hp>18))continue;
      var a=actor(b,at),distance=Math.abs(a.x-me.x)+Math.abs(a.y-me.y)*3;
      if(a.y>=2048||distance>180||at===s.ignoredSupply&&f<s.ignoreSupplyUntil)continue;
      var available=b.read8(base+116)&&b.read16(base+118)===(at&65535);
      if(near&&!available&&!(food&&me.hp<=18&&distance<48))continue;
      var score=distance-(food&&me.hp<30?90:0);
      for(var ally=2;ally<=4;ally++){var mate=getBot(m,ally);if(ally!==player&&mate&&mate.enabled&&mate.supplyTarget===at)score+=160;}
      if(score<cost){cost=score;goal={at:at,x:a.x,y:a.y,kind:food?'healing':'taking-weapon'};}
    }
    // The native free-vehicle list is populated only for unoccupied, boardable robots.
    if(!armed&&!near){var count=b.read16(0xfff850),head=b.read16(0xfff84e);if(count>0&&count<=8&&head>=0xf800&&head+count*2<=0xffff){
      for(var i=0;i<count;i++){var at=0xff0000|b.read16(0xff0000|head+i*2);if(at<0xffad94||at>=0xffe994||(at-0xffad94)%192||!(b.read8(at)&3)||b.read16(at+56)!==4)continue;
        var a=actor(b,at),x=a.x+31-b.read16(at+178),y=a.y+2,distance=Math.abs(x-me.x)+Math.abs(y-me.y)*3;
        if(distance>160||at===s.ignoredSupply&&f<s.ignoreSupplyUntil)continue;
        var claimed=false;for(var ally=2;ally<=4;ally++){var mate=getBot(m,ally);if(ally!==player&&mate&&mate.enabled&&mate.supplyTarget===at)claimed=true;}
        if(!claimed&&distance+15<cost){cost=distance+15;goal={at:at,x:x,y:y,kind:'boarding'};}
      }
    }}
    if(goal){if(s.supplyTarget!==goal.at)s.supplySince=f;else if(f-(s.supplySince||f)>180){s.ignoredSupply=goal.at;s.ignoreSupplyUntil=f+240;return null;}}
    return goal;
  }
  function tickBot(m,s,player){
    var lead=P1+(humanSlot(m)-1)*256,P2=P1+(physicalSlot(m,player)-1)*256;
    var b=m.bus,f=b.frame,p1=actor(b,lead),p2=actor(b,P2),mounted=b.read16(P2+56)!==0,armed=!!(b.read8(P2+117)&&b.read8(P2+173));
    var leaderReady=inPlay(b,lead,p1),selfReady=inPlay(b,P2,p2);
    if(!leaderReady&&!selfReady){releasePlayer(m,player);s.joinRequested=false;s.joinDue=-1;s.joinAt=-1;s.mode='waiting';stopDash(s,f);return;}
    if(!p2.active&&!selfReady){
      if(!leaderReady){releasePlayer(m,player);s.mode='waiting';return;}
      stopDash(s,f);
      if(s.coinQueued){releasePlayer(m,player);s.mode='waiting-random';return;}
      var credit=b.read8(0xffa850+((b.dips8[1]&192)===0?physicalSlot(m,player)-1:0)),paid=(b.dips8[1]&192)===0&&b.read8(P2+232)>0;
      if(!s.joinRequested){
        releasePlayer(m,player);if((!credit&&!paid)||credit>99){s.joinDue=-1;s.mode='waiting-credit';return;}
        if(s.joinDue<0)s.joinDue=s.joinMode==='immediate'?f:f+1200+random(s,2401);
        if(f<s.joinDue){s.mode='waiting-random';return;}
        s.joinRequested=true;s.joinAt=f;s.creditBefore=credit;s.debitSeen=false;s.steps=1+random(s,4);s.selectDirection=random(s,2)?1:2;s.confirmAt=260+random(s,31);
      }
      var phase=f-s.joinAt;if(credit<s.creditBefore)s.debitSeen=true;
      if(phase>=540||phase<0||(!credit&&!paid&&!s.debitSeen)){releasePlayer(m,player);s.joinRequested=false;s.joinAt=-1;s.joinDue=-1;return;}
      var pad=0;
      for(var choice=0;choice<s.steps;choice++){var begin=120+choice*28;if(phase>=begin&&phase<begin+8)pad=s.selectDirection;}
      if(phase>=s.confirmAt&&phase<s.confirmAt+8||phase>=330&&phase<338||phase>=400&&phase<408)pad=16;
      apply(m,player,pad,phase<12&&(paid||(!s.debitSeen&&credit>0)));s.mode='joining';return;
    }
    s.joinRequested=false;s.joinAt=-1;s.joinDue=-1;
    if(!valid(p2)&&!inPlay(b,P2,p2)){apply(m,player,0,false);s.mode='recovering';stopDash(s,f);return;}
    if(f<s.rescueUntil&&leaderReady){
      var dx=p1.x-p2.x,dy=p1.y+12-p2.y;
      var followPad=(dx>28?1:dx<-28?2:0)|(dy>7?8:dy<-7?4:0);
      apply(m,player,followPad,false);
      return;
    }
    if(s.target&&friendlyVehicle(b,s.target)){s.target=0;s.attack=false;s.nextDecision=f;stopDash(s,f);}
    if(s.lastDecision<0||f<s.lastDecision||f>=s.nextDecision){
      s.lastDecision=f;s.nextDecision=f+2;s.pad=0;s.attack=false;
      var robots=freeVehicles(b),best=null,cost=1e9,urgent=null,urgentCost=1e9,near=0,left=0,right=0,camera=b.read16(0xffa832);
      for(var at=0xffad94;at<0xffe994;at+=192){
        if(b.read8(at+1)!==1||robots.indexOf(at)>=0)continue;
        var enemy=actor(b,at);
        if(!enemyObject(b,at,enemy)||enemy.x<camera-96||enemy.x>camera+480)continue;
        var dx=enemy.x-p2.x,dy=enemy.y-p2.y,score=Math.abs(dx)+Math.abs(dy)*4+0-(at===s.target?8:0);
        // Prefer enemies not already claimed by a living CPU teammate. Keep a target
        // unless a useful alternative exists; when only one remains, join the fight.
        for(var ally=2;ally<=4;ally++){if(ally===player)continue;var mate=getBot(m,ally);if(mate&&mate.enabled&&mate.target===at&&valid(actor(b,P1+(physicalSlot(m,ally)-1)*256)))score+=Math.abs(dx)<75&&Math.abs(dy)<18?0:180;}
        if(s.dashKind&&at===s.dashTarget)score-=800;
        if(Math.abs(dx)<72&&Math.abs(dy)<20){near++;if(dx<0)left++;else right++;}
        if(Math.abs(dx)<=65&&Math.abs(dy)<=22){var closeCost=Math.abs(dx)+Math.abs(dy)*3;if(closeCost<urgentCost){urgentCost=closeCost;urgent=enemy;}}
        if(score<cost){cost=score;best=enemy;}
      }
      if(best&&s.dashKind==='advance')stopDash(s,f);
      if(urgent&&s.dashJumpAt<0){best=urgent;if(s.dashKind&&s.dashTarget!==urgent.at)stopDash(s,f);}
      var leadPad=inputPad(m,humanSlot(m))&15,forward=leadPad&1?1:(leadPad&2?-1:(s.leadDirection||1));
      s.leadDirection=forward;
      var followX=camera+364,followY=(leaderReady?p1.y:p2.y)+(player===2?12:(player===3?-12:0));
      var dx=(best?best.x:followX)-p2.x,dy=(best?best.y:followY)-p2.y,sign=dx>=0?1:-1;
      s.target=best?best.at:0;s.mode=best?'fighting':'advancing';
      if(s.previousHp>p2.hp){
        stopDash(s,f);
        s.hitChain=typeof s.lastDamageAt==='number'&&f-s.lastDamageAt<=180?(s.hitChain||0)+1:1;
        s.lastDamageAt=f;s.counterUntil=f+75;
        if(near>=2&&p2.hp<28&&f>=(s.nextEvadeAfter||0)){s.evadeUntil=f+8;s.nextEvadeAfter=f+120;}
      }
      s.previousHp=p2.hp;
      var friend=best&&allyInPath(b,p2,sign,armed?240:Math.min(mounted?100:65,Math.abs(dx)+24),mounted?20:12);
      var edge=best&&Math.abs(dx)<=84&&((p2.x-camera<=44&&dx<0)||(p2.x-camera>=340&&dx>0));
      if(friend){stopDash(s,f);dy=p2.y===friend.y?(player%2?-28:28):(p2.y>friend.y?28:-28);s.mode='avoiding';}
      if(Math.abs(dy)>6)s.pad|=dy>0?8:4;
      if(Math.abs(dx)>(best?29:18)&&!(edge&&Math.abs(Math.max(camera+20,Math.min(camera+364,best.x))-p2.x)<6)){s.pad|=sign>0?1:2;s.face=sign;}
      if(friend)s.pad&=12;
      if(!best){s.pad=(s.pad&12)|1;s.face=1;if(s.dashKind&&s.dashKind!=='advance')stopDash(s,f);if(!s.dashKind){s.dashKind='advance';s.dashAt=f;s.dashDirection=1;s.dashAttackAt=-1;s.dashJumpAt=-1;}}
      if(best&&!friend&&Math.abs(dx)<(armed?180:(edge?85:55))&&Math.abs(dy)<=16){if(s.face!==sign){s.pad|=sign>0?1:2;s.face=sign;}s.attack=true;}
      if(best&&!friend&&f<(s.evadeUntil||0)){s.pad=p2.y<208?8:(p2.y>368?4:8);if(left!==right)s.pad|=left>right?1:2;s.attack=false;s.mode='repositioning';}
      else if(best&&!friend&&f<(s.counterUntil||0))s.mode='countering';
      if(!mounted&&!armed&&!s.dashKind&&best&&!friend&&(s.mode==='fighting'||s.mode==='countering')&&Math.abs(dx)>65&&Math.abs(dx)<72&&Math.abs(dy)<10&&near<=1&&f-s.jumpAt>150&&random(s,6)===0)s.jumpAt=f;
      if(!mounted&&!armed&&!s.dashKind&&best&&!friend&&s.mode==='fighting'&&Math.abs(dx)>=72&&Math.abs(dx)<=230&&Math.abs(dy)<=10&&f>=(s.nextDash||0)&&f-s.jumpAt>45&&f-(s.lastDamageAt||-1000)>35){
        var kind=Math.abs(dx)>125||((s.dashCount||0)%2===1)?'run-jump-punch':'run-punch';
        startDash(s,f,sign,best.at,kind);
      }
      if(!mounted&&!armed&&p2.hp>=9&&(s.hitChain||0)>=2&&f-s.lastDamageAt<65&&f>=s.nextCounterSpinAfter){s.specialUntil=f+24;s.specialStarted=f;s.nextCounterSpinAfter=f+60;s.hitChain=0;s.specialCount++;stopDash(s,f);}
      var supply=supportGoal(m,s,player,p2,best,near,f);
      s.supplyTarget=supply?supply.at:0;
      if(supply){
        stopDash(s,f);s.target=0;s.mode=supply.kind;s.attack=false;s.pad=0;s.jumpAt=-1000;
        var sx=supply.x-p2.x,sy=supply.y-p2.y;
        if(Math.abs(sx)>6){s.pad|=sx>0?1:2;s.face=sx>=0?1:-1;}if(Math.abs(sy)>4)s.pad|=sy>0?8:4;
        if(Math.abs(sx)<=(supply.kind==='boarding'?30:12)&&Math.abs(sy)<=8){if(supply.kind==='boarding'){if(f>=(s.nextBoardJump||0)){s.boardJumpAt=f;s.nextBoardJump=f+65;}}else s.attack=true;}
      }
    }
    var buttons=s.pad,air=f-s.jumpAt;s.action=s.attack?'punch-combo':s.mode;
    var dash=dashInput(s,b,p2,f);
    if(f<s.specialUntil){buttons=(f-s.specialStarted)%12<7?48:0;s.action='special';}
    else if(!mounted&&s.mode==='boarding'&&f-(s.boardJumpAt===undefined?-1000:s.boardJumpAt)<50){buttons=f-s.boardJumpAt<4?32:0;s.action='boarding-jump';}
    else if(dash!==null)buttons=dash;
    else if(air>=0&&air<6)buttons|=32;
    else if(air>=8&&air<29&&s.mode!=='avoiding'&&s.mode!=='repositioning'){buttons|=16;s.action='jump-kick';}
    else if(s.attack){if(f>=s.nextPunch){s.punchUntil=f+2;s.nextPunch=s.punchUntil+2;}if(f<s.punchUntil)buttons|=16;}
    // Recheck every frame: another rider can cross the lane between decisions.
    if(buttons&16){var attackSign=(buttons&2)?-1:((buttons&1)?1:s.face),special=s.action==='special';
      var blocker=allyInPath(b,p2,attackSign,armed?260:(mounted?100:(special?90:65)),mounted?22:14);
      if(special&&!blocker)blocker=allyInPath(b,p2,-attackSign,90,22);
      if(blocker){buttons=p2.y===blocker.y?(player%2?4:8):(p2.y>blocker.y?8:4);s.attack=false;s.specialUntil=-1;s.nextDecision=f;stopDash(s,f);s.mode='avoiding';s.action='avoiding-teammate';}
    }
    apply(m,player,buttons,false);
  }
  function recoverAll(m){
    if(!m||!m.companionState)return {reset:0,rescue:0};
    var f=m.bus.frame,result={reset:0,rescue:0};
    for(var player=2;player<=4;player++){
      var s=getBot(m,player);if(!s||!s.enabled||!supported(m,player))continue;
      var at=P1+(physicalSlot(m,player)-1)*256,me=actor(m.bus,at);
      releasePlayer(m,player);stopDash(s,f);s.lastDecision=-1;s.nextDecision=f;s.nextPunch=f;s.punchUntil=f;
      s.pad=0;s.attack=false;s.target=0;s.jumpAt=-1000;s.specialUntil=-1;s.hitChain=0;s.counterUntil=-1;s.evadeUntil=-1;s.previousHp=me.hp;s.nextDash=f;s.nextCounterSpinAfter=f;s.nextEvadeAfter=f;s.lastDamageAt=-1000;s.supplyTarget=0;s.supplySince=f;s.ignoredSupply=0;s.ignoreSupplyUntil=-1;s.boardJumpAt=-1000;s.nextBoardJump=f;
      s.rescueAt=f;s.rescueUntil=f+180;s.mode='replanning';result.reset++;
      // Keep paid coin reservations, native selection/credit state, modes and the user's role.
      if(inPlay(m.bus,at,me)){s.joinRequested=false;s.joinAt=-1;s.joinDue=-1;result.rescue++;}
    }
    return result;
  }
  function setMode(m,mode,player){player=player||2;var s=getBot(m,player);if(!s)return 'off';if(['random','immediate','off'].indexOf(mode)<0)mode='random';releasePlayer(m,player);stopDash(s,m.bus.frame);s.rescueUntil=-1;s.enabled=mode!=='off';s.joinMode=mode;if(s.coinQueued&&mode==='immediate')s.coinDue=m.bus.frame;s.joinRequested=false;s.joinAt=-1;s.joinDue=-1;m.companionState.enabled=m.companionState.players.some(function(v){return v.enabled;});return mode;}
  function setEnabled(m,on){if(!m)return false;var human=humanSlot(m);m.companionState=makeState();m.companionState.humanSlot=human;for(var p=2;p<=4;p++)setMode(m,on?'random':'off',p);return !!on;}
  window.ARCADE_COMPANION={makeState:makeState,tick:tick,release:release,setEnabled:setEnabled,setMode:setMode,getBot:getBot,recoverAll:recoverAll,queueCoin:queueCoin,humanSlot:humanSlot,physicalSlot:physicalSlot,applySlot:applySlot,coinSlot:coinSlot};
 window.ARCADE_COMPANION.websiteSlots=function(machine){
  var players=[1];
  for(var player=2;player<=4;player++){
   var slot=physicalSlot(machine,player);
   if(valid(actor(machine.bus,P1+(slot-1)*256)))players.push(player);
  }
  return players;
 };
})();
