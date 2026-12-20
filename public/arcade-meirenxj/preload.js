async function loadMsaicheRom(){
 const readError=async(response,fallback)=>{const data=await response.json().catch(()=>null);return Error(typeof data?.error==='string'?data.error:fallback+'（'+response.status+'）');};
 for(let attempt=0;attempt<2;attempt++){
  const ticketResponse=await fetch('/api/arcade-rom?game=meirenxj',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'X-ROM-Game':'meirenxj'}});
  if(!ticketResponse.ok)throw await readError(ticketResponse,'游戏资源授权失败');
  const ticket=await ticketResponse.json().catch(()=>null);
  if(typeof ticket?.url!=='string')throw Error('游戏资源凭证响应无效，请重试');
  let url;try{url=new URL(ticket.url,location.href);}catch{throw Error('游戏资源凭证响应无效，请重试');}
  if(url.origin!==location.origin||url.pathname!=='/api/arcade-rom'||url.searchParams.get('game')!=='meirenxj')throw Error('游戏资源凭证来源无效，请重试');
  const response=await fetch(url.pathname+url.search,{credentials:'same-origin',cache:'no-store'});
  // A suspended tab can outlive the short ticket. Renew it once, never bypass it.
  if(response.status===403&&attempt===0)continue;
  if(!response.ok)throw await readError(response,'游戏资源加载失败');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length<4||bytes[0]!==80||bytes[1]!==75)throw Error('游戏资源响应无效，请重试');
  return bytes;
 }
}

window.meirenxjAssets = {
 core: ArcadeCoreCache.compile('./core.bin','42fbe01528a125b3346391bfee7ce9534beedd61176b0f6c53bc90e5e2a3bf86',{cacheBytes:true}),
 rom: loadMsaicheRom()
}
for(const asset of Object.values(window.meirenxjAssets))asset.catch(()=>{})
