(function(){
 'use strict';
 var ownName='游客',profiles={},used=Object.create(null),rankNames=[];
 var words=['像素','星火','追风','蓝湾','夜航','橘子','银翼','晴空'];
 var names=['旅人','伙伴','勇士','队长','街机迷','闯关者','游侠','小将'];

 function assign(player){
  var fixed=window.UcgCompanionGate?.nameFor(player);if(fixed)return fixed;
  var available=rankNames.filter(function(name){return !used[name]&&name!==ownName;});
  if(!available.length)words.forEach(function(prefix){names.forEach(function(suffix){
   var name=prefix+suffix;
   if(!used[name]&&name!==ownName)available.push(name);
  });});
  if(!available.length)return '队友 '+player;
  var name=available[Math.floor(Math.random()*available.length)];
  used[name]=true;
  return name;
 }

 function setOwnName(name){
  ownName=Array.from(String(name||'').replace(/[\x00-\x1f\x7f]/g,'').trim()).slice(0,20).join('');
  if(window.paintWholeConsole)window.paintWholeConsole(true);
 }
 window.karatblzPlayerIdentity={
  players:function(game){
   if(!game||!game.loaded)return [];
   var ram=game.rankRam();
   if(!game.isLiveMatch(ram))return [];
   var players=[];
   if(game.isPlayerActive(1,ram))players.push({player:1,name:ownName});
   for(var player=2;player<=4;player++){
    var status=game.playerStatus(player,ram);
    if(status===0x10)delete profiles[player];
    if(status!==0x20)continue;
    if(!profiles[player])profiles[player]=assign(player);
    players.push({player:player,name:profiles[player]});
   }
   return players;
  },
  reset:function(){profiles={};}
 };
 if(window.arcadeNationalRanks){
  var ranks=window.arcadeNationalRanks;
  ranks.namesForCompanion().then(function(list){
   rankNames=list;
  }).catch(function(){});
 }
 window.UcgArcadePlayerIdentity?.subscribe(setOwnName);
})();




