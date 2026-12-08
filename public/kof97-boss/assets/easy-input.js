(function(){
 'use strict';
 function create(){
  let history=[],lastDirection=0,lastAttack=0,pending=0,pendingAt=-100,lastActive=-100,queue=[],lastCommand=-100;
  function reset(){history=[];lastDirection=0;lastAttack=0;pending=0;pendingAt=-100;lastActive=-100;queue=[];lastCommand=-100;}
  function append(tokens,value){if(tokens[tokens.length-1]!==value)tokens.push(value);}
  function command(tokens,action){
   const [a,b,c,d]=tokens.slice(-4),tail=tokens.slice(-3),last=tokens.slice(-2),horizontal=value=>value===4||value===8;
   if(a===2&&horizontal(b)&&c===2&&horizontal(d))return [2,2|b,b,2,2|d,d,d|action,action];
   if(tail.length===3&&horizontal(tail[0])&&tail[1]===2&&horizontal(tail[2])){
    const from=tail[0],to=tail[2];return from===to?[from,2,2|to,(2|to)|action,action]:[from,from|2,2,2|to,to,to|action,action];
   }
   if(last[0]===2&&horizontal(last[1])){const to=last[1];return [2,2|to,to,to|action,action];}
   if(horizontal(last[0])&&last[1]===2){const to=last[0];return [to,2,2|to,(2|to)|action,action];}
   return null;
  }
  function step(mask,frame){
   const direction=mask&15,attack=mask&240;
   if(direction)lastActive=frame;
   if(direction!==lastDirection){history.push({direction,frame});lastDirection=direction;}
   history=history.filter(event=>frame-event.frame<=55);
   if(attack&&attack!==lastAttack){pending=[16,32,64,128].includes(attack)?attack:0;pendingAt=frame;}
   lastAttack=attack;
   if(attack&&![16,32,64,128].includes(attack)){queue=[];pending=0;history=[];return mask;}
   if(queue.length)return queue.shift();
   if(!pending||frame-pendingAt>16||frame-lastActive>16||frame-lastCommand<18)return mask;
   const tokens=[];
   for(const event of history){
    const value=event.direction,horizontal=value&8?8:value&4?4:0;
    if(value&1){tokens.length=0;continue;}
    if(value&2&&horizontal){const previous=tokens[tokens.length-1];append(tokens,previous===2?horizontal:2);}
    else if(value&2)append(tokens,2);
    else if(horizontal)append(tokens,horizontal);
   }
   const move=command(tokens,pending);if(!move)return mask;
   queue=move.flatMap(value=>[value,value]);history=[];pending=0;lastCommand=frame;
   return queue.shift();
  }
  return {step,reset};
 }
 window.Kof97EasyInput={create};
})();
