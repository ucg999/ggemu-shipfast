(function(){
 'use strict';
 // Raiden World native driver mapping. ROM F08E3/F0985: P2 status BA9;
 // FB986/F69C6: 11BA + player*70 actor. FBD A3 is the native retirement path.
 function word(b,p){return b[p]|b[p+1]<<8;}
 function put(b,p,v){b[p]=v&255;b[p+1]=v>>>8&255;}
 function clearSavedPlayer2(bytes){
  var at=0x122a;if(bytes.length<0xf800)return;
  if(!word(bytes,0xba9)&&!bytes[at])return;
  put(bytes,0xba9,0);put(bytes,0xbab,0);
  // Mirror native retirement instead of wiping a live entity/coroutine.
  if(bytes[at+0x13]&1){
   var prev=word(bytes,at+0x48),next=word(bytes,at+0x4a);
   function valid(p){return p>=0x11ba&&p+0x70<=0x7000&&(p-0x11ba)%0x70===0;}
   if(valid(prev)&&word(bytes,prev+0x4a)===at)put(bytes,prev+0x4a,valid(next)?next:0);
   if(valid(next)&&word(bytes,next+0x48)===at)put(bytes,next+0x48,valid(prev)?prev:0);
   if(!valid(prev)&&valid(next)){bytes[next+0x13]&=254;put(bytes,next+0x48,0);}
   put(bytes,at+0x48,0);put(bytes,at+0x4a,0);
  }
  var owner=word(bytes,at+8);if(owner>0&&owner<0x6ffe&&word(bytes,owner)===at)put(bytes,owner,0);
  put(bytes,at+8,0);bytes[at+0x10]=(bytes[at+0x10]+1)&255;put(bytes,at+0x14,0xd1ec);put(bytes,at+0x26,0xd1ec);
  [0x13,0x30,0x25,1,0x4f,0].forEach(function(n){bytes[at+n]=0;});put(bytes,at+0xa,0);
  // Remove only the ship's stale display tiles; leave 1P/world pixels untouched.
  for(var p=0xe800;p<0xf800;p+=8){var code=word(bytes,p+2)&4095;if((bytes[p+1]&15)===14&&code>=0x703&&code<=0x754)bytes[p+7]=0;}
 }
 function Bot(game){this.joinCredit=null;this.connectionAnnounced=false;this.game=game;this.mode='random';this.clock=0;this.nextJoin=-1;this.joinUntil=0;this.bombUntil=0;this.lastBomb=-1000;this.pad=0;this.previous={};this.wasActive=false;this.activeFrames=0;this.joins=0;this.shotFrames=0;this.bombPulses=0;this.moveFrames=0;this.shotPresses=0;this.previousShot=false;this.goal=null;this.goalUntil=0;this.axisX=0;this.axisY=0;this.axisUntilX=0;this.axisUntilY=0;this.lastShip=null;this.lastShipAt=0;this.dangerSince=0;this.formationSide=0;this.pickupTargets=0;this.targetItem=null;}
 Bot.prototype.announce=function(phase,reason){if(typeof window.dispatchEvent==='function'&&typeof CustomEvent==='function')window.dispatchEvent(new CustomEvent('raiden-companion-state',{detail:{phase:phase,reason:reason||null}}));};
 Bot.prototype.resetSteering=function(){this.goal=null;this.goalUntil=0;this.axisX=this.axisY=this.axisXLast=this.axisYLast=0;this.axisUntilX=this.axisUntilY=0;this.lastShip=null;this.lastShipAt=0;this.dangerSince=0;this.formationSide=0;this.targetItem=null;this.dodgeUntil=0;this.attackTarget=null;this.attackBody=null;this.attackUntil=0;this.patrolIndex=0;this.patrolAt=this.clock;};
 Bot.prototype.reset=function(){this.joinCredit=null;this.connectionAnnounced=false;this.announce('reset');this.nextJoin=-1;this.joinUntil=0;this.bombUntil=0;this.previous={};this.wasActive=false;this.activeFrames=0;this.pad=0;this.previousShot=false;this.resetSteering();if(this.game.core)this.game.core._buttons(1,0,0);};
 Bot.prototype.setMode=function(mode){if(['immediate','random','off'].indexOf(mode)<0)return this.mode;this.mode=mode;this.connectionAnnounced=false;this.announce(mode==='off'?'disabled':'reset');this.nextJoin=-1;this.joinUntil=0;if(mode==='off'&&this.game.core)this.game.core._buttons(1,0,0);return mode;};
 Bot.prototype.spriteView=function(){var m=this.game.core;return new Uint8Array(m.HEAPU8.buffer,m._ramview(2),4096);};
 Bot.prototype.scene=function(){
  var s=this.spriteView(),ships=[null,null],objects=[],items=[],previous=this.previous,next={};
  for(var p=0;p<s.length;p+=8){if(s[p+7]!==15||!(s[p+5]&192))continue;var code=word(s,p+2)&4095,color=s[p+1]&15,rawX=s[p+4]-(s[p+5]&1?256:0),x=s[p]-8,y=247-rawX;if(x<0||x>240||y<-24||y>280)continue;
   // Include the full bank/turn animation, not only the level-flight tiles.
   if((color===13||color===14)&&code>=0x703&&code<=0x754){var k=color-13;if(!ships[k]||p<ships[k].slot)ships[k]={x:x+8,y:y+8,slot:p};continue;}
   // Track animated sprites by slot/color, rejecting slot reuse or teleportation.
   var key=p+':'+color,old=previous[key],dt=old?this.clock-old.at:0,tracked=!!(old&&dt>0&&dt<=12&&Math.hypot(x-old.x,y-old.y)<32),vx=tracked?Math.max(-5,Math.min(5,(x-old.x)/dt)):0,vy=tracked?Math.max(-5,Math.min(5,(y-old.y)/dt)):0;
   var samples=tracked?old.samples+1:1;next[key]={x:x,y:y,at:this.clock,samples:samples};
   // Exact collectible art in the native sei440 tiles: changing weapon box,
   // B bomb, 1UP, and the full-power P box. They are never hostile targets.
   var kind=code>=1&&code<=8?'weapon':code>=10&&code<=13?'bomb':code>=16&&code<=20?'life':code>=0x100&&code<=0x102?'power':null;
   var obj={x:x,y:y,vx:vx,vy:vy,code:code,color:color,key:key,samples:samples};
   if(kind){obj.kind=kind;if(kind==='weapon')obj.weaponColor=code<=3?'red':code<=6?'blue':'green';items.push(obj);continue;}
   // Gun exhaust, shadows, explosions, and upward friendly fire must not
   // trigger defensive bombs or push the formation away from its own shots.
   if(color===4&&(code<80||code>=0x700&&code<0x720)||code>=0xf0&&code<=0xf8||code>=0x103&&code<0x200)continue;
   // Enemy shots can travel upward too; filter by artwork, not travel direction.
   obj.projectile=code>=0x24&&code<0xf0&&samples>=2&&Math.hypot(vx,vy)>.4;
   obj.enemy=code>=0x200&&!obj.projectile;
   objects.push(obj);
  }
  this.previous=next;return {ships:ships,objects:objects,items:items};
 };
 // Native hardware draws big enemies as adjacent 16px tiles. Aim at the
 // assembled body rather than treating every wing/turret as another plane.
 function enemyBodies(objects){
  var tiles=objects.filter(function(t){return t.enemy;}),grid={},used={},result=[];
  function cell(t){return t.color+':'+Math.floor(t.x/16)+':'+Math.floor(t.y/16);}
  for(var i=0;i<tiles.length;i++){var key=cell(tiles[i]);if(!grid[key])grid[key]=[];grid[key].push(i);}
  for(var start=0;start<tiles.length;start++){
   if(used[start])continue;var queue=[start],count=0,minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,vx=0,vy=0,first=tiles[start];used[start]=true;
   for(var n=0;n<queue.length;n++){
    var t=tiles[queue[n]],cx=Math.floor(t.x/16),cy=Math.floor(t.y/16);count++;minX=Math.min(minX,t.x-8);maxX=Math.max(maxX,t.x+8);minY=Math.min(minY,t.y-8);maxY=Math.max(maxY,t.y+8);vx+=t.vx;vy+=t.vy;
    for(var gx=cx-1;gx<=cx+1;gx++)for(var gy=cy-1;gy<=cy+1;gy++){
     var bucket=grid[t.color+':'+gx+':'+gy]||[];
     for(var j=0;j<bucket.length;j++){var k=bucket[j],other=tiles[k];if(!used[k]&&Math.abs(other.x-t.x)<=17&&Math.abs(other.y-t.y)<=17){used[k]=true;queue.push(k);}}
    }
   }
   result.push({key:first.key,x:(minX+maxX)/2,y:(minY+maxY)/2,vx:vx/count,vy:vy/count,left:minX,right:maxX,top:minY,bottom:maxY,width:maxX-minX,height:maxY-minY,tiles:count,large:count>=6&&(maxX-minX>=48||maxY-minY>=48)});
  }
  return result;
 }
 function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
 // Sweep the relative trajectory, including diagonal movement, over half a second.
 function sweep(t,ship,mx,my){
  var speed=mx&&my?1.414:2,dx=t.x-ship.x,dy=t.y-ship.y,vx=t.vx-mx*speed,vy=t.vy-my*speed;
  var v2=vx*vx+vy*vy,eta=v2>.01?clamp(-(dx*vx+dy*vy)/v2,0,36):0;
  return {eta:eta,distance:Math.hypot(dx+vx*eta,dy+vy*eta),now:Math.hypot(dx,dy)};
 }
 function closestApproach(t,ship){return sweep(t,ship,0,0);}
 // Compare all eight directions and stop; danger overrides ordinary turn hysteresis.
 Bot.prototype.evade=function(ship,threats,mx,my){
  var shots=threats.filter(function(t){return t.projectile&&Math.hypot(t.x-ship.x,t.y-ship.y)<180;});
  shots.sort(function(a,b){return Math.hypot(a.x-ship.x,a.y-ship.y)-Math.hypot(b.x-ship.x,b.y-ship.y);});shots=shots.slice(0,32);
  function danger(x,y){var sum=0;for(var i=0;i<shots.length;i++){var a=sweep(shots[i],ship,x,y);if(a.distance<30)sum+=(30-a.distance)*(a.distance<13?12:1)*(1-a.eta/60);}return sum;}
  var intended=danger(mx,my);if(intended<8)return {x:mx,y:my,risk:intended};
  var best=Infinity,result={x:mx,y:my,risk:intended};
  for(var x=-1;x<=1;x++)for(var y=-1;y<=1;y++){
   if(ship.x+x*16<12||ship.x+x*16>210||ship.y+y*16<18||ship.y+y*16>244)continue;
   var risk=danger(x,y),cost=risk+Math.abs(x-mx)*3+Math.abs(y-my)*3;
   if(this.dodgeUntil>this.clock&&(x!==this.dodgeX||y!==this.dodgeY))cost+=4;
   for(var j=0;j<threats.length;j++){var t=threats[j];if(t.enemy&&Math.hypot(t.x-ship.x-x*16,t.y-ship.y-y*16)<24)cost+=100;}
   if(cost<best){best=cost;result={x:x,y:y,risk:risk};}
  }
  this.dodgeX=result.x;this.dodgeY=result.y;this.dodgeUntil=this.clock+9;return result;
 };
 Bot.prototype.steerAxis=function(delta,axis,until,urgent){var previous=this[axis],last=this[axis+'Last']||previous,desired=Math.abs(delta)<(previous?5:10)?0:(delta<0?-1:1);if(desired&&last&&desired!==last&&this.clock<this[until]&&!urgent)return previous;if(desired!==previous){this[axis]=desired;if(desired){this[axis+'Last']=desired;this[until]=this.clock+10;}}return desired;};
 Bot.prototype.decide=function(ram){
  var scene=this.scene(),ship=scene.ships[1],p1=scene.ships[0];
  if(ship){this.lastShip=ship;this.lastShipAt=this.clock;}else if(this.lastShip&&this.clock-this.lastShipAt<=12)ship=this.lastShip;
  if(!ship)return 0;
  // Seek firing lanes across the entire playfield rather than tethering to
  // P1 or choosing only bottom-row waypoints. Stay below the selected enemy
  // so the native upward gunfire can hit it without ramming its body.
  var threats=scene.objects,incoming=[],urgent=false,enemies=enemyBodies(threats),enemy=null,enemyCost=Infinity;
  for(var ei=0;ei<enemies.length;ei++){
   var et=enemies[ei];if(et.bottom<-8||et.top>248)continue;
   var cost=Math.abs(et.x-ship.x)*.65+Math.abs(et.y-ship.y)*.28+(et.top>ship.y?18:0)-(et.large?110:0);
   // Sprite slots can move as new enemies spawn; retain a nearby body by position.
   if(this.attackTarget===et.key&&this.clock<this.attackUntil||this.attackBody&&this.attackBody.large===et.large&&Math.hypot(et.x-this.attackBody.x,et.y-this.attackBody.y)<28)cost-=30;
   if(cost<enemyCost){enemyCost=cost;enemy=et;}
  }
  var targetX,targetY,targetChanged=false;
  this.attackBody=enemy;
  if(enemy){targetChanged=this.attackTarget!==enemy.key;if(targetChanged)this.attackUntil=this.clock+30;this.attackTarget=enemy.key;targetX=clamp(enemy.x+enemy.vx*10,18,206);targetY=clamp(enemy.large?enemy.bottom+enemy.vy*6+42:enemy.y+enemy.vy*6+58,30,236);}
  else{
   this.attackTarget=null;var patrol=[{x:48,y:72},{x:180,y:114},{x:68,y:216},{x:182,y:58},{x:40,y:158},{x:160,y:218}];
   if(!Number.isInteger(this.patrolIndex))this.patrolIndex=0;if(!this.patrolAt)this.patrolAt=this.clock;
   var waypoint=patrol[this.patrolIndex];if(this.clock-this.patrolAt>180||this.clock-this.patrolAt>30&&Math.hypot(ship.x-waypoint.x,ship.y-waypoint.y)<18){this.patrolIndex=(this.patrolIndex+1)%patrol.length;this.patrolAt=this.clock;waypoint=patrol[this.patrolIndex];targetChanged=true;}
   targetX=waypoint.x;targetY=waypoint.y;
  }
  function risk(x,y){var total=0;for(var n=0;n<threats.length;n++){var t=threats[n];if(t.y<y-110)continue;var dx=x-(t.x+t.vx*9),dy=y-(t.y+t.vy*9),d2=dx*dx+dy*dy;total+=2200/(d2+80);if(d2<256)total+=35;}return total;}
  for(var k=0;k<threats.length;k++){var t=threats[k];if(!t.projectile)continue;var approach=closestApproach(t,ship);if(approach.eta>=0&&approach.eta<=36&&approach.distance<20){incoming.push(approach);if(approach.eta<8&&approach.distance<10)urgent=true;}}
  var item=null,itemScore=Infinity,currentRisk=risk(ship.x,ship.y),gunColor=word(ram,0xbb1)>0?'red':word(ram,0xbb3)>0?'blue':null;
  if(!urgent)for(var q=0;q<scene.items.length;q++){
   var candidate=scene.items[q],distance=Math.hypot(candidate.x-ship.x,candidate.y-ship.y);if(candidate.y<55||candidate.y>242||distance>135)continue;
   if(p1&&Math.hypot(candidate.x-p1.x,candidate.y-p1.y)+24<distance)continue;
   // Keep pressure on large targets; collect nearby upgrades without long detours.
   if(enemy&&enemy.large&&distance>60&&candidate.kind!=='life'&&candidate.kind!=='power')continue;
   // Red/blue boxes cycle: keep the current main gun instead of exchanging upgrades.
   if(candidate.kind==='weapon'&&gunColor&&candidate.weaponColor&&candidate.weaponColor!=='green'&&candidate.weaponColor!==gunColor)continue;
   if(risk(candidate.x,candidate.y)>currentRisk+5)continue;
   var priority=candidate.kind==='life'?32:candidate.kind==='power'?24:candidate.kind==='bomb'&&word(ram,0xbb9)<3?20:12,value=distance-priority-(candidate.kind==='weapon'&&candidate.weaponColor===gunColor?28:0);
   if(value<itemScore){itemScore=value;item=candidate;}
  }
  if(item){targetX=clamp(item.x+item.vx*5,18,206);targetY=clamp(item.y+item.vy*5,24,236);if(this.targetItem!==item.key)this.pickupTargets++;this.targetItem=item.key;}else this.targetItem=null;
  function score(x,y){return risk(x,y)+Math.hypot(x-ship.x,y-ship.y)*.11+Math.hypot(x-targetX,y-targetY)*(item ? .42 : enemy ? .32 : .26)+(p1&&Math.hypot(x-p1.x,y-p1.y)<24?5:0);}
  if(!this.goal||this.clock>=this.goalUntil||urgent||targetChanged){
   var choices=[{x:ship.x,y:ship.y},{x:targetX,y:targetY}],oldGoal=this.goal;
   if(oldGoal)choices.push(oldGoal);
   for(var dx=-44;dx<=44;dx+=22)for(var dy=-25;dy<=25;dy+=25)choices.push({x:clamp(ship.x+dx,18,206),y:clamp(ship.y+dy,18,236)});
   var best=Infinity,goal=oldGoal;for(var j=0;j<choices.length;j++){var c=choices[j],cost=score(c.x,c.y);if(cost<best){best=cost;goal=c;}}
   if(oldGoal&&!urgent&&!item&&!targetChanged&&score(oldGoal.x,oldGoal.y)<=best+3)goal=oldGoal;
   this.goal={x:goal.x,y:goal.y};this.goalUntil=this.clock+(urgent?6:15);
  }
  var mx=this.steerAxis(this.goal.x-ship.x,'axisX','axisUntilX',urgent),my=this.steerAxis(this.goal.y-ship.y,'axisY','axisUntilY',urgent);
  var avoidance=this.evade(ship,threats,mx,my);mx=avoidance.x;my=avoidance.y;
  var pad=(mx<0?4:mx>0?8:0)|(my<0?1:my>0?2:0);
  if(incoming.length>=2){if(!this.dangerSince)this.dangerSince=this.clock;}else this.dangerSince=0;
  // Bomb only for tracked inbound projectiles that remain dangerous after
  // steering. Ignore ship density, collectibles and the spawn shield.
  var trapped=risk(clamp(ship.x+mx*18,18,206),clamp(ship.y+my*18,24,234))>8;
  if(urgent&&trapped&&incoming.length>=2&&this.dangerSince&&this.clock-this.dangerSince>=9&&this.activeFrames>120&&ram[0x123b]===0&&this.clock-this.lastBomb>=900&&word(ram,0xbb9)>0){this.lastBomb=this.clock;this.bombUntil=this.clock+2;this.bombPulses++;this.dangerSince=0;}
  return pad;
 };
 // A free 2P ticket exists only around one native frame. Never synthesize
 // coin-button input, and preserve any credits that belong to the player.
 Bot.prototype.afterStep=function(){
  if(!this.joinCredit||!this.game.core)return;
  var m=this.game.core,ram=new Uint8Array(m.HEAPU8.buffer,m._ramview(0),0x7000),ticket=this.joinCredit;
  this.joinCredit=null;
  if(window.UcgCompanionGate?.usesGameCredits)return;
  var joined=word(ram,0xba9)!==0,credits=word(ram,0x404);
  if(ticket.added&&!joined&&credits>0)put(ram,0x404,credits-1);
  else if(!ticket.added&&joined)put(ram,0x404,Math.min(65535,credits+1));
 };
 Bot.prototype.tick=function(){
  if(!this.game.loaded)return;this.afterStep();var m=this.game.core,ram=new Uint8Array(m.HEAPU8.buffer,m._ramview(0),0x7000);this.clock++;
  var active=word(ram,0xba9)!==0,hasPlayer1=word(ram,0xb83)!==0,playing=hasPlayer1&&ram[0x11ba]!==0&&(word(ram,0x406)===1||word(ram,0x406)===2);
  if(window.UcgCompanionGate&&!window.UcgCompanionGate.allow(2,active)){m._buttons(1,0,0);return;}
  if(this.mode==='off'){m._buttons(1,0,0);return;}
  if(!active){
   this.pad=0;this.activeFrames=0;this.previous={};this.previousShot=false;this.resetSteering();
   if(this.wasActive){this.nextJoin=-1;this.wasActive=false;this.connectionAnnounced=false;this.announce('departed');}
   if(!playing){
    // Respawn and stage transitions may briefly clear the actor or phase.
    // Retain the deadline while 1P's paid game is still alive.
    if(!hasPlayer1){if(this.connectionAnnounced)this.announce('reset');this.connectionAnnounced=false;this.nextJoin=-1;}
    this.joinUntil=0;m._buttons(1,0,0);return;
   }
   if(this.nextJoin<0){this.nextJoin=this.clock+(this.mode==='immediate'?1:Math.floor((15+Math.random()*15)*59.6));this.announce('scheduled');}
   if(this.clock>=this.nextJoin-120&&!this.connectionAnnounced){this.connectionAnnounced=true;this.announce('connecting');}
   if(this.clock>=this.nextJoin&&!this.joinUntil){this.joinUntil=this.clock+18;this.nextJoin=this.clock+180;}
   var start=this.joinUntil>this.clock?128:0;if(this.joinUntil&&this.clock>=this.joinUntil)this.joinUntil=0;
   if(start){var credits=word(ram,0x404);if(window.UcgCompanionGate?.usesGameCredits&&credits<1){m._buttons(1,0,0);return;}this.joinCredit={added:credits===0};if(credits===0)put(ram,0x404,1);}
   m._buttons(1,start,0);return;
  }
  if(!this.wasActive){this.wasActive=true;this.connectionAnnounced=false;this.announce('joined');this.joins++;this.joinUntil=0;this.nextJoin=-1;}
  this.activeFrames++;if(this.clock%3===0)this.pad=this.decide(ram);
  // Three frames down, two up: about twelve real presses per second.
  var shot=this.activeFrames%5<3,pad=this.pad|(shot?16:0);if(this.clock<this.bombUntil)pad|=32;m._buttons(1,pad,0);if(shot){this.shotFrames++;if(!this.previousShot)this.shotPresses++;}this.previousShot=shot;if(pad&15)this.moveFrames++;
 };
 window.RaidenCompanion={create:function(game){return new Bot(game);},clearSavedPlayer2:clearSavedPlayer2};
})();
