(function(){
  'use strict';
  var CREDIT=0x1cd0, PLAYER_ONE=0x16da, PLAYER_TWO=0x173a, SPRITES=0x1a800, SPRITE_SIZES=0x1b880;
  function read(game,offset){
    return game.core.HEAPU8[game.core._mainram()+offset] |
      game.core.HEAPU8[game.core._mainram()+offset+1]<<8;
  }
  function write(game,offset,value){
    var at=game.core._mainram()+offset;
    game.core.HEAPU8[at]=value&255;
    game.core.HEAPU8[at+1]=value>>>8;
  }
  function fullPower(game,player){
    // Native 68000 bytes are stored in word-swapped RAM.
    var core=game.core,ram=core._mainram(),memory=core.HEAPU8;
    memory[ram+(player===1?0x1ebc:0x1ebe)]=3;
    memory[ram+(player===1?0x16e6:0x1746)]=3;
  }
  function clamp(value,min,max){return Math.max(min,Math.min(max,value));}
  function scan(team){
    var core=team.game.core,ram=core._mainram(),memory=core.HEAPU8;
    var previous=team.sprites||{},current={},objects=[],ship=null,shipError=24;
    var expectedX=word(0x1728)/128;
    function word(offset){return memory[ram+offset]|memory[ram+offset+1]<<8;}
    for(var slot=0;slot<0x1000;slot+=8){
      var at=SPRITES+slot,code=word(at);
      if(code&0x8000)continue;
      var attr=word(at+2),color=attr&63,size=word(SPRITE_SIZES+((attr>>6)&63)*2);
      var width=(size>>4&15)*8,height=(size&15)*8;
      if(!width||!height)continue;
      var rawX=word(at+4)>>7,rawY=word(at+6)>>7;
      if(rawX>=384)rawX-=512;
      if(rawY>=384)rawY-=512;
      var x=rawY+width/2,y=320-rawX-height/2;
      if(x<0||x>240||y<18||y>320)continue;
      if(color===1&&width>=16&&width<=40&&height>=16&&height<=32){
        var error=Math.abs(x-expectedX);if(error<shipError){ship={x:x,y:y};shipError=error;}continue;
      }
      // Player planes, gunfire and launch effects use the low palettes.
      if(color<=4)continue;
      var old=previous[slot];
      if(!old||old.color!==color||Math.hypot(x-old.x,y-old.y)>33)old=null;
      var vx=old?(x-old.x)/3:0,vy=old?(y-old.y)/3:0;
      var shot=!!old&&width<=8&&height<=8&&vy>.6;
      var entry={slot:slot,x:x,y:y,vx:vx,vy:vy,color:color,shot:shot,big:width>=32||height>=32,width:width,height:height};
      current[slot]=entry;
      objects.push(entry);
    }
    team.sprites=current;
    return {ship:ship,objects:objects};
  }
  function bodyCrossing(x,y,vx,vy,halfWidth,halfHeight){
    var enter=0,leave=30;
    var axes=[[x,vx,halfWidth],[y,vy,halfHeight]];
    for(var axis=0;axis<2;axis++){
      var distance=axes[axis][0],speed=axes[axis][1],extent=axes[axis][2];
      if(Math.abs(speed)<.01){
        if(Math.abs(distance)>extent)return 0;
        continue;
      }
      var near=(-extent-distance)/speed,far=(extent-distance)/speed;
      enter=Math.max(enter,Math.min(near,far));
      leave=Math.min(leave,Math.max(near,far));
      if(leave<enter)return 0;
    }
    // Prefer immediate escape when every route starts inside the danger area.
    return 45+(30-enter)*3+(leave-enter)*2;
  }
  function flightRisk(ship,objects,dx,dy){
    var danger=0,body=0;
    for(var i=0;i<objects.length;i++){
      var item=objects[i],x=item.x-ship.x,y=item.y-ship.y;
      if(x*x+y*y>170*170)continue;
      var vx=item.vx-dx*2.25,vy=item.vy-dy*2.25;
      if(!item.shot&&(item.width>8||item.height>8)){
        body+=bodyCrossing(x,y,vx,vy,item.width/2+17,item.height/2+19);
        continue;
      }
      var speed=vx*vx+vy*vy;
      var t=speed>.02?clamp(-(x*vx+y*vy)/speed,0,24):0;
      var gap=Math.hypot(x+vx*t,y+vy*t);
      if(gap<19)danger+=(19-gap)*(item.shot?6:2)*(1-t/32);
    }
    return body+danger;
  }
  Team.prototype.fly=function(frame){
    if(frame>=this.scanAt){
      var scene=scan(this);
      if(scene.ship)this.lastShip=scene.ship;
      this.scanAt=frame+3;
      var ship=scene.ship||{x:read(this.game,0x1728)/128,y:this.lastShip?this.lastShip.y:220};
      if(!ship)return 0;
      var enemies=scene.objects,enemy=null,best=Infinity;
      for(var i=0;i<enemies.length;i++){
        var obj=enemies[i];
        if(obj.shot||obj.y>ship.y+24||(obj.width<=8&&obj.height<=8))continue;
        var cost=Math.abs(obj.x-ship.x)*.52+Math.abs(obj.y-ship.y)*.24-(obj.big?105:0);
        if(obj.slot===this.attackSlot&&frame<this.attackUntil)cost-=25;
        if(cost<best){best=cost;enemy=obj;}
      }
      if(enemy&&enemy.slot!==this.attackSlot)this.attackUntil=frame+28;
      this.attackSlot=enemy?enemy.slot:null;
      this.heavyTarget=!!(enemy&&enemy.big);
      var patrol=[[48,116],[184,142],[70,245],[186,78],[52,186],[157,259]];
      var target=patrol[Math.floor((frame-this.flightStart)/120)%patrol.length];
      var tx=enemy?clamp(enemy.x+enemy.vx*12,16,224):target[0];
      var ty=enemy?clamp(enemy.y+enemy.height/2+(enemy.big?84:68),44,282):target[1];
      var preferredX=Math.abs(tx-ship.x)>7?Math.sign(tx-ship.x):0;
      var preferredY=Math.abs(ty-ship.y)>9?Math.sign(ty-ship.y):0;
      var choice=0,safest=Infinity;
      best=Infinity;
      for(var dx=-1;dx<=1;dx++)for(var dy=-1;dy<=1;dy++){
        if(ship.x+dx*10<7||ship.x+dx*10>233||ship.y+dy*10<27||ship.y+dy*10>311)continue;
        var risk=flightRisk(ship,enemies,dx,dy);
        safest=Math.min(safest,risk);
        var nearEdge=(ship.x+dx*20<22||ship.x+dx*20>218)?5:0;
        var effort=Math.abs(dx-preferredX)*4+Math.abs(dy-preferredY)*4+nearEdge;
        if(risk+effort<best){best=risk+effort;choice=(dx<0?4:dx>0?8:0)|(dy<0?1:dy>0?2:0);}
      }
      this.steering=choice;
      this.trapped=safest>=115;
    }
    return this.steering;
  };
  function announce(phase){
    window.dispatchEvent(new CustomEvent('fireshrk-companion-state',{detail:{phase:phase}}));
  }
  function active(value){return value===1||value===0x8000;}
  function Team(game){
    this.game=game;
    this.allowed=true;
    try{this.allowed=localStorage.getItem('fireshrk-team-allowed')!=='off';}catch(error){}
    var mode=document.querySelector('[name=companion-mode][value='+(this.allowed?'on':'off')+']');if(mode)mode.checked=true;
    this.reset();
  }
  Team.prototype.reset=function(){
    this.due=0;
    this.startUntil=0;
    this.joined=false;
    this.lastActiveAt=0;
    this.credit=null;
    this.scanAt=0;this.steering=0;this.lastShip=null;this.sprites=null;
    this.flightStart=this.game.frame||0;
    this.attackSlot=null;this.attackUntil=0;this.heavyTarget=false;this.trapped=false;
    this.lastBomb=this.flightStart-900;this.dangerSince=null;
    if(this.game.loaded)this.game.core._buttons(1,0,0);
  };
  Team.prototype.setAllowed=function(value){
    this.allowed=value;
    this.reset();
  };
  Team.prototype.beforeFrame=function(){
    var game=this.game,m=game.core,frame=game.frame;
    if(!game.startedByPlayer){m._buttons(1,0,0);return;}
    var one=read(game,PLAYER_ONE),two=read(game,PLAYER_TWO);
    if(window.UcgCompanionGate&&!window.UcgCompanionGate.allow(2,active(two))){m._buttons(1,0,0);return;}
    if(active(two)){
      this.lastActiveAt=frame;
      if(!this.joined){this.joined=true;this.startUntil=0;this.due=0;announce('joined');}
      var movement=this.fly(frame);
      if(this.trapped){
        if(this.dangerSince===null)this.dangerSince=frame;
      }else this.dangerSince=null;
      // Save bombs for persistent danger with no good escape route.
      var bomb=0;
      if(this.dangerSince!==null&&frame-this.dangerSince>=9&&frame-this.lastBomb>=900&&read(game,0x1748)>0){
        this.lastBomb=frame;
        this.dangerSince=null;
      }
      if(frame-this.lastBomb<2)bomb=32;
      var fire=this.heavyTarget?frame%6<5:frame%3!==2;
      m._buttons(1,movement|(fire?16:0)|bomb,0);
      return;
    }
    if(this.joined&&frame-this.lastActiveAt<360){m._buttons(1,0,0);return;}
    if(this.joined){this.joined=false;this.due=0;announce('departed');}
    if(!this.allowed||!active(one)||(game.keypad.currentDown&12)!==12){m._buttons(1,0,0);return;}
    if(!this.due){this.due=frame+(window.UcgCompanionGate?.hasSlot(2)?1:Math.round(57.613*(15+Math.random()*15)));announce('scheduled');}
    if(frame<this.due){m._buttons(1,0,0);return;}
    if(!this.startUntil){this.startUntil=frame+40;announce('connecting');}
    if(frame>=this.startUntil){
      this.startUntil=0;
      this.due=frame+Math.round(57.613*15);
      m._buttons(1,0,0);
      return;
    }
    // Give native Start only a temporary credit, without taking the player's balance.
    this.credit=read(game,CREDIT);
    if(window.UcgCompanionGate?.usesGameCredits&&this.credit<1){this.credit=null;m._buttons(1,0,0);return;}
    if(!this.credit)write(game,CREDIT,1);
    m._buttons(1,128,0);
  };
  Team.prototype.afterFrame=function(){
    if(this.credit===null)return;
    var balance=read(this.game,CREDIT);
    var nativeBalance=this.credit||1;
    if(!window.UcgCompanionGate?.usesGameCredits&&balance<=nativeBalance&&balance>=nativeBalance-1)write(this.game,CREDIT,this.credit);
    this.credit=null;
  };
  Team.prototype.adoptScene=function(){
    this.reset();
    this.joined=!!this.game.startedByPlayer&&active(read(this.game,PLAYER_TWO));
    this.lastActiveAt=this.game.frame;
    if(this.joined)announce('joined');
  };
  window.FireshrkTeam={Team:Team,read:read,write:write,fullPower:fullPower,active:active,credit:CREDIT,one:PLAYER_ONE,two:PLAYER_TWO};
})();











