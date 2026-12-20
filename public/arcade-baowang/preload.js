async function loadMsaicheRom(){
 const readError=async(response,fallback)=>{const data=await response.json().catch(()=>null);return Error(typeof data?.error==='string'?data.error:fallback+'（'+response.status+'）');};
 for(let attempt=0;attempt<2;attempt++){
  const ticketResponse=await fetch('/api/arcade-rom?game=baowang',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'X-ROM-Game':'baowang'}});
  if(!ticketResponse.ok)throw await readError(ticketResponse,'游戏资源授权失败');
  const ticket=await ticketResponse.json().catch(()=>null);
  if(typeof ticket?.url!=='string')throw Error('游戏资源凭证响应无效，请重试');
  let url;try{url=new URL(ticket.url,location.href);}catch{throw Error('游戏资源凭证响应无效，请重试');}
  if(url.origin!==location.origin||url.pathname!=='/api/arcade-rom'||url.searchParams.get('game')!=='baowang')throw Error('游戏资源凭证来源无效，请重试');
  const response=await fetch(url.pathname+url.search,{credentials:'same-origin',cache:'no-store'});
  // A suspended tab can outlive the short ticket. Renew it once, never bypass it.
  if(response.status===403&&attempt===0)continue;
  if(!response.ok)throw await readError(response,'游戏资源加载失败');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length<4||bytes[0]!==80||bytes[1]!==75)throw Error('游戏资源响应无效，请重试');
  return bytes;
 }
}

window.baowangAssets = {
 core: ArcadeCoreCache.compile('./core.bin','0d033e97f3e41e385882d9b55b06c9e0482922ee82b113c061f9f0abe7954c51',{cacheBytes:true}),
 rom: loadMsaicheRom()
}
for(const asset of Object.values(window.baowangAssets))asset.catch(()=>{})
