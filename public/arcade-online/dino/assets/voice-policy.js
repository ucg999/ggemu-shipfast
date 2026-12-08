(function(){
 'use strict';
 window.DinoVoicePolicy={create:function(random=Math.random){
  let previous=null,lastSpoke=-Infinity,nextChat=0,ticket=null,peak=48,quiet=false,pendingStage=null,pendingClear=null;
  const cooldowns={},joins=new Map(),delays={join:8000,stage:12000,low:24000,hurt:18000,crowd:22000,clear:16000,chat:10000,follow:18000,calm:14000,learn:45000};
  function resetEvents(){joins.clear();pendingStage=pendingClear=null;}
  function next(scene,now,round,allowed=true){
   if(!scene||!round){previous=null;ticket=null;resetEvents();return null;}
   if(round!==ticket){previous=null;ticket=round;lastSpoke=-Infinity;nextChat=now+12000;peak=48;quiet=false;resetEvents();Object.keys(cooldowns).forEach(key=>delete cooldowns[key]);}
   const mates=scene.players.filter(p=>p.slot>1&&p.alive),player=scene.players[0];
   if(!allowed||scene.paused||!scene.sound){quiet=true;previous=scene;resetEvents();return null;}
   if(quiet){quiet=false;previous=scene;return null;}
   if(previous&&(scene.frame<previous.frame||scene.frame-previous.frame>180)){previous=scene;resetEvents();return null;}
   const before=previous;previous=scene;peak=Math.max(peak,player.hp<1024?player.hp:0);
   if(!scene.playing||!mates.length)return null;
   mates.filter(m=>!before||!before.players[m.slot-1].alive).forEach(m=>joins.set(m.slot,now+16000));
   for(const [slot,expires] of joins)if(expires<now||!mates.some(m=>m.slot===slot))joins.delete(slot);
   if(before&&scene.stage===before.stage+1)pendingStage={stage:scene.stage,expires:now+10000};
   if(before&&before.enemies>=2&&scene.enemies===0)pendingClear={stage:scene.stage,expires:now+8000};
   const candidates=[];
   if(player.hp<=peak*.28)candidates.push({type:'low',slot:mates[0].slot});
   if(before&&(scene.supportLevel||0)>(before.supportLevel||0))candidates.push({type:'learn',slot:mates[0].slot});
   if(pendingStage?.stage===scene.stage&&pendingStage.expires>=now)candidates.push({type:'stage',slot:mates[0].slot});
   for(const slot of joins.keys())candidates.push({type:'join',slot});
   if(before&&!player.usingSpecial&&before.players[0].hp-player.hp>=peak*.18)candidates.push({type:'hurt',slot:mates[0].slot});
   if(scene.enemies>=4)candidates.push({type:'crowd',slot:mates[0].slot});
   if(pendingClear?.stage===scene.stage&&pendingClear.expires>=now&&scene.enemies===0)candidates.push({type:'clear',slot:mates[0].slot});
   if(now>=nextChat){const speaker=mates[Math.floor(random()*mates.length)];candidates.push({type:Math.abs((speaker.x||0)-(player.x||0))>140?'follow':scene.enemies?'chat':'calm',slot:speaker.slot});}
   const event=candidates.find(item=>now-(cooldowns[item.type]??-Infinity)>=delays[item.type]);
   if(!event||now-lastSpoke<8000)return null;
   if(event.type==='join')joins.delete(event.slot);
   if(event.type==='stage')pendingStage=null;
   if(event.type==='clear')pendingClear=null;
   lastSpoke=now;nextChat=now+12000+Math.floor(random()*6000);cooldowns[event.type]=now;return event;
  }
  return {next};
 },createLearning:function(){
  let before=null,round=null,lastSeparation=-Infinity;
  return {next(scene,now,ticket,allowed){
   if(!allowed||!scene?.playing||scene.paused||!ticket){before=null;return null;}
   if(ticket!==round){before=null;round=ticket;lastSeparation=-Infinity;}
   const old=before;before=scene;if(!old||scene.frame<old.frame||scene.frame-old.frame>180||scene.stage!==old.stage)return null;
   const player=scene.players[0],mates=scene.players.filter(p=>p.slot>1&&p.alive);
   if(!mates.length)return null;
   const hit=!player.usingSpecial&&old.players[0].hp>player.hp&&scene.enemies>=2;
   const far=scene.enemies>0&&mates.every(p=>Math.abs((p.x||0)-(player.x||0))>140)&&now-lastSeparation>=15000;
   if(far)lastSeparation=now;return hit||far?{hit,separation:far}:null;
  }};
 }};
})();
