'use strict';
// 素材路径与图片缓存
// 素材按文件名前缀分目录存放，代码里仍只用素材名引用。
const imageFolders=[
  ['Ha_','symbols/'],
  ['boss-','dealers/'],['left_','dealers/'],['right_','dealers/'],
  ['longGuo','longguo/'],
  ['bet-','bets/']
];
// 押注选项对应的素材名
const sideKey={小:'small',和:'tie',大:'big'};
function file(name){
  const folder=imageFolders.find(([prefix])=>name.startsWith(prefix))?.[1]||'ui/';
  return 'assets/images/'+folder+encodeURIComponent(name)+'.webp';
}
const audioFile=name=>'assets/audio/'+encodeURIComponent(name)+'.m4a';
function image(name){
  if(!cache.has(name)){
    const img=new Image();
    img.onerror=()=>console.error('缺少资源 '+name);
    img.src=file(name);cache.set(name,img);
  }
  return cache.get(name);
}
