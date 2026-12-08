window.loadKof97BossRush=async function(){
 const response=await fetch('./assets/classic-scene-seed.bin.gz?v=classic1');if(!response.ok)throw Error('开场资源读取失败');
 let seed=new Uint8Array(await response.arrayBuffer());if(seed[0]===31&&seed[1]===139){const stream=new Blob([seed]).stream().pipeThrough(new DecompressionStream('gzip'));seed=new Uint8Array(await new Response(stream).arrayBuffer());}
 const digest=await crypto.subtle.digest('SHA-256',seed),hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 if(seed.length!==KOF97_CLASSIC_SEED.bytes||hash!==KOF97_CLASSIC_SEED.sha256)throw Error('开场资源校验失败');
 const cache=new Map();
 function opening(core,key,fighter,enemy,scene){
  if(!cache.has(key)){cache.set(key,Kof97ClassicScenes.build(core,seed,fighter,enemy,scene));if(cache.size>12)cache.delete(cache.keys().next().value);}
  return cache.get(key);
 }
 return {
  get(fighter,stage,scene,core){
   const player=KOF97_DATA.fighters.find(item=>item.id===fighter),enemy=KOF97_RUSH.bosses[stage];
   if(!KOF97_RUSH.states[fighter]||!player||!enemy)throw Error('人物或对手开局不存在');
   if(scene===undefined)scene=stage===5?7:stage===3||stage===4?6:4;
   return opening(core,fighter+':'+stage+':'+scene,player,enemy,scene);
  },
  getOrochi(opponent,scene,core){const enemy=KOF97_DATA.fighters.find(item=>item.id===opponent);if(!enemy)throw Error('大蛇模式对手无效');return opening(core,'orochi:'+opponent+':'+scene,{nativeId:30,alternate:0},{nativeId:enemy.nativeId,alt:enemy.alternate},scene);}
 };
};
