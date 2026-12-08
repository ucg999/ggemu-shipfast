(function () {
  'use strict';
  // Read-only observations of the verified Final Fight World actor table.
  // The controller writes only P2 joypad/start. It NEVER inserts credits.
  var P1=0xff8568,P2=0xff8628,FIRST_ENEMY=0xff86e8,STRIDE=0xc0;
  function makeState(){return {policyVersion:2,enabled:true,seed:((Date.now()^Math.floor(Math.random()*4294967296))>>>0)||1234567,joinRequested:false,joinAt:-1,joinDue:-1,creditBefore:0,debitSeen:false,choiceSteps:0,confirmAt:210,lastDecision:-1,nextDecision:0,nextPunch:0,punchUntil:0,followOffset:-44,pad:0,attack:false,face:1,target:0,jumpAt:-1000,specialUntil:-1,nextSpecialAfter:0,specialCount:0,lastX:0,lastY:0,stuck:0,mode:'waiting'};}
  function random(s,max){var x=s.seed>>>0||1234567;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed%max;}
  function credits(b){var n=b.read8(0xff804d);return n>0&&n<=0x99?n:0;}
  function schedule(s,f){s.joinDue=f+300+random(s,1201);s.mode='waiting-random';}
  function release(m){if(!m)return;m.bus.in1=(m.bus.in1&255)|0xff00;m.bus.system8|=0x22;}
  function apply(m,pad,coin,start){m.bus.in1=(m.bus.in1&255)|((255^(pad&63))<<8);m.bus.system8=(m.bus.system8|0x22)&~(coin?2:0)&~(start?32:0);}
  function actor(bus,at){var x=bus.read16(at+6);return {at:at,active:bus.read8(at)===1,x:x&32768?x-65536:x,y:bus.read16(at+14),hp:bus.read16(at+24)};}
  function valid(a){return a.active&&a.hp>0&&a.hp<4096&&a.y<512;}
  function tick(m){if(window.UcgCompanionGate&&!window.UcgCompanionGate.allow(2,window.ARCADE_COMPANION.websiteSlots(m).includes(2))){release(m);return;}
    var s=m.companionState;if(!s||!s.enabled)return;
    var b=m.bus,f=b.frame,p1=actor(b,P1),p2=actor(b,P2);
    // Confirmed paid-game flag: attract-mode actors use the same actor slots
    // but this byte remains zero. Never insert credits in the demonstration.
    if(b.read8(0xff8082)!==1||!p1.active){release(m);s.joinRequested=false;s.joinAt=-1;s.joinDue=-1;s.mode='waiting';return;}
    if(!p2.active){
      if(!valid(p1)){release(m);s.joinDue=-1;return;}
      var available=credits(b);
      if(!s.joinRequested){
        release(m);if(!available){s.joinDue=-1;s.mode='waiting-credit';return;}
        if(s.joinDue<0){if(s.joinMode==='immediate')s.joinDue=f;else schedule(s,f);}if(f<s.joinDue)return;
        s.joinRequested=true;s.joinAt=f;s.joinDue=-1;s.creditBefore=available;s.debitSeen=false;s.choiceSteps=1+random(s,3);s.choiceDirection=random(s,2)?1:2;s.choiceBacktrack=random(s,2)===0;s.confirmAt=255+random(s,36);
      }
      var phase=f-s.joinAt;if(available<s.creditBefore)s.debitSeen=true;
      if(phase<0||phase>=420||(!available&&!s.debitSeen)){release(m);s.joinRequested=false;s.joinAt=-1;s.joinDue=-1;s.mode='waiting-credit';return;}
      var pad=0;
      var direction=s.choiceDirection||1;
      if((phase>=120&&phase<128)||(s.choiceSteps>=2&&phase>=150&&phase<158)||(s.choiceSteps>=3&&phase>=180&&phase<188))pad=direction;
      if(s.choiceBacktrack&&phase>=210&&phase<218)pad=direction===1?2:1;
      if(phase>=320&&phase<328)pad=direction===1?2:1;
      if(phase>=s.confirmAt&&phase<s.confirmAt+8||phase>=s.confirmAt+40&&phase<s.confirmAt+48||phase>=350&&phase<358)pad=16;
      apply(m,pad,false,phase<12&&!s.debitSeen&&available>0);s.mode='joining';return;
    }
    s.joinAt=-1;s.joinRequested=false;s.joinDue=-1;
    if(!valid(p2)){apply(m,0,false,false);s.mode='recovering';return;}
    if(f<s.followUntil&&valid(p1)){
      var dx=p1.x-p2.x,dy=p1.y+12-p2.y;
      var followPad=(dx>28?1:dx<-28?2:0)|(dy>7?8:dy<-7?4:0);
      apply(m,followPad,false,false);
      return;
    }
    if(s.lastDecision<0||f<s.lastDecision||f>=s.nextDecision){
      s.lastDecision=f;s.nextDecision=f+(f<(s.counterUntil||0)?2+random(s,4):4+random(s,6));s.pad=0;s.attack=false;var best=null,score=1e9,near=0,leftThreats=0,rightThreats=0;
      // Final Fight World camera entity FF840C, level X at +6. Verified by
      // tracing the ROM's scroll routine; independent of browser/canvas size.
      var camera=b.read16(0xff8412),screenX=p2.x-camera;
      for(var i=0;i<27;i++){
        var at=FIRST_ENEMY+i*STRIDE,kind=b.read8(at+18);
        var a=actor(b,at);if((kind!==2&&kind!==4)||!valid(a)||Math.abs(a.x-p1.x)>560||a.x<camera-96||a.x>camera+480)continue;
        var dx=a.x-p2.x,dy=a.y-p2.y,cost=Math.abs(dx)+Math.abs(dy)*4-(a.at===s.target?24:0)+Math.min(a.hp,150)*0.12;
        if(a.at===s.target&&f<(s.tacticUntil||0))cost-=24;
        if(f<(s.counterUntil||0)&&Math.abs(dx)<70&&Math.abs(dy)<20)cost-=60;
        // Prefer another attacker over crowding the enemy already beside P1.
        if(Math.abs(a.x-p1.x)<48&&Math.abs(a.y-p1.y)<14&&Math.abs(dx)>65)cost+=48;
        if(Math.abs(dx)<70&&Math.abs(dy)<20){near++;if(dx<0)leftThreats++;else rightThreats++;}
        if(cost<score){score=cost;best=a;}
      }
      // Interact with native ground weapons and stage objects through normal
      // movement/punch input. The ROM decides breaking, eating and equipping.
      var pickup=null,pickupCost=1e9;
      if(f>=(s.nextPickupAfter||0)&&near===0&&(!best||score>170)){
        for(var wi=0;wi<21;wi++){
          var wa=wi<5?0xff9228+wi*STRIDE:0xffba68+(wi-5)*STRIDE;
          var category=b.read8(wa+18);
          if(b.read8(wa)!==1||(category!==6&&category!==10)||b.read8(wa+3)!==0)continue;
          var item=actor(b,wa),pc=Math.abs(item.x-p2.x)+Math.abs(item.y-p2.y)*3;
          var playerNeedsItem=p1.hp<64&&p1.hp<p2.hp&&Math.abs(item.x-p1.x)+Math.abs(item.y-p1.y)*3<pc;
          if(!playerNeedsItem&&item.y>0&&item.y<200&&Math.abs(item.x-p1.x)<200&&pc<150&&pc<pickupCost){pickup=item;pickup.kind=category;pickupCost=pc;}
        }
      }
      var tx=pickup?pickup.x:(best?best.x:p1.x+s.followOffset),ty=pickup?pickup.y:(best?best.y:p1.y+12);
      var x=tx-p2.x,y=ty-p2.y,sign=x>=0?1:-1;
      var edgeReach=!!(best&&!pickup&&Math.abs(x)<=84&&((screenX<=44&&best.x<=camera+48&&x<0)||(screenX>=340&&best.x>=camera+336&&x>0)));
      var edgePositioned=edgeReach&&Math.abs(Math.max(camera+20,Math.min(camera+364,best.x))-p2.x)<=5;
      s.edgeTarget=edgeReach;
      s.target=best?best.at:0;s.mode=best?'fighting':'following';
      s.threatCount=near;
      if(best&&!pickup&&(s.tacticTarget!==best.at||f>=(s.tacticUntil||0))){
        var roll=random(s,100),heavy=b.read8(P2+20)===2;
        s.tactic=p2.hp>=72&&near<=1&&f>=(s.nextGrappleAfter||0)&&roll<(heavy?40:28)?'grapple':(roll<80?'jump-kick':'combo');
        s.tacticTarget=best.at;s.tacticUntil=f+100+random(s,46);s.grappleStarted=-1;
      }
      if(s.previousHp>p2.hp&&p2.hp>0){
        s.hitChain=typeof s.lastDamageAt==='number'&&f-s.lastDamageAt<=180?(s.hitChain||0)+1:1;
        if(f-(s.damageWindowAt||-1000)>75){s.damageWindowAt=f;s.recentDamage=0;}
        s.recentDamage=(s.recentDamage||0)+s.previousHp-p2.hp;
        // Bound evasion so repeated hits cannot restart an endless retreat.
        if(f>=(s.nextEvadeAfter||0)){s.evadeUntil=f+16;s.nextEvadeAfter=f+100;}
        s.counterUntil=f+130;s.lastDamageAt=f;
      }
      s.previousHp=p2.hp;
      var friendInLine=best&&Math.abs(p1.y-p2.y)<17&&(p1.x-p2.x)*sign>0&&Math.abs(p1.x-p2.x)<70;
      if(friendInLine){y=p2.y>=p1.y?22:-22;s.pad|=sign>0?1:2;s.mode='avoiding';}
      if(Math.abs(y)>7)s.pad|=y>0?8:4;
      var facing=b.read8(P2+46)===1?-1:1;
      if((Math.abs(x)>(best?30:18)&&!edgePositioned)||best&&facing!==sign){s.pad|=sign>0?1:2;s.face=sign;}
      // Align depth before attacking; never punch an enemy behind the actor.
      if(best&&!friendInLine&&Math.abs(x)<(edgeReach?85:46)&&Math.abs(y)<=9&&facing===sign)s.attack=true;
      // When hurt and crowded, sidestep the attack line instead of trading hits.
      if(best&&!friendInLine&&p2.hp<60&&near>=2&&f>=(s.nextCrowdStep||0)&&f>=(s.counterUntil||0)){
        s.evadeUntil=f+12;s.counterUntil=f+130;s.nextCrowdStep=f+160;
      }
      if(best&&!friendInLine&&near>0&&f<(s.evadeUntil||0)&&b.read8(P2+64)===0){
        if(f>=(s.escapeUntil||0)){s.escapeSide=random(s,2)?1:-1;s.escapeUntil=f+45;}
        s.pad= p2.y<44?8:(p2.y>102?4:((s.escapeSide||1)>0?8:4));
        if(leftThreats!==rightThreats)s.pad|=leftThreats>rightThreats?1:2;
        s.attack=false;s.mode='repositioning';
      }
      if(best&&!pickup&&!friendInLine&&s.mode==='fighting'&&s.tactic==='grapple'){
        if(s.grappleStarted<0)s.grappleStarted=f;
        if(edgeReach||p2.hp<64||near>=2||f-s.grappleStarted>65){s.tactic='combo';s.nextGrappleAfter=f+120;}
        else if(Math.abs(x)<70&&Math.abs(y)<10){
          s.mode='approaching-grab';s.attack=false;
          s.pad=Math.abs(y)>4?(y>0?8:4):0;s.pad|=sign>0?1:2;
        }
      }
      if(best&&!pickup&&!friendInLine&&s.mode!=='repositioning'&&f<(s.counterUntil||0)&&f>=(s.evadeUntil||0)){
        // A short evasive step is followed by a committed counter, not an
        // endless retreat loop. Alignment and the native facing still matter.
        s.mode='countering';
        if(Math.abs(x)<(edgeReach?85:49)&&Math.abs(y)<=11&&facing===sign){
          s.attack=true;s.pad=0;
          if(s.counterStartedAt!==s.lastDamageAt){s.nextPunch=f;s.counterStartedAt=s.lastDamageAt;}
        }
      }
      if(pickup){
        s.mode=pickup.kind===6?'picking-weapon':'collecting-item';s.target=pickup.at;s.pad=0;s.attack=false;
        if(Math.abs(y)>4)s.pad|=y>0?8:4;
        if(Math.abs(x)>8)s.pad|=x>0?1:2;
        if(Math.abs(x)<=42&&Math.abs(y)<=5){s.attack=true;s.pickupAttempts=(s.pickupAttempts||0)+1;}
        if(s.pickupAt!==pickup.at){s.pickupAt=pickup.at;s.pickupStarted=f;}
        if(f-s.pickupStarted>180){s.nextPickupAfter=f+180;s.pickupAt=0;}
      }else if(s.pickupAt){s.nextPickupAfter=f+300;s.pickupAt=0;}
      var moving=s.pad!==0,travel=Math.abs(p2.x-s.lastX)+Math.abs(p2.y-s.lastY);
      s.stuck=moving&&travel<2?s.stuck+6:0;s.lastX=p2.x;s.lastY=p2.y;
      var jumpApproach=best&&!pickup&&!friendInLine&&(s.mode==='fighting'||s.mode==='countering')&&Math.abs(x)>24&&Math.abs(x)<115&&Math.abs(y)<11&&near<=1&&s.tactic==='jump-kick';
      var jumpEscape=near>=3&&p2.hp>=80&&leftThreats!==rightThreats;
      if((s.stuck>=54||jumpEscape||jumpApproach)&&f-s.jumpAt>150&&!friendInLine&&b.read8(P2+64)===0){s.jumpAt=f;s.stuck=0;}
      var counterSpin=p2.hp>=9&&(s.hitChain||0)>=2&&f-s.lastDamageAt<=65&&f>=(s.nextCounterSpinAfter||0);
      if(counterSpin){
        s.counterSpinStarted=f;s.counterSpinUntil=f+24;s.nextCounterSpinAfter=f+60;
        s.hitChain=0;s.specialCount++;s.nextSpecialAfter=Math.max(s.nextSpecialAfter,f+150);
      }else if(best&&near>=3&&p2.hp>=64&&f>=s.nextSpecialAfter&&(Math.abs(p1.x-p2.x)>70||Math.abs(p1.y-p2.y)>22)){
        s.specialUntil=f+5;s.nextSpecialAfter=f+240+random(s,181);s.specialCount++;
      }
    }
    var buttons=s.pad,air=f-s.jumpAt;
    s.action=s.attack?'punch-combo':s.mode;
    var grip=b.read8(P2+64),gripped=b.read16(P2+68);
    if(f<(s.counterSpinUntil||0)){
      // Two short press/release attempts give a hit-stunned actor another
      // chance to accept the native move, instead of holding both forever.
      buttons=(f-s.counterSpinStarted)%12<7?48:0;s.action='spin';
    }
    else if(grip===1){
      // Native grab state and victim offset: never throw the human teammate.
      if(gripped===P1-0xff8000){buttons=32;s.action='release-friend';}
      else {
        if(s.gripTarget!==gripped||s.gripSince===undefined){s.gripTarget=gripped;s.gripSince=f;s.gripThrowAfter=16+random(s,18);s.nextPunch=f;s.punchUntil=f;}
        var back=b.read8(P2+46)===1?1:2;
        var allyInThrowPath=Math.abs(p1.y-p2.y)<16&&Math.abs(p1.x-p2.x)<80&&((back===1&&p1.x>p2.x)||(back===2&&p1.x<p2.x));
        var throwAfter=p2.hp<64||s.threatCount>=2?5:Math.min(s.gripThrowAfter||18,22);
        if(f-s.gripSince>throwAfter&&!allyInThrowPath){buttons=back|((f-s.gripSince)%18<8?16:0);s.action='throw';}
        else {buttons=(f-s.gripSince)%17<7?16:0;s.action='grab-strikes';}
      }
    }
    else if(f<s.specialUntil){buttons|=48;s.action='spin';}
    else if(air>=0&&air<6)buttons|=32;
    else if(air>=8&&air<29&&s.mode!=='avoiding'&&s.mode!=='repositioning'){buttons|=16;s.action='jump-kick';}
    else if((air<0||air>=28)&&s.attack){
      if(f>=s.nextPunch){s.punchUntil=f+4+random(s,5);s.nextPunch=s.punchUntil+4+random(s,5);s.comboPresses=(s.comboPresses||0)+1;if(s.comboPresses%4===0)s.nextPunch+=f<(s.counterUntil||0)?3+random(s,5):10+random(s,9);}
      if(f<s.punchUntil)buttons|=16;
    }
    if(grip!==1){s.gripTarget=-1;s.gripSince=undefined;}
    apply(m,buttons,false,false);
  }
  function setEnabled(m,on){if(!m||!m.companionState)return false;release(m);var state=makeState();state.enabled=!!on;state.mode=on?'waiting':'off';m.companionState=state;return state.enabled;}
  function setMode(m,mode){
    if(!m||!m.companionState)return 'off';
    if(mode!=='immediate'&&mode!=='random'&&mode!=='off')mode='random';
    var s=m.companionState;release(m);s.enabled=mode!=='off';s.joinMode=mode;
    s.joinDue=-1;s.joinRequested=false;s.joinAt=-1;s.mode=s.enabled?'waiting':'off';return mode;
  }
  function followLeader(m){
    if(!m||!m.companionState.enabled||!valid(actor(m.bus,P2)))return false;
    var state=m.companionState;
    state.followUntil=m.bus.frame+180;
    state.nextDecision=state.followUntil;
    state.target=0;state.attack=false;state.pad=0;
    release(m);
    return true;
  }
  window.ARCADE_COMPANION={followLeader:followLeader,makeState:makeState,tick:tick,release:release,setEnabled:setEnabled,setMode:setMode};
 window.ARCADE_COMPANION.websiteSlots=function(machine){
  var players=[1];
  for(var player=2;player<=2;player++){
   var slot=player;
   if(valid(actor(machine.bus,P1+(slot-1)*STRIDE)))players.push(player);
  }
  return players;
 };
})();
