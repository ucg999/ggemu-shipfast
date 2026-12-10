import type { SwitchLibraryGame } from '#/lib/switch-library'
import type { Locale } from '#/lib/ggemu'

const assets = '/pc-library/grand-theft-auto-vi'

export function getPcGames(lang: Locale): (SwitchLibraryGame & { aliases: string[] })[] {
  const name = lang === 'zh-CN' ? '侠盗猎车手6' : lang === 'zh-TW' ? '俠盜獵車手6' : 'Grand Theft Auto VI'
  const description = {
    'zh-CN': `《侠盗猎车手6》（Grand Theft Auto VI）是由 Rockstar Games 开发的开放世界动作冒险游戏，也是经典《侠盗猎车手》系列的全新正统续作。

游戏背景设定在以美国佛罗里达州为原型的虚构州——莱昂尼达（Leonida），玩家将重返充满霓虹灯光、海滩风情与犯罪活动的罪恶都市（Vice City），探索繁华都市、沿海公路、湿地荒野及周边地区构成的广阔开放世界。

本作围绕杰森（Jason Duval）与露西亚（Lucia Caminos）两位主角展开。一次意外事件让他们卷入横跨莱昂尼达州的犯罪阴谋，两人必须相互依靠，在危险的地下世界中寻找生存机会。

游戏延续系列标志性的自由探索、车辆驾驶、枪战交火和犯罪任务等玩法，并通过更加精细的场景建模、真实的城市生态、丰富的角色互动以及电影化叙事，打造更具沉浸感的开放世界犯罪冒险体验。`,
    'zh-TW': '傑森與露西亞被捲入一場橫跨萊昂尼達州的犯罪陰謀。從罪惡都市的霓虹街頭到沿海公路與濕地，兩人必須彼此信任，才能在這場開放世界冒險中生存下來。',
    en: 'A criminal conspiracy draws Jason and Lucia across Leonida. From the neon streets of Vice City to coastal highways and wetlands, the pair must rely on each other to survive.',
    ja: 'ジェイソンとルシアは、レオナイダ州全域に及ぶ犯罪の陰謀に巻き込まれる。バイスシティのネオン街から海岸沿いの道路や湿地帯まで、二人は互いを頼りに生き抜いていく。',
  }[lang]
  return [{
    id: 'grand-theft-auto-vi', title: name, foreignTitle: 'Grand Theft Auto VI',
    aliases: ['GTA6', 'GTA 6', 'GTA VI', 'Grand Theft Auto 6', '侠盗猎车手6', '俠盜獵車手6'],
    cover: assets + '/0.jpg', genre: { 'zh-CN': '开放世界动作冒险', 'zh-TW': '開放世界動作冒險', en: 'Open-world action adventure', ja: 'オープンワールドアクション' }[lang],
    publisher: 'Rockstar Games', releaseDate: '', requiredSystem: 'Windows', language: '',
    updatedAt: '2026-12-10', description,
    shareVersion: '|豪华中文|V1.0.2.1+全DLC-支持手柄|解压即撸|',
    downloadQrImage: assets + '/download.png', extractionCode: 'kfd5',
    screenshots: Array.from({ length: 6 }, (_, i) => assets + '/' + (i + 1) + '.jpg'),
  }]
}

