import fs from 'node:fs/promises'
const terms=['pokemon','pokémon','口袋妖怪','宝可梦','寶可夢','神奇宝贝','神奇寶貝','宠物小精灵','寵物小精靈','pikachu','皮卡丘','pocket monsters','ポケットモンスター','ポケモン']
const matches=game=>/(?:pok[eé]mon|pok-mon|pocket[\s-]*monsters?|宝可梦|寶可夢|口袋妖怪|神奇宝贝|神奇寶貝|宠物小精灵|寵物小精靈|pikachu|皮卡丘|ポケットモンスター|ポケモン)/iu.test(game.name||'') || /(?:pokemon|pok-mon|pikachu|pocket-monsters?)/i.test(game.url_slug||'')
const found=new Map(),report=[]
async function search(term,page){
 const query=new URLSearchParams({query:term,page:String(page),limit:'100',is_gcoin_game:'0'})
 const response=await fetch('https://ggemu.com/api/games/search?'+query,{signal:AbortSignal.timeout(25000)})
 if(!response.ok)throw Error(`${term}: HTTP ${response.status}`)
 const data=await response.json()
 if(!Array.isArray(data.data)||!data.pagination)throw Error('Invalid search response')
 for(const game of data.data){if(matches(game)&&game.url_slug)found.set(game.url_slug,Object.fromEntries(['_id','url_slug','name','released_year','platform','game_cover','play_online','downloadable'].filter(key=>game[key]!==undefined).map(key=>[key,game[key]])))}
 return data.pagination
}
for(let index=0;index<terms.length;index+=3){await Promise.all(terms.slice(index,index+3).map(async term=>{
 const pagination=await search(term,1);if(pagination.pages>100)throw Error('Unexpected page count')
 for(let page=2;page<=pagination.pages;page++)await search(term,page)
 report.push({term,total:pagination.total,pages:pagination.pages})
}))}
const games=[...found.values()].sort((a,b)=>(a.name||'').localeCompare(b.name||'','zh-CN'))
if(!games.length)throw Error('No Pokemon games found; retaining existing catalog')
await fs.writeFile('src/lib/pokemon-topic-games.json',JSON.stringify(games,null,2)+'\n')
await fs.writeFile('tmp/pokemon-topic-import.json',JSON.stringify({updatedAt:new Date().toISOString(),count:games.length,queries:report},null,2))
console.log(JSON.stringify({count:games.length,platforms:[...new Set(games.map(g=>g.platform))],queries:report}))
