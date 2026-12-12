export const arcadeLibrary = [
  { id: 'dino-shooting', title: '恐龙快打：射击版', english: 'Cadillacs and Dinosaurs: Shooting Edition', genre: 'action', href: '/arcade-online/dino-shooting/index.html', cover: '/arcade-online/dino-shooting/cover.webp', platform: 'arcade', modified: true, aiCompanion: true },
  { id: 'kof97ts', title: '拳皇97：屠蛇版-终极决战', english: 'The King of Fighters 97: Battle with Orochi', genre: 'fighting', href: '/arcade-online/kof97ts/index.html', cover: '/arcade-online/kof97ts/cover-orochi-final-20261208.webp', platform: 'arcade', modified: true, aiCompanion: false },
  { id: 'raiden', title: '雷电', english: 'Raiden', genre: 'shooter', href: '/raiden-online/index.html', cover: '/raiden-online/cover.webp', platform: 'arcade', aiCompanion: true },
  { id: 'sf2cemtbd', title: '街头霸王MIX波动版', english: 'Street Fighter II Champion Edition Modified', genre: 'fighting', href: '/arcade-online/sf2cemtbd/index.html', cover: '/arcade-online/sf2cemtbd/cover.webp', platform: 'arcade', modified: true, aiCompanion: false },
  ...[
    { id: 'fireshrk', title: '鲛鲛鲛：烈焰空袭', english: 'Fire Shark', genre: 'shooter' },
    { id: 'karatblz', title: '斗神光辉', english: 'Karate Blazers', genre: 'action' },
    { id: 'dino', title: '恐龙快打', english: 'Cadillacs and Dinosaurs', genre: 'action' },
    { id: 'dinodw', title: '恐龙快打无双版', english: 'Cadillacs and Dinosaurs: Dynasty Warriors', genre: 'action', modified: true },
    { id: 'ffight', title: '快打旋风', english: 'Final Fight', genre: 'action' },
    { id: 'captcomm', title: '名将', english: 'Captain Commando', genre: 'action' },
    { id: 'wof', title: '三国志Ⅱ', english: 'Warriors of Fate', genre: 'action' },
    { id: 'knights', title: '圆桌骑士', english: 'Knights of the Round', genre: 'action' },
  ].map(game => ({ ...game, href: `/arcade-online/${game.id}/index.html`, cover: `/arcade-online/${game.id}/cover.webp`, platform: 'arcade', aiCompanion: true })),
]
