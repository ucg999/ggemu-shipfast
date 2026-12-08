import remoteGames from './pokemon-topic-games.json'
import chineseTitles from './pokemon-topic-titles.zh.json'
import gbaCatalog from '../../public/gba-web-player/catalog.json'
import type { Locale } from './ggemu'

export type PokemonTopicGame = { id:string; title:string; platform:string; source:'library'|'minitool'|'cartridge'; cover:string; href:string; year?:string }
const pokemonName = /(?:pok[eé]mon|pocket[\s-]*monsters?|宝可梦|寶可夢|口袋妖怪|神奇宝贝|神奇寶貝|宠物小精灵|寵物小精靈|pikachu|皮卡丘)/iu
export function getPokemonTopicGames(locale:Locale):PokemonTopicGame[] {
 const games:PokemonTopicGame[]=remoteGames.map(game=>({id:game.url_slug,title:(chineseTitles as Record<string,string>)[game.url_slug] ?? game.name,platform:game.platform,source:'library',cover:game.game_cover,href:`/${locale}/games/${game.url_slug}`,year:game.released_year}))
 for(const game of gbaCatalog){if(pokemonName.test(game.title+' '+game.id))games.push({id:'minitool:'+game.id,title:game.title,platform:'Game Boy Advance',source:'minitool',cover:'/gba-web-player/cartridges/'+game.cover,href:'/gba?cartridge='+encodeURIComponent(game.id)})}
 for(const [id,title,year] of [['pokemon-gold','宝可梦 金','1999'],['pokemon-silver','宝可梦 银','1999'],['pokemon-crystal','宝可梦 水晶','2000']])games.push({id:'cartridge:'+id,title,year,platform:'Game Boy Color',source:'cartridge',cover:'/gb-player/assets/cartridges/'+id+'.webp',href:'/gb?cartridge='+id})

 return games
}
