const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
let data,teams=[[],[]],slots=[0,0],phase='idle',clock=0,last=performance.now(),muted=true,fx=[],throwing=null,audio;
let trails=[],particles=[];
const images=new Map(),queue=[];
const image=name=>{if(!images.has(name)){const img=new Image();img.src='../sprites/'+name+'.png';images.set(name,img);}return images.get(name);};
const WINGED_DEX=new Set([15,49,123,212,251,643,724]);
const roster=i=>data.roster[i],flying=m=>WINGED_DEX.has(roster(m.index)[0])||data.flying.includes(m.index)||(data.types[roster(m.index)[0]]??[]).includes('飞行'),waterOnly=m=>data.waterOnlyDex.includes(roster(m.index)[0]);
const LAND_RADIUS=238;
const wet=m=>Math.hypot(m.x-320,m.y-320)>LAND_RADIUS-3;
// Preserve species size differences and tune silhouettes that read too large.
const SIZE_ADJUSTMENTS={1:.8,6:2,150:.8,151:.5,160:1.35,251:.5,90004:1.4,90008:1.4};
const FLIGHT_POSES={16:[11,13,42,38],18:[2,4,76,72]};
const size=m=>Math.max(44,Math.min(260,60*Math.sqrt((data.heights[roster(m.index)[0]]??1)/.4)*(data.legendaries.includes(m.index)?1.5:1)*(SIZE_ADJUSTMENTS[roster(m.index)[0]]??1))); 
function flightHeight(m){return flying(m)?m.altitude??0:0;}
function stepFlight(m,dt){
 if(!flying(m)){m.altitude=0;return;}
 const hovering=(phase==='battle'?145:125)+Math.sin(clock*.85+m.seed)*32;
 const cycle=(clock+m.seed*1.7)%12,landing=!wet(m)&&cycle>=7&&cycle<10;
 const desired=m.hp<=0?0:landing?0:(m.diveUntil??0)>clock?(wet(m)?42:0):hovering;
 const ceiling=Math.max(0,m.y-size(m)-20),target=Math.min(ceiling,desired),speed=target<flightHeight(m)?360:95;
 m.altitude=flightHeight(m)+Math.sign(target-flightHeight(m))*Math.min(Math.abs(target-flightHeight(m)),speed*dt);
}
function legal(m){const margin=size(m)*.52+8;m.x=Math.max(margin,Math.min(640-margin,m.x));const top=size(m)+(flying(m)?120:waterOnly(m)?40:12);m.y=Math.max(top,Math.min(616,m.y));const dx=m.x-320,dy=m.y-320,r=Math.hypot(dx,dy)||1;
 if(waterOnly(m)&&r<LAND_RADIUS+22){
  let best=null,distance=Infinity;
  for(let step=0;step<64;step++){const angle=step*Math.PI/32,x=320+Math.cos(angle)*(LAND_RADIUS+22),y=320+Math.sin(angle)*(LAND_RADIUS+22);if(x<margin||x>640-margin||y<top||y>616)continue;const d=(x-m.x)**2+(y-m.y)**2;if(d<distance){best={x,y};distance=d;}}
  if(best){m.x=best.x;m.y=best.y;}
 }
 if(!waterOnly(m)&&!flying(m)&&!(data.types[roster(m.index)[0]]??[]).includes('水')&&r>LAND_RADIUS-size(m)*.3){m.x=320+dx/r*(LAND_RADIUS-size(m)*.3);m.y=320+dy/r*(LAND_RADIUS-size(m)*.3);}
}
function body(m){
 const bounds=data.bounds[roster(m.index)[0]],s=size(m),scale=s/Math.max(bounds[2],bounds[3]),w=bounds[2]*scale,h=bounds[3]*scale;
 const inWater=wet(m)&&!flying(m),jump=Math.sin(Math.min(1,m.jump/.65)*Math.PI)*(inWater?55:12),alt=flightHeight(m);
 return{x:m.x,y:m.y-alt-jump-(m.dodgeHop??0)-h*(inWater&&!jump?.02:.5),radius:Math.max(w*.43,h*.36)};
}
function separate(a,b){
 for(let pass=0;pass<12;pass++){
  const ac=body(a),bc=body(b);let dx=bc.x-ac.x,dy=bc.y-ac.y,d=Math.hypot(dx,dy);const min=ac.radius+bc.radius+8;
  if(d>=min-.2)return;if(d<.01){dx=1;dy=0;d=1;}
  const push=(min-d)/2+1;a.x-=dx/d*push;a.y-=dy/d*push;b.x+=dx/d*push;b.y+=dy/d*push;legal(a);legal(b);
 }
}
function startDash(source,target){
 if(flying(source))source.diveUntil=clock+.65;
 const dx=source.x-target.x,dy=source.y-target.y,d=Math.hypot(dx,dy)||1,gap=(size(source)+size(target))*.43;
 const destination={...source,x:target.x+dx/d*gap,y:target.y+dy/d*gap};legal(destination);
 const duration=Math.max(.18,Math.min(.38,Math.hypot(destination.x-source.x,destination.y-source.y)/900));
 source.dash={x:source.x,y:source.y,toX:destination.x,toY:destination.y,age:0,duration,sample:0};return duration;
}
function stepDash(m,dt,side){
 const dash=m.dash;if(!dash)return false;
 dash.age+=dt;dash.sample+=dt;
 if(dash.sample>=.03){trails.push({mon:{...m,dash:null,glow:0,flash:0},side,age:0});dash.sample=0;}
 const t=Math.min(1,dash.age/dash.duration),ease=1-(1-t)**2;
 m.x=dash.x+(dash.toX-dash.x)*ease;m.y=dash.y+(dash.toY-dash.y)*ease;legal(m);
 if(t===1)m.dash=null;return true;
}
function startDodge(target,source){
 const dx=target.x-source.x,dy=target.y-source.y,d=Math.hypot(dx,dy)||1,distance=Math.min(110,65+size(target)*.2);
 let destination=null,best=-1,direction=1;
 for(const sign of [-1,1]){
  const candidate={...target,x:target.x-dy/d*distance*sign,y:target.y+dx/d*distance*sign};legal(candidate);
  const moved=Math.hypot(candidate.x-target.x,candidate.y-target.y);
  if(moved>best){best=moved;destination=candidate;direction=sign;}
 }
 target.dash=null;target.dodge={x:target.x,y:target.y,toX:destination.x,toY:destination.y,age:0,duration:.36,sample:0,direction};
 target.tx=destination.x;target.ty=destination.y;
}
function stepDodge(m,dt,side){
 const dodge=m.dodge;if(!dodge)return false;
 dodge.age+=dt;dodge.sample+=dt;
 if(dodge.sample>=.035){trails.push({mon:{...m,dash:null,dodge:null,glow:0,flash:0},side,age:0});dodge.sample=0;}
 const t=Math.min(1,dodge.age/dodge.duration),move=Math.min(1,t/.65),ease=1-(1-move)**3;
 m.x=dodge.x+(dodge.toX-dodge.x)*ease;m.y=dodge.y+(dodge.toY-dodge.y)*ease;
 m.lean=dodge.direction*Math.sin(t*Math.PI)*.2;m.dodgeHop=wet(m)?0:Math.sin(t*Math.PI)*8;legal(m);
 if(t===1){m.dodge=null;m.lean=0;m.dodgeHop=0;}return true;
}
function make(index,side=0,slot=0){const m={altitude:0,index,hp:roster(index)[3],x:side?430:210,y:side?360:280,tx:320,ty:320,seed:slot*2+side,flash:0,jump:0,glow:0};legal(m);return m;}
function sound(kind){if(muted)return;try{audio??=new AudioContext();void audio.resume();const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;o.type=kind==='beam'?'triangle':'sine';o.frequency.setValueAtTime(kind==='capture'?1174:kind==='beam'?740:kind==='evolve'?520:kind==='hit'?220:360,t);o.frequency.exponentialRampToValueAtTime(kind==='capture'?1568:kind==='evolve'?900:90,t+.16);g.gain.setValueAtTime(.035,t);g.gain.exponentialRampToValueAtTime(.001,t+.2);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.21);}catch{}}
function active(side){return teams[side][slots[side]];}
function event(e){
 if(e.kind==='mute'){muted=e.muted;return;}
 if(e.kind==='idle'){phase='idle';throwing=null;teams=[e.team.map((i,s)=>make(i,0,s)),[]];slots=[0,0];fx=[];trails=[];particles=[];return;}
 if(e.kind==='capture'||e.kind==='throw'){if(phase!=='capture'||active(0)?.index!==e.index)teams=[[make(e.index)],[]];phase='capture';slots=[0,0];if(e.kind==='capture'){throwing=null;active(0).captureScale=1;active(0).captureOffsetY=0;}if(e.kind==='throw'){const m=active(0),point=body(m);throwing={age:0,ball:e.ball,x:m.x,y:m.y,aimX:point.x,aimY:point.y,caught:e.caught===true,resolved:false,stage:'flight'};m.jump=0;sound('ball');}return;}
 if(!e.units)return;
 for(let side=0;side<2;side++)teams[side]=e.units[side].map((u,s)=>{const m=teams[side][s]??make(u.index,side,s);if(m.index!==u.index)m.glow=1.2;Object.assign(m,u);legal(m);image(roster(m.index)[0]);return m;});
 slots=[e.ally,e.enemy];
 if(e.kind==='deploy'){phase='battle';trails=[];particles=[];teams.flat().forEach(m=>{m.dash=null;m.dodge=null;m.lean=0;m.dodgeHop=0;});for(let side=0;side<2;side++){const m=active(side);m.x=side?430:210;m.y=side?360:280;m.glow=.6;m.altitude=0;m.diveUntil=0;legal(m);}sound('ball');}
 if(e.kind==='cast'){phase='battle';const m=active(e.side??0);if(m)m.glow=.22;}
 if(e.kind==='clash'){
  phase='battle';fx=fx.filter(f=>f.melee&&!f.clash);
  fx.push({clash:true,age:0,source:active(0),target:active(1),skills:e.skills,winner:e.winner,powers:e.powers});sound('beam');
 }
 if(e.kind==='hit'||e.kind==='miss'){phase='battle';const source=active(e.side??0),target=active(1-(e.side??0));if(!source||!target)return;if(e.clash){target.flash=.5;return;}source.jump=wet(source)&&!flying(source)?.65:0;const melee=e.melee??(data.melee?.[source.index]===e.skill||e.skill!==roster(source.index)[6]&&/撞|抓|爪|咬|牙|拳|踢|掌|劈|鞭/.test(e.skill??'')),charged=!melee&&e.skill===roster(source.index)[6]&&e.skill!=='攻击',travel=melee?startDash(source,target):.35;if(e.kind==='miss'){startDodge(target,source);}else target.flash=.35;
  source.attackStart=clock;source.attackUntil=clock+.65;source.ranged=!melee;
  fx.push({age:0,travel,melee,charged,source,target,sx:body(source).x,sy:body(source).y,x:body(target).x,y:body(target).y,skill:e.skill??'攻击',hit:e.kind==='hit',color:'#'+(data.colors[roster(source.index)[2]]??'ffffff')});sound(charged?'beam':'hit');
 }
 if(e.kind==='evolve'){sound('evolve');}
 if(e.kind==='bout'){phase='bout';sound('evolve');}
 if(e.kind==='finish'){phase='finish';fx=[];trails=[];particles=[];teams.flat().forEach(m=>{m.dash=null;m.dodge=null;m.lean=0;m.dodgeHop=0;});const side=e.won?0:1;teams[1-side]=[];const living=teams[side].filter(m=>m.hp>0);living.forEach((m,i)=>{m.x=320+(i-(living.length-1)/2)*100;m.y=320;legal(m);m.glow=1;});sound('evolve');}
}
function ellipse(x,y,rx,ry,color){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();}
function terrain(){ctx.fillStyle='#438da4';ctx.fillRect(0,0,640,640);ctx.strokeStyle='#77bbcf55';ctx.lineWidth=2;
 for(let y=18;y<640;y+=30)for(let x=15;x<640;x+=43){ctx.beginPath();ctx.moveTo(x+Math.sin(clock+y)*3,y);ctx.lineTo(x+14+Math.sin(clock+y)*3,y);ctx.stroke();}
 ellipse(320,326,LAND_RADIUS,LAND_RADIUS,'#254f5655');ellipse(320,320,LAND_RADIUS,LAND_RADIUS,'#dbd8a4');ellipse(320,320,LAND_RADIUS-7,LAND_RADIUS-7,'#b8c68c');
 ctx.strokeStyle='#e0e1b955';ctx.lineWidth=2;ctx.beginPath();ctx.arc(320,320,49,0,Math.PI*2);ctx.moveTo(320,320-LAND_RADIUS+7);ctx.lineTo(320,320+LAND_RADIUS-7);ctx.stroke();ctx.strokeStyle='#85b7bc';ctx.lineWidth=6;ctx.strokeRect(3,3,634,634);
}
function groundShadow(m,jump){
 const capture=m.captureScale??1;if(capture<=0||wet(m)&&!flying(m))return;
 const bounds=data.bounds[roster(m.index)[0]],scale=size(m)/Math.max(bounds[2],bounds[3]),width=(data.footprints?.[roster(m.index)[0]]??bounds[2]*.7)*scale;
 const height=flightHeight(m)+jump+(m.dodgeHop??0),air=height>3;
 const rx=Math.max(8,width*.58)*capture*(1-Math.min(.4,height/450)),ry=Math.max(2.5,Math.min(8,size(m)*.035))*capture;
 const opacity=(m.hp<=0?.12:air?Math.max(.1,.25-height/1100):.3);
 ctx.save();ctx.translate(m.x,m.y+.5);ctx.scale(rx,ry);
 const gradient=ctx.createRadialGradient(0,0,0,0,0,1);gradient.addColorStop(0,`rgba(20,31,24,${opacity})`);gradient.addColorStop(.42,`rgba(20,31,24,${opacity*.62})`);gradient.addColorStop(1,'rgba(20,31,24,0)');
 ctx.fillStyle=gradient;ctx.beginPath();ctx.ellipse(0,0,1,1,0,0,Math.PI*2);ctx.fill();ctx.restore();
 if(!air)ellipse(m.x,m.y,Math.max(5,width*.32)*capture,Math.max(1.2,ry*.3),'rgba(20,31,24,.16)');
}
function animatedSprite(m,s,inWater,jump,alpha){
 const entry=window.PMD_SPRITES?.[roster(m.index)[0]];if(!entry)return false;
 const attacking=(m.attackUntil??0)>clock;
 const name=attacking?(m.ranged?'Shoot':'Attack'):m.flash>0?'Hurt':phase==='battle'?'Walk':'Idle';
 const a=entry[name]??entry.Idle;if(!a)return false;
 const key='pmd-'+a.file;let img=images.get(key);if(!img){img=new Image();img.src='../pmd/'+a.file;images.set(key,img);}if(!img.complete||!img.naturalWidth)return false;
 const durations=a.durations,total=durations.reduce((x,y)=>x+y,0);let t=((attacking?clock-(m.attackStart??clock):clock)*60)%total,frame=0;while(frame<durations.length-1&&t>=durations[frame])t-=durations[frame++];
 const row=Math.min(2,Math.floor(img.naturalHeight/a.h)-1),scale=s/(entry.Idle?.h??a.h);
 ctx.globalAlpha=alpha??(m.hp<=0?.25:1);ctx.drawImage(img,frame*a.w,row*a.h,a.w,a.h,-a.w*scale/2,-a.h*scale+(inWater&&!jump?s*.3:0),a.w*scale,a.h*scale);return true;
}
function sprite(m,side,ghostAlpha=null){const dex=roster(m.index)[0],flightPose=FLIGHT_POSES[dex]&&flightHeight(m)>8,img=image(flightPose?'flying-'+dex:dex),s=size(m),inWater=wet(m)&&!flying(m),jump=Math.sin(Math.min(1,m.jump/.65)*Math.PI)*(inWater?55:12),alt=flightHeight(m);
 if(ghostAlpha===null)groundShadow(m,jump);
 if(inWater){ellipse(m.x,m.y+1,s*.46,7,'#95d7df77');ctx.save();ctx.beginPath();ctx.rect(0,0,640,m.y+2+jump);ctx.clip();}
 ctx.save();ctx.translate(m.x,m.y-alt-jump-(m.dodgeHop??0)+(m.captureOffsetY??0));ctx.scale(m.captureScale??1,m.captureScale??1);ctx.rotate(m.lean??0);if(side===1)ctx.scale(-1,1);ctx.imageSmoothingEnabled=false;
 const bounds=flightPose?FLIGHT_POSES[dex]:data.bounds[dex];if(!animatedSprite(m,s,inWater,jump,ghostAlpha)&&img.complete&&img.naturalWidth&&bounds){const [x,y,w,h]=bounds,scale=s/Math.max(w,h);const sink=inWater&&!jump?h*scale*.48:0;ctx.globalAlpha=ghostAlpha??(m.hp<=0?.25:1);ctx.drawImage(img,x,y,w,h,-w*scale/2,-h*scale+sink,w*scale,h*scale);}
 if(m.glow>0){ctx.strokeStyle=`rgba(238,255,170,${Math.min(.8,m.glow)})`;ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,-s/2,s*.65+Math.sin(clock*12)*3,0,Math.PI*2);ctx.stroke();}
 if(m.flash>0){ellipse(0,-s*.5,s*.4,s*.4,'#fff6');}ctx.restore();if(inWater)ctx.restore();
 if(inWater){ctx.strokeStyle='#ace5e577';ctx.beginPath();ctx.ellipse(m.x,m.y+2,s*.42,5,0,0,Math.PI);ctx.stroke();}
 if(ghostAlpha===null&&(phase==='battle'||phase==='bout')){const hp=Math.max(0,m.hp)/roster(m.index)[3];ctx.fillStyle='#172e35';ctx.fillRect(m.x-23,m.y-s-alt-jump-10,46,5);ctx.fillStyle=hp>.3?'#bbeb79':'#f59978';ctx.fillRect(m.x-22,m.y-s-alt-jump-9,44*hp,3);}
}
function burst(x,y,colors,count=24){
 for(let i=0;i<count&&particles.length<180;i++){
  const a=Math.random()*Math.PI*2,speed=45+Math.random()*140;
  particles.push({x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,life:.3+Math.random()*.3,color:colors[i%colors.length],size:2+Math.random()*2});
 }
}
function laser(from,to,color,alpha=1){
 ctx.save();ctx.globalAlpha=alpha;ctx.lineCap='round';ctx.strokeStyle=color;ctx.shadowColor=color;ctx.shadowBlur=15;ctx.lineWidth=15;
 ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(to.x,to.y);ctx.stroke();ctx.shadowBlur=0;
 ctx.strokeStyle='#e5f8ff';ctx.lineWidth=6;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();ctx.restore();
}
function chargedEffect(f){
 const from=body(f.source),aim=f.hit?body(f.target):{x:f.x,y:f.y},reach=Math.min(1,f.age/.1),to={x:from.x+(aim.x-from.x)*reach,y:from.y+(aim.y-from.y)*reach};
 laser(from,to,f.color,Math.min(1,f.age/.06,Math.max(0,(.85-f.age)/.18)));
 if(reach===1&&f.hit&&!f.impactParticles){f.impactParticles=true;burst(aim.x,aim.y,[f.color,'#fff'],16);}
}
function clashEffect(f){
 if(!f.points)f.points=[body(f.source),body(f.target)];
 const points=f.points,mons=[f.source,f.target],meeting={x:(points[0].x+points[1].x)/2,y:(points[0].y+points[1].y)/2};
 const colors=mons.map(m=>'#'+(data.colors[roster(m.index)[2]]??'ffffff'));
 if(f.age<.2){
  const p=f.age/.2;
  for(let side=0;side<2;side++){const from=points[side],x=from.x+(meeting.x-from.x)*p,y=from.y+(meeting.y-from.y)*p;if(f.skills[side]===roster(mons[side].index)[6])laser(body(mons[side]),{x,y},colors[side]);else{ellipse(x,y,5,5,colors[side]);ellipse(x-1,y-1,2,2,'#f4fdff');}}
  return;
 }
 if(!f.collided){f.collided=true;burst(meeting.x,meeting.y,colors,30);}
 if(f.age<.32)for(let side=0;side<2;side++){if((f.winner<0||side!==f.winner)&&f.skills[side]===roster(mons[side].index)[6])laser(body(mons[side]),meeting,colors[side],Math.max(0,1-(f.age-.2)/.12));}
 if(f.winner<0)return;
 const p=Math.min(1,(f.age-.2)/.32),to=points[1-f.winner],x=meeting.x+(to.x-meeting.x)*p,y=meeting.y+(to.y-meeting.y)*p;
 const charged=f.skills[f.winner]===roster(mons[f.winner].index)[6];
 if(charged&&f.age<.85)laser(body(mons[f.winner]),{x,y},colors[f.winner],Math.min(1,(.85-f.age)/.18));
 if(p<1&&!charged){ellipse(x,y,5,5,colors[f.winner]);ellipse(x-1,y-1,2,2,'#f4fdff');}
 else if(p===1&&!f.impacted){f.impacted=true;burst(to.x,to.y,[colors[f.winner],'#f4fdff'],18);}
}
function effect(f){if(f.clash){clashEffect(f);return;}if(f.charged&&!f.melee){chargedEffect(f);return;}const p=Math.min(1,f.age/f.travel),x=f.sx+(f.x-f.sx)*p,y=f.sy+(f.y-f.sy)*p;ctx.strokeStyle=f.color;ctx.fillStyle=f.color;ctx.lineWidth=3;
 if(p<1){if(!f.melee){ellipse(x,y,f.charged?9:5,f.charged?9:5,f.color);ellipse(x-1,y-1,f.charged?3:1.5,f.charged?3:1.5,'#f4fdff');}return;}if(!f.hit)return;if(!f.melee){if(!f.impactParticles){f.impactParticles=true;burst(f.x,f.y,[f.color,'#f4fdff'],18);}return;}const point=body(f.target),scale=Math.max(1,Math.min(2.5,size(f.target)/75));ctx.save();ctx.translate(point.x,point.y);ctx.scale(scale,scale);ctx.globalAlpha=Math.max(0,1-(f.age-f.travel)/.65);ctx.strokeStyle='#f7fff1';ctx.fillStyle='#f7fff1';ctx.lineWidth=4;ctx.shadowColor=f.color;ctx.shadowBlur=6;
 if(/抓|爪|劈/.test(f.skill)){for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(-18+i*9,-22);ctx.lineTo(10+i*9,17);ctx.stroke();}}
 else if(/咬|牙/.test(f.skill)){const gap=Math.max(0,1-(f.age-f.travel)/.3)*14;for(const sign of [-1,1])for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(i*12-6,sign*(17+gap));ctx.lineTo(i*12,sign*(4+gap));ctx.lineTo(i*12+6,sign*(17+gap));ctx.closePath();ctx.fill();}}
 else{for(let i=0;i<8;i++){const a=i*Math.PI/4,r=10+(f.age-f.travel)*55;ctx.beginPath();ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);ctx.lineTo(Math.cos(a)*(r+9),Math.sin(a)*(r+9));ctx.stroke();}}ctx.restore();
}
function stepCapture(m,dt){
 if(!throwing)return;const f=throwing;f.age+=dt;const t=f.age;
 m.captureScale=1;m.captureOffsetY=0;
 if(t<.5)f.stage='flight';
 else if(t<.95){f.stage='absorb';const p=(t-.5)/.45;m.captureScale=1-p;m.captureOffsetY=(f.aimY-m.y)*p;}
 else if(t<1.25){f.stage='drop';m.captureScale=0;}
 else if(t<2.9){f.stage='shake';m.captureScale=0;}
 else{
  f.stage=f.caught?'caught':'escape';
  if(!f.resolved){f.resolved=true;burst(f.x,f.y-12,f.caught?['#ffe786','#bce686','#fff']:['#fff','#a4d8ff'],f.caught?20:28);sound(f.caught?'capture':'ball');}
  if(f.caught)m.captureScale=0;
  else{const p=Math.min(1,(t-2.9)/.55);m.captureScale=p;m.captureOffsetY=-Math.sin(p*Math.PI)*55;}
 }
 if(t>4.1&&!f.caught){m.captureScale=1;m.captureOffsetY=0;throwing=null;}
}
function captureBall(){
 const f=throwing;if(!f)return;const img=image(f.ball);if(!img.complete||!img.naturalWidth)return;
 let x=f.x,y=f.y-12,rotation=0;const t=f.age;
 if(t<.5){const p=t/.5;x=320+(f.aimX-320)*p;y=610+(f.aimY-610)*p-Math.sin(p*Math.PI)*120;rotation=p*Math.PI*3;}
 else if(t<.95){x=f.aimX;y=f.aimY;}
 else if(t<1.25){const p=(t-.95)/.3;x=f.aimX+(f.x-f.aimX)*p;y=f.aimY+(f.y-12-f.aimY)*p;}
 else if(t<2.9){const cycle=(t-1.25)/.55,p=cycle%1;rotation=p<.65?Math.sin(p/.65*Math.PI*2)*.3:0;x+=Math.sin(rotation)*6;}
 else if(!f.caught){
  const p=Math.min(1,(t-2.9)/.25);if(p<1){ctx.save();ctx.translate(x,y);ctx.globalAlpha=1-p;const w=img.naturalWidth,h=img.naturalHeight;
   ctx.drawImage(img,0,0,w,h/2,-17-p*6,-17-p*16,34,17);ctx.drawImage(img,0,h/2,w,h/2,-17+p*6,p*10,34,17);ctx.restore();}return;
 }
 ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.imageSmoothingEnabled=false;ctx.drawImage(img,-17,-17,34,34);
 if(t>=2.9&&f.caught){ctx.globalAlpha=Math.max(0,1-(t-2.9)/1.2);ctx.fillStyle='#fff4';ctx.beginPath();ctx.arc(0,0,21,0,Math.PI*2);ctx.fill();}
 ctx.restore();
}
function tick(now){const dt=Math.min(.04,(now-last)/1000);last=now;clock+=dt;terrain();let visible=[];
 if(phase==='finish')visible=teams.flat().filter(m=>m.hp>0);else if(phase==='idle'||phase==='capture')visible=teams[0].slice(0,1);else visible=[active(0),active(1)].filter(Boolean);
 if(phase==='capture'&&throwing&&active(0))stepCapture(active(0),dt);
 for(const m of visible){m.jump=Math.max(0,m.jump-dt);m.flash=Math.max(0,m.flash-dt);m.glow=Math.max(0,m.glow-dt);
  if(!throwing)stepFlight(m,dt);
  const side=teams[1].includes(m)?1:0,dodging=stepDodge(m,dt,side),dashing=!dodging&&stepDash(m,dt,side);
  if(!throwing&&!dodging&&!dashing&&(phase==='battle'||phase==='capture'||phase==='idle')){
   const swimmingPatrol=phase==='battle'&&!waterOnly(m)&&!flying(m)&&(data.types[roster(m.index)[0]]??[]).includes('水');
   const patrolInterval=swimmingPatrol?8:1/.7;
   if(Math.hypot(m.tx-m.x,m.ty-m.y)<20||Math.floor((clock-dt)/patrolInterval)!==Math.floor(clock/patrolInterval)||swimmingPatrol&&m.patrolStarted!==true){
    const a=clock*(swimmingPatrol?.13:.7)+m.seed*2;
    const radius=waterOnly(m)?275:swimmingPatrol&&Math.floor((clock+m.seed*2)/16)%2===0?275:phase==='battle'?145:55;
    const destination={...m,x:320+Math.cos(a)*radius,y:320+Math.sin(a)*radius};legal(destination);m.tx=destination.x;m.ty=destination.y;
    if(swimmingPatrol)m.patrolStarted=true;
   }
   const dx=m.tx-m.x,dy=m.ty-m.y,d=Math.hypot(dx,dy)||1,speed=phase==='battle'?55:22;m.x+=dx/d*Math.min(d,speed*dt);m.y+=dy/d*Math.min(d,speed*dt);legal(m);
  }
 }
 if(visible.length===2&&(phase==='battle'||phase==='bout'))separate(visible[0],visible[1]);
 trails=trails.filter(t=>{t.age+=dt;return t.age<.24;}).slice(-32);for(const t of trails)sprite(t.mon,t.side,.3*(1-t.age/.24));
 for(const m of visible)if(flying(m))m.altitude=Math.min(flightHeight(m),Math.max(0,m.y-size(m)-20));
 visible.sort((a,b)=>a.y-b.y).forEach(m=>sprite(m,teams[1].includes(m)?1:0));fx=fx.filter(f=>f.age<(f.clash?1.15:f.melee?f.travel+.65:.85));for(const f of fx){f.age+=dt;effect(f);}
 particles=particles.filter(p=>{p.life-=dt;if(p.life<=0)return false;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=90*dt;ctx.save();ctx.globalAlpha=Math.min(1,p.life*3);ctx.fillStyle=p.color;ctx.fillRect(Math.round(p.x),Math.round(p.y),p.size,p.size);ctx.restore();return true;});
 captureBall();
 requestAnimationFrame(tick);
}
window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==parent)return;if(e.data?.type==='poke-ping'&&data)parent.postMessage({type:'poke-ready'},location.origin);if(e.data?.type==='poke-view'){if(data)event(e.data.event);else queue.push(e.data.event);}});
fetch('data.json').then(r=>{if(!r.ok)throw Error('宠物素材加载失败');return r.json();}).then(config=>{data=config;queue.splice(0).forEach(event);requestAnimationFrame(tick);parent.postMessage({type:'poke-ready'},location.origin);}).catch(()=>{ctx.fillStyle='#fff';ctx.font='18px sans-serif';ctx.fillText('素材加载失败，请重新加载画面',150,320);});
