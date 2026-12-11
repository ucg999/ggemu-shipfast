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
    id: 'dynasty-warriors-3-remastered', title: {"zh-CN":"真三国无双2 猛将传 复刻版","zh-TW":"真三國無雙2 猛將傳 復刻版","en":"DYNASTY WARRIORS 3: Complete Edition Remastered","ja":"真・三國無双２ with 猛将伝 Remastered"}[lang],
    foreignTitle: 'DYNASTY WARRIORS 3: Complete Edition Remastered', aliases: ["真三国无双2","三国无双2猛将传","DW3","Dynasty Warriors 3"],
    cover: '/pc-library/dynasty-warriors-3-remastered/0.jpg', genre: { 'zh-CN': '动作', 'zh-TW': '動作', en: 'Action', ja: 'アクション' }[lang],
    publisher: 'KOEI TECMO GAMES', requiredSystem: 'Windows 11', language: '中文', releaseDate: '2026-09-30', updatedAt: '2026-12-11',
    description: {"zh-CN":"复刻版收录《真三国无双2》和《猛将传》。玩家可从四十多位武将中选择一人，在三国战场上突破敌阵，也可以与伙伴同屏作战。\n\n《猛将传》补充了吕布、孟获、袁绍等七位武将的故事。除了剧情战场，还可以编辑护卫兵、收集新武器，或尝试四种挑战模式。","zh-TW":"復刻版收錄本傳與《猛將傳》，可選擇四十多位武將在三國戰場上突破敵陣。","en":"Lead one of over forty officers across the battlefields of the Three Kingdoms. The remaster includes the original game and Xtreme Legends.","ja":"本編と猛将伝を収録。40人以上の武将から一人を選び、三国志の戦場を駆け抜ける。"}[lang],
    shareVersion: '豪华中文｜Build.26371984｜预购特典＋全 DLC',
    downloadQrImage: '/pc-library/dynasty-warriors-3-remastered/download.png', extractionCode: 'vk5y',
    screenshots: Array.from({ length: 6 }, (_, i) => '/pc-library/dynasty-warriors-3-remastered/' + (i + 1) + '.jpg'),
  }, {
    id: 'hinokami-chronicles-2', title: {"zh-CN":"鬼灭之刃 火之神血风谭2","zh-TW":"鬼滅之刃 火之神血風譚2","en":"Demon Slayer -Kimetsu no Yaiba- The Hinokami Chronicles 2","ja":"鬼滅の刃 ヒノカミ血風譚2"}[lang],
    foreignTitle: 'Demon Slayer -Kimetsu no Yaiba- The Hinokami Chronicles 2', aliases: ["鬼灭之刃","火之神血风谭2","Demon Slayer 2","Hinokami Chronicles 2"],
    cover: '/pc-library/hinokami-chronicles-2/0.jpg', genre: { 'zh-CN': '动作', 'zh-TW': '動作', en: 'Action', ja: 'アクション' }[lang],
    publisher: 'SEGA', requiredSystem: 'Windows', language: '中文', releaseDate: '', updatedAt: '2026-12-11',
    description: {"zh-CN":"以「羁绊」为刃，斩断黑暗！在这款由动画《鬼灭之刃》改编的动作游戏中，跟随灶门炭治郎再次踏上征途。\n\n## 单人游玩模式 · 火之神血风谭\n\n游郭篇：潜入灯火通明的花街，追查潜藏其中的恶鬼，与堕姬和妓夫太郎交锋。\n\n刀匠村篇：炭治郎为修复日轮刀来到刀匠村，却遇上上弦之肆与上弦之伍来袭。\n\n柱训练篇：在最终决战前接受柱们的严苛训练，突破自己的极限。\n\n## 与伙伴并肩作战\n\n炭治郎与善逸、伊之助、祢豆子之间的羁绊贯穿旅程。玩家将在并肩迎敌时，重温他们彼此支持的故事。\n\n## 画面与配音\n\n游戏以高清画面重现动画场景，由原班声优演绎剧情。高速斩击、连招和必杀技都有各自的战斗演出。","zh-TW":"與炭治郎一同經歷遊郭篇、刀匠村篇與柱訓練篇，和夥伴並肩迎敵。","en":"Follow Tanjiro through the Entertainment District, Swordsmith Village and Hashira Training arcs in this anime action game.","ja":"炭治郎とともに遊郭編、刀鍛冶の里編、柱稽古編をたどるアクションゲーム。"}[lang],
    shareVersion: '豪华中文｜Build.24561262｜预购特典＋全 DLC｜非虚拟机版',
    downloadQrImage: '/pc-library/hinokami-chronicles-2/download.png', extractionCode: 'ipcp',
    screenshots: Array.from({ length: 5 }, (_, i) => '/pc-library/hinokami-chronicles-2/' + (i + 1) + '.jpg'),
  }, {
    id: 'modern-warfare-4',
    title: { 'zh-CN': '使命召唤：现代战争4', 'zh-TW': '決勝時刻：現代戰爭4', en: 'Call of Duty: Modern Warfare 4', ja: 'コール オブ デューティ モダン・ウォーフェア 4' }[lang],
    foreignTitle: 'Call of Duty: Modern Warfare 4',
    aliases: ['使命召唤23', '使命召喚23', 'COD23', 'COD 23', 'MW4', '现代战争4', 'Modern Warfare 4'],
    cover: '/pc-library/modern-warfare-4/0.jpg',
    genre: { 'zh-CN': '第一人称射击', 'zh-TW': '第一人稱射擊', en: 'First-person shooter', ja: 'FPS' }[lang],
    publisher: 'Activision', releaseDate: '', requiredSystem: 'Windows 10 / 11', language: { 'zh-CN': '中文', 'zh-TW': '中文', en: 'Chinese', ja: '中国語' }[lang],
    updatedAt: '2026-12-11',
    description: {
      'zh-CN': '《现代战争4》的故事从朝鲜半岛爆发的一场战争开始。随着冲突升级，危机也逐渐超出半岛的范围。玩家将从第一人称视角进入这场虚构的现代战争。',
      'zh-TW': '朝鮮半島爆發戰爭，危機逐漸向外蔓延。玩家將以第一人稱視角進入這場虛構的現代戰爭。',
      en: 'A fictional war breaks out on the Korean Peninsula and threatens to spread beyond its borders in this first-person shooter.',
      ja: '朝鮮半島で始まった戦争が世界を脅かす。架空の現代戦を一人称視点で描くシューティングゲーム。',
    }[lang],
    shareVersion: '豪华中文｜Build.25909941_V2｜预购特典＋全 DLC',
    downloadQrImage: '/pc-library/modern-warfare-4/download.png', extractionCode: 'p2fr',
    screenshots: Array.from({ length: 5 }, (_, i) => '/pc-library/modern-warfare-4/' + (i + 1) + '.jpg'),
  }, {
    id: 'borderlands-4',
    title: { 'zh-CN': '无主之地4', 'zh-TW': '邊緣禁地4', en: 'Borderlands 4', ja: 'ボーダーランズ4' }[lang],
    foreignTitle: 'Borderlands 4', aliases: ['无主之地4', '无主之地 4', '無主之地4', '邊緣禁地4', 'Borderlands 4', 'Borderlands4', 'BL4'],
    cover: '/pc-library/borderlands-4/0.jpg',
    genre: { 'zh-CN': '夺宝射击', 'zh-TW': '奪寶射擊', en: 'Looter shooter', ja: 'ルートシューター' }[lang],
    publisher: '2K', releaseDate: '', requiredSystem: 'Windows 10 / 11', language: { 'zh-CN': '中文', 'zh-TW': '中文', en: 'Chinese', ja: '中国語' }[lang],
    updatedAt: '2026-12-11',
    description: {
      'zh-CN': '在凯洛斯星球上，四位秘藏猎人各有自己的拿手本领。选择一名猎人，用技能树搭配一路搜到的枪械，再借助二段跳、滑翔和抓钩，从高处或侧翼切入战斗。可以独自探索，也可以与好友组成最多四人的在线小队，一起挑战强敌、搜寻战利品。',
      'zh-TW': '在凱洛斯選擇一位秘藏獵人，用技能樹搭配搜到的槍械。獨自冒險，或與好友組成最多四人的線上小隊，一同挑戰強敵、尋找戰利品。',
      en: 'Choose one of four Vault Hunters and explore Kairos solo or in online co-op for up to four players. Combine your skills and loot with double jumps, gliding and grappling to find new angles of attack.',
      ja: '4人のヴォルト・ハンターから1人を選び、惑星カイロスで武器を集めよう。ソロでも、最大4人のオンライン協力プレイでも冒険できる。',
    }[lang],
    shareVersion: '豪华中文｜Build.26007962｜预购特典＋全 DLC｜支持手柄｜非虚拟机版',
    downloadQrImage: '/pc-library/borderlands-4/download.png', extractionCode: '8ysu',
    screenshots: Array.from({ length: 6 }, (_, i) => '/pc-library/borderlands-4/' + (i + 1) + '.jpg'),
  }, {
    id: 'onimusha-way-of-the-sword',
    title: { 'zh-CN': '鬼武者 剑之道', 'zh-TW': '鬼武者 劍之道', en: 'Onimusha: Way of the Sword', ja: '鬼武者 Way of the Sword' }[lang],
    foreignTitle: 'Onimusha: Way of the Sword',
    aliases: ['鬼武者', '鬼武者剑之道', '鬼武者劍之道', 'Onimusha', 'Way of the Sword'],
    cover: '/pc-library/onimusha-way-of-the-sword/0.jpg',
    genre: { 'zh-CN': '动作冒险', 'zh-TW': '動作冒險', en: 'Action adventure', ja: 'アクションアドベンチャー' }[lang],
    publisher: 'CAPCOM', releaseDate: '', requiredSystem: 'Windows', language: { 'zh-CN': '中文', 'zh-TW': '中文', en: 'Chinese', ja: '中国語' }[lang],
    updatedAt: '2026-12-11',
    description: {
      'zh-CN': '江户时代初期，瘴气笼罩了京都。原本前来磨炼剑术的宫本武藏，如今要在清水寺一带与来自异界的幻魔交锋。\n\n玩家以刀剑迎敌，还能用鬼之笼手吸收战场上的灵魂。不同的灵魂各有用途，强敌当前，何时出刀、何时收魂，都要抓准时机。',
      'zh-TW': '江戶時代初期，宮本武藏來到瘴氣籠罩的京都。他以刀劍對抗幻魔，並用鬼之籠手吸收戰場上的靈魂。',
      en: 'Travel through the temples of early Edo-period Kyoto as Miyamoto Musashi. Fight Genma with your sword and use the Oni Gauntlet to absorb souls in battle.',
      ja: '江戸時代初期、瘴気に覆われた京都で宮本武蔵が幻魔に挑む。刀を振るい、鬼の篭手で戦場の魂を吸収しよう。',
    }[lang],
    shareVersion: '豪华中文｜Build.24769601｜预购特典＋全 DLC｜支持手柄',
    downloadQrImage: '/pc-library/onimusha-way-of-the-sword/download.png', extractionCode: '7ad4',
    screenshots: Array.from({ length: 6 }, (_, i) => '/pc-library/onimusha-way-of-the-sword/' + (i + 1) + '.jpg'),
  }, {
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

