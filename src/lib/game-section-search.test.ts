import { expect, test } from 'vitest'
import { searchGameSections, miniLibraryGames } from './game-section-search'
import { arcadeLibrary } from './arcade-library'
import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games'

test('section names find every listed game', () => {
  for (const [q, count] of [['赚币游戏',COIN_ENTERTAINMENT_GAMES.length],['陪玩游戏',arcadeLibrary.length],['小红书游戏',miniLibraryGames.length]] as const)
    expect(searchGameSections(q,'zh-CN')).toHaveLength(count)
})
test('game names resolve to the correct version and entry', () => {
  expect(searchGameSections('拳皇97','zh-CN').map(g=>g.href)).toEqual(expect.arrayContaining(['/kof97-boss/index.html','/zh-CN/multiplayer?companion=1&game=kof97ts']))
  expect(searchGameSections('陪玩 雷电','zh-CN')[0].href).toBe('/zh-CN/multiplayer?companion=1&game=raiden')
  expect(searchGameSections('小紅書 漆黑','zh-TW')[0].href).toContain('/gba?cartridge=')
  expect(searchGameSections('光之继承者','zh-CN')[0].href).toContain('/md-web-player/')
})

test('coin game type keywords work in simplified and traditional Chinese', () => {
  expect(searchGameSections('经典麻将馆','zh-CN').map(g=>g.id).sort()).toEqual(['coin-lthyp','coin-mgdh','coin-mjelctrb','coin-ougonhai','coin-sdmg2p','coin-tenkaibb','coin-wlcc'])
  for (const keyword of ['麻将','麻將']) {
    expect(searchGameSections('赚币 '+keyword,'zh-CN').map(g=>g.id).sort()).toEqual(
      ['coin-tenkaibb','coin-mjelctrb','coin-lthyp','coin-mgdh','coin-mahjongways','coin-mahjongways2','coin-sdmg2p','coin-wlcc','coin-ougonhai'].sort())
  }
})

test('fruit arcade and individual fruit machines resolve to their game entries', () => {
  expect(searchGameSections('娱乐电玩城','zh-CN').map(g=>g.id).sort()).toEqual(['coin-baowang','coin-fruit','coin-meirenxj','coin-qiandd'])
  for (const keyword of ['水果机','水果機'])
    expect(searchGameSections(keyword,'zh-CN').filter(g=>g.section==='coin').map(g=>g.title).sort()).toEqual(['金猪赐福','金钱豹','豹王','美人心计','钱多多'].sort())
})

test.each(['GTA6', 'gta6', 'GTA 6', 'GTA VI', '侠盗猎车手6', 'Grand Theft Auto VI'])('PC game alias %s opens the detail page', query => {
  expect(searchGameSections(query, 'zh-CN').map(game => game.href)).toContain('/zh-CN/platform/pc/grand-theft-auto-vi')
})

test('MU searches lead to the existing online game launcher', () => {
  for (const q of ['奇迹', 'MU', '奇迹MU', '奇迹 mu', 'MU Online', '奇蹟MU'])
    expect(searchGameSections(q,'zh-CN')[0]?.href).toBe('/zh-CN/online-games#mu-classic')
})
