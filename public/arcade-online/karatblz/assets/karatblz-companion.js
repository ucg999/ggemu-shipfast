(function () {
 'use strict';
 var PLAYER_BASE=0x10080, PLAYER_SIZE=0x80, PLAYER_STATUS=0x62;
 var SHARED_CREDITS=0x5b98, PARTICIPANT_COUNT=0x10030;
 var JOIN_MODES=['immediate','random','off'];

 // World set 1 actor and camera fields.
 var CAMERA_X=0x10284;
 var X=0x0c, Y=0x10, FLAGS=0x14, HEALTH=0x30, ROUTINE=0x02;
 var DOWNED_ROUTINE=0x9472;
 var ACTION=0x36, ACTION_ROUTINE=0x3a, HOLDING_ENEMY=0x0c, GRAB_READY=0x8968;
 var UP=1, DOWN=2, LEFT=4, RIGHT=8, ATTACK=16, JUMP=32;

 var ITEM_ROUTINE=0x77ae, ITEM_TYPE=0x72, FIRST_ACTOR=0x10006;
 var EXTRA_RAM=0x10000, EXTRA_RAM_END=0x14000, MAX_HEALTH=50;

 function inspectActors(ram,camera){
  var enemies=[],items=[],link=ram.getUint16(FIRST_ACTOR,true);
  for(var remaining=32;remaining&&link>=0x9400&&link<=0xa380;remaining--){
   if(link%PLAYER_SIZE!==0)break;
   var actor=EXTRA_RAM+link-0x8000;
   link=ram.getUint16(actor+6,true);
   var routine=ram.getUint16(actor+ROUTINE,true);
   var health=ram.getInt16(actor+HEALTH,true);
   var x=ram.getInt16(actor+X,true),y=ram.getInt16(actor+Y,true);
   if(health<=0||x<camera-12||x>=camera+364)continue;
   if(routine===ITEM_ROUTINE&&ram.getUint16(actor+ITEM_TYPE,true)!==0x10){
    items.push({x:x,y:y,claimed:false});
   }else if(routine>=0x8fda&&routine<0xe600){
    enemies.push({actor:actor,health:health,x:x,y:y,downed:routine===DOWNED_ROUTINE,claims:0});
   }
  }
  return {enemies:enemies,items:items};
 }

 function recoveryTarget(items,health,x,y){
  if(health>=MAX_HEALTH)return null;
  var best=health<=25?170:78,choice=null;
  items.forEach(function(item){
   var cost=Math.abs(item.x-x)+Math.abs(item.y-y)*2;
   if(!item.claimed&&cost<best){best=cost;choice=item;}
  });
  return choice;
 }

 function move(dx,dy,xTolerance,yTolerance){
  return (Math.abs(dx)>xTolerance?(dx>0?RIGHT:LEFT):0)
   |(Math.abs(dy)>yTolerance?(dy>0?DOWN:UP):0);
 }

 function patrol(bot,x,y,camera,frame){
  if(!bot.patrol||frame>=bot.patrol.until){
   var lane=bot.patrol?(bot.patrol.lane+1+Math.floor(Math.random()*2))%3:bot.index-1;
   var anchor=bot.patrol?bot.patrol.anchor:y;
   bot.patrol={lane:lane,anchor:anchor,until:frame+85+Math.floor(Math.random()*80)};
  }
  return move(camera+84+bot.patrol.lane*88-x,bot.patrol.anchor+(bot.patrol.lane-1)*14-y,13,7);
 }

 function fight(bot,ram,actor,enemies,items,camera,frame,regroup){
  var x=ram.getInt16(actor+X,true),y=ram.getInt16(actor+Y,true);
  var health=ram.getUint16(actor+HEALTH,true);
  if(bot.lastChasing&&x===bot.lastX&&y===bot.lastY)bot.stalled++;
  else bot.stalled=0;
  bot.lastX=x;bot.lastY=y;bot.lastChasing=false;
  if(frame-bot.lastHit>90)bot.hits=0;
  if(bot.health!==null&&health<bot.health){bot.hits=Math.min(3,bot.hits+1);bot.lastHit=frame;}
  bot.health=health;

  // The grab handler reads a fresh attack edge. Wait for it between punches.
  var holdingEnemy=(ram.getUint16(actor+ACTION,true)&0x7f)===HOLDING_ENEMY;
  if(holdingEnemy&&!regroup){
   bot.plan=null;bot.checkHit=null;bot.reposition=null;
   if(ram.getUint16(actor+ACTION_ROUTINE,true)!==0||
      ram.getUint16(actor+ACTION_ROUTINE+2,true)!==GRAB_READY)return 0;
   if(frame<bot.nextGrabPunch)return 0;
   bot.nextGrabPunch=frame+4;
   return ATTACK;
  }
  bot.nextGrabPunch=0;

  var target=null,best=Infinity,nearby=0;
  if(!regroup)enemies.forEach(function(enemy){
   var dx=Math.abs(enemy.x-x),dy=Math.abs(enemy.y-y);
   var score=dx+dy*2+enemy.claims*18+(enemy.downed?10:0)-(enemy.actor===bot.target?15:0);
   if(!enemy.downed&&dx<=40&&dy<=14)nearby++;
   if(score<best){best=score;target=enemy;}
  });
  var recovery=!regroup&&nearby<2&&bot.hits<2&&(nearby===0||health<=25)&&recoveryTarget(items,health,x,y);
  if(recovery){
   recovery.claimed=true;
   bot.plan=null;bot.checkHit=null;bot.reposition=null;
   var reach=move(recovery.x-x,recovery.y-y,13,8);
   // The native item task accepts the pickup while the player attacks within reach.
   return reach||(frame%18<4?ATTACK:0);
  }
  if(!target){
   bot.plan=null;
   bot.target=null;
   bot.checkHit=null;bot.reposition=null;
   if(regroup)return move(ram.getInt16(PLAYER_BASE+X,true)-x,ram.getInt16(PLAYER_BASE+Y,true)-y,16,6);
   return patrol(bot,x,y,camera,frame);
  }

  bot.patrol=null;
  target.claims++;
  if(bot.target!==target.actor){
   bot.opening=true;
   bot.nextAttack=frame;
   bot.reposition=null;
   bot.checkHit=null;
  }
  bot.target=target.actor;
  var dx=target.x-x,dy=target.y-y;
  var distance=Math.abs(dx),laneGap=Math.abs(dy);
  var horizontal=dx<0?LEFT:RIGHT;
  var facingLeft=!!(ram.getUint16(actor+FLAGS,true)&0x0800);
  var needsTurn=distance>5&&facingLeft!==(horizontal===LEFT);
  if(bot.checkHit&&frame>=bot.checkHit.until){
   var previous=bot.checkHit;
   bot.checkHit=null;
   if(target.actor===previous.actor&&target.health>=previous.health&&Math.abs(x-previous.x)+Math.abs(y-previous.y)<12){
    bot.reposition={x:x,y:y+(bot.index%2?-14:14),until:frame+12};
    bot.plan=null;
   }
  }
  if(bot.reposition){
   var reposition=bot.reposition;
   var adjustment=move(reposition.x-x,reposition.y-y,4,4);
   if(frame<reposition.until&&distance<=37&&adjustment&&bot.hits<2)return adjustment;
   bot.reposition=null;
  }

  if(bot.plan){
   var plan=bot.plan;
   if(!needsTurn&&target.actor===plan.actor&&target.downed===plan.downed&&distance<=plan.range&&laneGap<=plan.lane){
    var phase=plan.inputs[plan.index++];
    if(plan.index===plan.inputs.length){bot.plan=null;bot.nextAttack=frame+3+Math.floor(Math.random()*5);}
    return phase;
   }
   bot.plan=null;
  }

  if(target.downed){
   if(distance>13||laneGap>7)return move(dx,dy,11,6);
   if(needsTurn)return horizontal;
   if(frame<bot.nextAttack)return 0;
   return startMove(bot,target,[ATTACK,ATTACK,0,0],15,8);
  }

  var approaching=distance>33||laneGap>11;
  if(approaching&&bot.stalled>=18){
   bot.detourUntil=frame+22;
   bot.detourDirection=bot.detourDirection===UP?DOWN:UP;
   bot.stalled=0;
  }
  bot.lastChasing=approaching;
  if(approaching&&frame<bot.detourUntil){
   if(distance>33)return bot.detourDirection|horizontal;
   return (horizontal===LEFT?RIGHT:LEFT)|(dy<0?UP:DOWN);
  }
  if(laneGap>11)return move(dx,dy,18,8);
  if(needsTurn||distance>65)return horizontal;
  if(frame<bot.nextAttack)return distance>31?horizontal:0;

  if(distance<=39&&health>=14&&frame>=bot.nextSpecial&&(bot.hits>=2||nearby>=2)){
   bot.hits=0;
   bot.nextSpecial=frame+210;
   return startMove(bot,target,[ATTACK|JUMP,ATTACK|JUMP,0,0],42,13);
  }
  if(distance>31){
   if(distance<39||frame<bot.nextTechnique)return horizontal;
   bot.nextTechnique=frame+72;
   return startMove(bot,target,[JUMP,JUMP|horizontal,0,0],68,10);
  }

  if(!bot.checkHit)bot.checkHit={actor:target.actor,health:target.health,x:x,y:y,until:frame+23};
  if(bot.opening){
   bot.opening=false;
   return startMove(bot,target,[ATTACK,ATTACK,0,0],33,11);
  }
  var choice=Math.floor(Math.random()*5);
  if(choice===bot.lastMove)choice=(choice+1+Math.floor(Math.random()*4))%5;
  bot.lastMove=choice;
  if(choice===1)return startMove(bot,target,[DOWN|ATTACK,DOWN|ATTACK,0,0],33,11);
  if(choice===3)return startMove(bot,target,[horizontal|ATTACK,horizontal|ATTACK,0,0],33,11);
  if(choice===4)return startMove(bot,target,[JUMP,JUMP,0,0],33,11);
  return startMove(bot,target,[ATTACK,ATTACK,0,0,ATTACK,ATTACK,0,0],33,11);
 }

 function startMove(bot,target,inputs,range,lane){
  bot.plan={actor:target.actor,downed:target.downed,inputs:inputs,index:1,range:range,lane:lane};
  return inputs[0];
 }

 function resetCombat(bot){
  bot.plan=null;
  bot.nextAttack=0;
  bot.nextGrabPunch=0;
  bot.nextTechnique=0;
  bot.nextSpecial=0;
  bot.lastMove=-1;
  bot.opening=false;
  bot.checkHit=null;bot.reposition=null;
  bot.target=null;
  bot.stalled=0;bot.lastChasing=false;bot.detourUntil=0;bot.detourDirection=bot.index%2?UP:DOWN;
  bot.health=null;
  bot.hits=0;
  bot.lastHit=-Infinity;
  bot.patrol=null;
 }

 function Companion(game) {
  this.game=game;
  this.nextJoin=0;this.regroupUntil=0;this.joinAttempt=null;
  this.players=[1,2,3].map(function(index){
   var bot={index:index,mode:'random',delay:null,selection:0,idle:null};
   resetCombat(bot);
   return bot;
  });
 }

 Companion.prototype.mode=function(player,mode){
  var bot=this.players[player-2];
  if(!bot||JOIN_MODES.indexOf(mode)<0)return;
  bot.mode=mode;
  bot.delay=null;
 };

 Companion.prototype.release=function(){
  var core=this.game.core;
  if(core&&this.game.loaded)this.players.forEach(function(bot){core._buttons(bot.index,0,0);});
 };

 Companion.prototype.notify=function(index,phase){
  if(typeof this.game.onCompanionJoin==="function")this.game.onCompanionJoin(index+1,phase);
 };

 Companion.prototype.reset=function(){
  this.notify(0,"reset");
  this.release();
  this.nextJoin=0;this.regroupUntil=0;this.joinAttempt=null;
  this.players.forEach(function(bot){bot.delay=null;bot.selection=0;bot.idle=null;bot.connecting=false;resetCombat(bot);});
 };

 Companion.prototype.recover=function(){
  this.regroupUntil=this.game.frame+180;
  this.players.forEach(resetCombat);
  this.release();
 };

 Companion.prototype.afterStep=function(){
  if(this.creditBefore===null||this.creditBefore===undefined)return;
  var core=this.game.core;
  if(!window.UcgCompanionGate?.usesGameCredits)core.HEAPU8[core._mainram()+(SHARED_CREDITS^1)]=this.creditBefore;
  this.creditBefore=null;
 };

 Companion.prototype.tick=function(){
  var game=this.game,core=game.core,base=core._mainram(),heap=core.HEAPU8;
  var ram=new DataView(heap.buffer,base,EXTRA_RAM_END);
  var frame=game.frame;
  var firstActive=ram.getUint16(PLAYER_BASE+PLAYER_STATUS,true)===0x20;
  var credits=heap[base+(SHARED_CREDITS^1)];
  var self=this,regroup=firstActive&&frame<this.regroupUntil;
  var teammateActive=this.players.some(function(bot){
   return ram.getUint16(PLAYER_BASE+bot.index*PLAYER_SIZE+PLAYER_STATUS,true)===0x20;
  });
  var camera=ram.getInt16(CAMERA_X,true);
  var targets=teammateActive&&!regroup?inspectActors(ram,camera):{enemies:[],items:[]};
  if(this.joinAttempt&&frame>=this.joinAttempt.end){
   var pending=this.players[this.joinAttempt.index-1];
   var status=ram.getUint16(PLAYER_BASE+pending.index*PLAYER_SIZE+PLAYER_STATUS,true);
   if(status<=2){pending.connecting=false;this.notify(pending.index,"cancelled");}
   this.joinAttempt=null;
  }
  this.players.forEach(function(bot){
   var index=bot.index,actor=PLAYER_BASE+index*PLAYER_SIZE;
   var status=ram.getUint16(actor+PLAYER_STATUS,true);
   if(window.UcgCompanionGate&&!window.UcgCompanionGate.allow(index+1,status===0x20)){core._buttons(index,0,0);return;}
   var pad=0;
   if(status<=2){
    bot.selection=0;
    if(bot.health!==null)resetCombat(bot);
    if(status===1||!bot.idle)bot.idle=heap.slice(base+actor,base+actor+PLAYER_SIZE);
    if(firstActive&&bot.mode!=='off'&&game.isLiveMatch()){
     if(bot.delay===null)bot.delay=bot.mode==='immediate'?0:1800+Math.floor(Math.random()*5401);
     if(bot.delay>0)bot.delay--;
     else if(!self.joinAttempt&&frame>=self.nextJoin&&(game.keypad.currentDown&4)){
      self.joinAttempt={index:index,end:frame+12};
      self.nextJoin=frame+150;
      bot.connecting=true;
      self.notify(index,"connecting");
     }
     if(self.joinAttempt&&self.joinAttempt.index===index&&frame<self.joinAttempt.end&&(game.keypad.currentDown&4)){
      if(window.UcgCompanionGate?.usesGameCredits&&credits<1){core._buttons(index,0,0);return;}
      self.creditBefore=credits;
      if(credits===0)heap[base+(SHARED_CREDITS^1)]=1;
      if(frame%8<5)pad=128;
     }
    }
   }else if(status===0x10){
    if(self.joinAttempt&&self.joinAttempt.index===index)self.joinAttempt=null;
    // The original game handles its own character selection and shared credit.
    bot.selection++;
    if(bot.selection>=12&&bot.selection<16)pad=bot.selection%2?4:8;
    if(bot.selection>=30&&bot.selection%12<5)pad=16;
   }else if(status===0x20){
    if(bot.connecting){bot.connecting=false;self.notify(index,"joined");}
    bot.delay=null;
    pad=fight(bot,ram,actor,targets.enemies,targets.items,camera,frame,regroup);
   }
   core._buttons(index,pad,0);
  });
 };

 Companion.prototype.cleanSave=function(bytes){
  var offset=this.game.core._ramstateoffset();
  var ram=new DataView(bytes.buffer,bytes.byteOffset+offset,0x10280);
  var removed=0;
  this.players.forEach(function(bot){
   var actor=PLAYER_BASE+bot.index*PLAYER_SIZE;
   if(ram.getUint16(actor+PLAYER_STATUS,true)<=2)return;
   if(!bot.idle)throw new Error('队友入场状态尚未准备好，请稍后再存档');
   bytes.set(bot.idle,offset+actor);
   removed++;
  });
  if(removed)ram.setUint16(PARTICIPANT_COUNT,1,true);
 };

 window.KaratblzCompanion=Companion;
})();


















