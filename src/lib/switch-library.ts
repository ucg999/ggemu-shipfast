import catalogAdditions from './switch-catalog-additions.json' with { type: 'json' }
import switch2Catalog from './switch2-catalog.json' with { type: 'json' }

export type SwitchLibraryGame = {
  id: string
  title: string
  foreignTitle?: string
  sourceUrl?: string
  downloadQrImage?: string
  cover: string
  genre: string
  publisher: string
  releaseDate: string
  requiredSystem: string
  language: string
  cardLanguage?: string
  extractionCode?: string
  shareQr?: string
  quarkQr?: string
  videoUrl?: string
  popularity?: number
  // ISO timestamp of the latest game content update; unknown dates stay unset.
  updatedAt?: string
  downloadStatus?: string
  shareVersion?: string
  description: string
  screenshots: string[]
}

// Add future Switch downloads here to keep every card consistent.
export const SWITCH_LIBRARY_GAMES: SwitchLibraryGame[] = [
  {
    id: 'one-piece-grand-gourmet',
    title: '海贼王 海洋盛宴',
    foreignTitle: 'ONE PIECE: Grand Gourmet',
    cover: '/switch-library/one-piece-grand-gourmet/cover.jpg',
    genre: '模拟经营',
    publisher: 'BANDAI NAMCO Entertainment',
    releaseDate: '2026-10-22',
    requiredSystem: '待确认',
    language: '中文',
    cardLanguage: '中文',
    updatedAt: '2026-10-25T00:00:00+08:00',
    extractionCode: 'hkam',
    shareVersion: 'V1.0.4|官方中文|',
    description: '《ONE PIECE》与开罗游戏联手打造像素风格的经营模拟游戏。化身芭拉蒂2号店的新进员工，与草帽一行人一起经营海上餐厅，为熟悉的角色端上这片大海中的顶级美味。\n\n以角色提供的点子为灵感，挑选食材，与山治一起研发料理，搭配出自己的原创套餐。外出冒险还能发现新食材，制作原作中的料理，以及活用恶魔果实能力的特别菜品。\n\n自由布置200种以上的家具、建筑和装饰，打造独一无二的海上餐厅。总计400人以上的角色将陆续登场，用美味料理与精心装潢招待他们，体验角色之间的交流与专属剧情。',
    screenshots: Array.from({ length: 6 }, (_, index) => `/switch-library/one-piece-grand-gourmet/screenshot-${String(index + 1).padStart(2, '0')}.jpg`),
  },
  {
    id: 'ultra-street-fighter-iv',
    title: '街头霸王4',
    foreignTitle: 'Ultra Street Fighter IV',
    cover: '/switch-library/ultra-street-fighter-iv/cover.jpg',
    genre: '格斗',
    publisher: 'CAPCOM',
    releaseDate: '待确认',
    requiredSystem: '待确认',
    language: '汉化中文',
    cardLanguage: '中文',
    updatedAt: '2026-10-25T00:00:00+08:00',
    extractionCode: 'vh55',
    shareVersion: '汉化中文|移植版',
    description: '经典格斗游戏《街头霸王4》迎来终极进化。本作延续系列的对战魅力，加入五位新角色和六个新关卡，为激烈的格斗带来更多变化。\n\n重新调整的角色平衡与丰富的招式组合，让玩家在熟悉的街头对战中探索新的战术，体验爽快的连招与攻防博弈。本条目为汉化中文移植版。',
    screenshots: Array.from({ length: 6 }, (_, index) => `/switch-library/ultra-street-fighter-iv/screenshot-${String(index + 1).padStart(2, '0')}.jpg`),
  },
  {
    id: 'it-takes-two',
    title: '双人成行',
    foreignTitle: 'It Takes Two',
    cover: '/switch-library/it-takes-two/cover.jpg',
    genre: '合作冒险、平台动作',
    publisher: 'Electronic Arts',
    releaseDate: '2022-11-04',
    requiredSystem: '待确认',
    language: '中文',
    cardLanguage: '中文',
    updatedAt: '2026-10-25T00:00:00+08:00',
    extractionCode: 'tpm5',
    shareVersion: '1.0.5+2DLC|NSP',
    description: '踏上生命中最疯狂的旅程！《双人成行》是一款完全围绕双人合作设计的平台冒险游戏。扮演彼此看不顺眼的科迪和小梅夫妇，两人被魔咒变成玩偶，困在充满意外的奇幻世界里。\n\n在每个新关卡中，掌握彼此独特而相互配合的能力，共同克服障碍与挑战。从对付流氓松鼠、参加热闹的舞会，到乘坐雪橇穿越神奇的雪花玻璃球，每一段旅程都有不同的玩法。\n\n两人必须互相帮助，在搞笑欢乐的冒险中学会合作，同时努力挽救他们破裂的关系。一个真挚而幽默的故事，也在旅途中慢慢展开。',
    screenshots: Array.from({ length: 4 }, (_, index) => `/switch-library/it-takes-two/screenshot-${String(index + 1).padStart(2, '0')}.jpg`),
  },
  {
    id: 'sword-and-fairy-2',
    title: '仙剑奇侠传2',
    foreignTitle: 'Sword and Fairy 2',
    cover: '/switch-library/sword-and-fairy-2/cover.jpg',
    genre: '角色扮演',
    publisher: 'SOFTSTAR ENTERTAINMENT',
    releaseDate: '2021-04-14',
    requiredSystem: '待确认',
    language: '简体中文 / 多国语言',
    cardLanguage: '中文',
    updatedAt: '2026-10-25T00:00:00+08:00',
    extractionCode: 'hy9p',
    shareVersion: '官方中文|移植版',
    description: '《仙剑奇侠传二》的故事发生在一代的八年之后，围绕王小虎、苏媚、沈欺霜与李忆如展开。四人的命运交织成一段错综复杂的故事，一代的主角与全新人物也将登场，串起前后两代的情感与恩怨。\n\n本作加入御灵、虎煞、阵术、养蛊与喂毒等战斗和养成系统，采用45度斜向视角与全动态同步回合制的攻防方式，在熟悉的仙侠世界里继续探索与成长。本条目为官方中文移植版。',
    screenshots: Array.from({ length: 6 }, (_, index) => `/switch-library/sword-and-fairy-2/screenshot-${String(index + 1).padStart(2, '0')}.jpg`),
  },
  {
    id: 'river-city-saga-journey-to-the-west',
    title: '热血西游记 天竺奇谭',
    foreignTitle: 'River City Saga: Journey to the West',
    popularity: 90,
    cover: '/switch-library/river-city-saga-journey-to-the-west/cover.webp',
    genre: '动作、Roguelite',
    publisher: 'ARC SYSTEM WORKS',
    releaseDate: '2026-06-04',
    requiredSystem: '待确认',
    language: '中、日、英、韩',
    cardLanguage: '中文',
    updatedAt: '2026-10-19T13:00:00+08:00',
    extractionCode: 'rnj5',
    shareVersion: '本体+1.0.3升补|NSP|',
    description: '孙悟空、猪八戒、沙悟净和唐三藏居然全都是国夫！众人齐聚前往天竺，一场热闹畅快的喜剧动作冒险就此展开。\n\n游戏采用 Roguelite 推进方式，可从多达 80 种“妙法”中强化技能与能力，并在速度型孙悟空、力量型猪八戒和远程型沙悟净三种战斗风格之间自由切换。熟悉的热血系列角色也会化身西游人物登场。',
    screenshots: Array.from({ length: 4 }, (_, index) => `/switch-library/river-city-saga-journey-to-the-west/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
  },
  {
    id: 'dragon-quest-vii-reimagined',
    title: '勇者斗恶龙VII 伊甸的战士们',
    foreignTitle: 'DRAGON QUEST VII Reimagined',
    popularity: 96,
    cover: '/switch-library/dragon-quest-vii-reimagined/cover.webp',
    genre: '角色扮演',
    publisher: 'SQUARE ENIX',
    releaseDate: '2026-02-05',
    requiredSystem: '20.5.0',
    language: '中文',
    cardLanguage: '中文',
    updatedAt: '2026-10-19T13:00:00+08:00',
    extractionCode: 'ggeb',
    shareVersion: '本体+1.2.0升补+6DLC|NSZ|',
    description: '故事从住在孤岛上的少年少女怀抱一缕好奇心开始。一场横越大海、跨越时空的壮阔冒险，就此揭开帷幕。\n\n本作在保留原作魅力的同时重新构筑系统与剧情，以温暖的人偶风 3DCG 呈现角色、原野和迷宫。玩家需要搜集散落各地的石板碎片开拓世界，并利用可兼任两种职业的全新职业系统组建队伍。自动战斗、快捷指令和原野攻击等功能让探索节奏更加流畅。',
    screenshots: Array.from({ length: 4 }, (_, index) => `/switch-library/dragon-quest-vii-reimagined/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
  },
  {
    id: 'tales-of-eternia-remastered',
    title: '永恒传说 高清重制',
    foreignTitle: 'Tales of Eternia Remastered',
    cover: '/switch-library/tales-of-eternia-remastered/cover.webp',
    genre: '角色扮演、动作',
    publisher: 'BANDAI NAMCO Entertainment',
    releaseDate: '2026-10-16',
    requiredSystem: '待确认',
    language: '中文',
    updatedAt: "2026-11-15T06:02:17+08:00",
    shareVersion: "本体+v2.1.0升补｜NSP",
    description: `永远与羁绊的 RPG，《永恒传说》以 Remastered 之姿回归！

伊菲利亚与塞雷斯迪亚是隔着天空对望的两个世界。主角里德和青梅竹马法拉在边境村落拉修安遇见了来自另一个世界的少女梅露蒂，并得知两个世界即将相撞的“大崩落”近在眼前。众人为借助大晶灵的力量阻止危机，展开横跨两个世界的壮阔旅程。

游戏采用“主动型线性动作战斗系统（A-LMBS）”，可发动多种法术与招式连击，享受高速、爽快的 2D 战斗。Remastered 版本还加入目的地图标、关闭遇敌、自动战斗高速模式等便利功能，同时可切换画面和特效模式，重温原作氛围。

## 两个世界的旅程

冒险在两个彼此关联的世界展开。沿途会遇到各地角色和精灵，逐步理解两边的联系。

## 队伍搭配与即时战斗

战斗中可以通过站位和招式搭配让队员互相支援。遇到强敌时，留意敌人的距离和行动，再决定是抢攻还是回复。`,
    screenshots: Array.from({ length: 4 }, (_, index) => `/switch-library/tales-of-eternia-remastered/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
    shareQr: "https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=https%3A%2F%2Fpan.baidu.com%2Fs%2F1kWdG04hSEDP5fmH7uq8WMw%3Fpwd%3Dxw4q",
    extractionCode: "xw4q",
    quarkQr: "https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=https%3A%2F%2Fpan.quark.cn%2Fs%2Fd9c74c287ed0",
  },
  {
    id: 'warriors-abyss',
    title: '无双深渊',
    popularity: 96,
    cover: '/switch-library/musou-abyss/Abyss01.webp',
    genre: '动作、角色扮演',
    publisher: 'KOEI TECMO GAMES',
    description: `号令名垂青史的各路一骑当千之英豪，挑战蜂拥而至的敌人。积累胜与败的经验，突破地狱的难关吧。
■超过百名英豪搭档参战的全新战斗
可成为同伴的英豪数量超越100名！
通过搭配个性十足的英豪，组成属于自己的最强队伍，战胜地狱的亡者吧！
■运用“召唤英豪”歼灭大量敌军的全新无双体验
通过“召唤英豪”击溃从四面八方涌现的无数敌军，展开魄力十足的激战。可以体验到无双系列未曾有过的爽快感。`,
    releaseDate: '2025-02-13',
    requiredSystem: '19.0.1',
    language: '中文',
    shareVersion: '版本号（本体+1.8.0升补+19DLC|NSZ|原版|）',
    screenshots: Array.from({ length: 6 }, (_, index) => `/switch-library/musou-abyss/Abyss0${index + 2}.webp`),
  },
  {
    id: 'dave-the-diver',
    title: '潜水员戴夫',
    popularity: 100,
    cover: '/switch-library/dave-the-diver/cover.webp',
    genre: '冒险、角色扮演、经营',
    publisher: 'MINTROCKET',
    description: `白天潜入神秘的蓝洞捕鱼，晚上经营寿司店赚钱。探索不断变化的海底环境，收集装备与素材，认识性格鲜明的伙伴，并逐步揭开蓝洞深处隐藏的秘密。
游戏结合海洋探索、动作冒险、角色扮演和餐厅经营，多种玩法会随着故事推进不断展开。`,
    releaseDate: '2023-10-26',
    requiredSystem: '待确认',
    language: '中文',
    shareVersion: '版本号：1.0.6+6DLC（XCI）',
    updatedAt: '2026-10-11T11:08:54+08:00',
    screenshots: [
      '/switch-library/dave-the-diver/promo-godzilla.webp',
      '/switch-library/dave-the-diver/promo-jungle.webp',
      '/switch-library/dave-the-diver/gameplay-01.webp',
      '/switch-library/dave-the-diver/gameplay-02.webp',
      '/switch-library/dave-the-diver/gameplay-03.webp',
      ...Array.from({ length: 9 }, (_, index) => `/switch-library/dave-the-diver/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
    ],
  },
  {
    "id": "tmnt-splintered-fate",
    "title": "忍者神龟：斯普特林的命运",
    "popularity": 88,
    "cover": "/switch-library/tmnt-splintered-fate/cover.webp",
    "genre": "动作、Roguelike",
    "publisher": "Super Evil Megacorp",
    "releaseDate": "2024-07-17",
    "requiredSystem": "待确认",
    "language": "中文",
    "updatedAt": "2026-11-19T05:00:44+08:00",
    "cardLanguage": "中文",
    "extractionCode": "6jhk",
    "shareVersion": "本体+2.1.1升补+4DLC｜NSZ｜原版",
    "description": "在Roguelike任务中释放乌龟之力，从大脚帮的手中救出斯普林特！掌握忍者技能，在惊心动魄的合作游戏中团结一心，征服纽约各大标志性地区。\n\n当斯普林特被施瑞德绑架后，整个纽约市同时出现了很多神秘的传送门。为了寻找线索，艾普和金属头对抢回的神器加以分析，乌龟们则展开奋战，誓要从大脚帮的魔掌中救回他们的父亲。然而，随着大伙儿距离斯普林特所处的异界位置越来越近，一个更大的威胁却从阴影之中浮现出来……\n\n玩家将投身节奏明快的Roguelike动作狂潮之中，没有两次冒险完全相同。强化物品、房间布局和头目增益特效均为随机生成。四只乌龟都可操控，每只都拥有独特力量，还可与好友组队游玩。\n\n## 斯普特林失踪后的调查\n\n纽约各处的传送门是寻找斯普特林的线索。玩家可以选择四只神龟中的一位，利用角色擅长的技能穿过不同区域。\n\n## 每次冒险如何成长\n\n房间安排及强化选择会随每次挑战而改变。根据当前打法选择加成，也可以在合作游玩时让队友处理不同方向的敌人。",
    "shareQr": "https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=https%3A%2F%2Fpan.baidu.com%2Fs%2F16i3J9-uXL6gnixXOkggyxA%3Fpwd%3D6jhk",
    "quarkQr": "https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=https%3A%2F%2Fpan.quark.cn%2Fs%2F7555b931034c",
    "screenshots": [
      "/switch-library/tmnt-splintered-fate/screenshot-01.webp",
      "/switch-library/tmnt-splintered-fate/screenshot-02.webp",
      "/switch-library/tmnt-splintered-fate/screenshot-03.webp",
      "/switch-library/tmnt-splintered-fate/screenshot-04.webp",
      "/switch-library/tmnt-splintered-fate/screenshot-05.webp",
      "/switch-library/tmnt-splintered-fate/screenshot-06.webp"
    ]
  },
  {
    "id": "hello-kitty-island-adventure",
    "title": "凯蒂猫岛屿冒险",
    "popularity": 82,
    "cover": "/switch-library/hello-kitty-island-adventure/cover.webp",
    "genre": "冒险、模拟、开放世界",
    "publisher": "Sunblink",
    "releaseDate": "2025-01-30",
    "requiredSystem": "待确认",
    "language": "中文",
    "updatedAt": "2026-10-19T13:00:00+08:00",
    "cardLanguage": "中文",
    "extractionCode": "6jwh",
    "shareVersion": "本体+3.0.0升补+3DLC|NSZ|原版|",
    "description": "跟凯蒂猫和一众好朋友一起踏上其乐融融的开放世界冒险之旅。在探索并恢复神秘岛屿的过程中与喜爱的角色交朋友，解开古老谜题，烹饪美味佳肴，定制自己的形象和小屋，还有更多精彩内容等待发现。",
    "screenshots": [
      "/switch-library/hello-kitty-island-adventure/screenshot-01.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-02.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-03.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-04.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-05.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-06.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-07.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-08.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-09.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-10.webp",
      "/switch-library/hello-kitty-island-adventure/screenshot-11.webp"
    ]
  },
  {
    "id": "nin-nin-days-2",
    "title": "女忍者恋爱二部曲",
    "popularity": 76,
    "cover": "/switch-library/nin-nin-days-2/cover.webp",
    "genre": "文字冒险",
    "publisher": "qureate",
    "releaseDate": "2026-09-03",
    "requiredSystem": "待确认",
    "language": "中、日、英",
    "updatedAt": "2026-10-19T13:00:00+08:00",
    "cardLanguage": "中文",
    "extractionCode": "yqrt",
    "shareVersion": "官方中文|XCI|",
    "description": "收录《NinNinDays》和《NinNinDays2》的女忍者恋爱冒险合集。玩家将在轻松幽默的日常故事中与性格各异的女忍者相遇，通过阅读剧情与作出选择推进关系，体验两段完整的恋爱故事。",
    "screenshots": [
      "/switch-library/nin-nin-days-2/screenshot-01.webp",
      "/switch-library/nin-nin-days-2/screenshot-02.webp",
      "/switch-library/nin-nin-days-2/screenshot-03.webp",
      "/switch-library/nin-nin-days-2/screenshot-04.webp",
      "/switch-library/nin-nin-days-2/screenshot-05.webp",
      "/switch-library/nin-nin-days-2/screenshot-06.webp",
      "/switch-library/nin-nin-days-2/screenshot-07.webp",
      "/switch-library/nin-nin-days-2/screenshot-08.webp",
      "/switch-library/nin-nin-days-2/screenshot-09.webp"
    ],
    "foreignTitle": "Days Collection: NinNin Heroines"
  },
  {
    "id": "final-fantasy-resonance-demo",
    "title": "最终幻想 共鸣 试玩版",
    "popularity": 84,
    "cover": "/switch-library/final-fantasy-resonance-demo/cover.webp",
    "genre": "回合制、角色扮演",
    "publisher": "Square Enix",
    "releaseDate": "2026-10-22",
    "requiredSystem": "待确认",
    "language": "中、日、英、法、德、西、韩",
    "cardLanguage": "英文",
    "updatedAt": "2026-10-17T00:00:00+08:00",
    "extractionCode": "3gsa",
    "shareVersion": "试玩版|官方英文|NSZ|",
    "description": "可将保存数据继承至正式版的免费体验版登场！虽然等级设有部分限制，但可在与正式版相同的第一章范围内自由冒险。",
    "screenshots": [
      "/switch-library/final-fantasy-resonance-demo/screenshot-01.webp",
      "/switch-library/final-fantasy-resonance-demo/screenshot-02.webp",
      "/switch-library/final-fantasy-resonance-demo/screenshot-03.webp",
      "/switch-library/final-fantasy-resonance-demo/screenshot-04.webp",
      "/switch-library/final-fantasy-resonance-demo/screenshot-05.webp",
      "/switch-library/final-fantasy-resonance-demo/screenshot-06.webp",
      "/switch-library/final-fantasy-resonance-demo/screenshot-07.webp",
      "/switch-library/final-fantasy-resonance-demo/screenshot-08.webp"
    ],
    "foreignTitle": "FINAL FANTASY RESONANCE"
  },
  {
    "id": "gta5-switch-port",
    "title": "GTA5 Switch移植版",
    "popularity": 92,
    "cover": "/switch-library/gta5-switch-port/cover.webp",
    "genre": "动作",
    "publisher": "玩家自制",
    "releaseDate": "2026-09",
    "requiredSystem": "待确认",
    "language": "中文",
    "updatedAt": "2026-10-17T00:00:00+08:00",
    "cardLanguage": "中文",
    "extractionCode": "r8vb",
    "shareVersion": "9.10优化版，游戏内增加图形设置选项",
    "description": "一个初涉江湖的街头新丁、一个洗手多年的银行劫匪和一个丧心病狂的杀人狂魔，误打误撞中深陷犯罪集团、美国政府和娱乐产业之间盘根错杂的困境。他们必须齐心协力完成一连串惊天劫案，才能在这座冷酷的城市中生存。\n\n本移植版本提供图形设置选项，玩家可在洛圣都和布莱恩郡体验故事、驾驶、枪战与开放世界探索。",
    "screenshots": [
      "/switch-library/gta5-switch-port/screenshot-01.webp",
      "/switch-library/gta5-switch-port/screenshot-02.webp",
      "/switch-library/gta5-switch-port/screenshot-03.webp",
      "/switch-library/gta5-switch-port/screenshot-04.webp",
      "/switch-library/gta5-switch-port/screenshot-05.webp",
      "/switch-library/gta5-switch-port/screenshot-06.webp",
      "/switch-library/gta5-switch-port/screenshot-07.webp",
      "/switch-library/gta5-switch-port/screenshot-08.webp",
      "/switch-library/gta5-switch-port/screenshot-09.webp",
      "/switch-library/gta5-switch-port/screenshot-10.webp",
      "/switch-library/gta5-switch-port/screenshot-11.webp",
      "/switch-library/gta5-switch-port/screenshot-12.webp",
      "/switch-library/gta5-switch-port/screenshot-13.webp",
      "/switch-library/gta5-switch-port/screenshot-14.webp",
      "/switch-library/gta5-switch-port/screenshot-15.webp",
      "/switch-library/gta5-switch-port/screenshot-16.webp"
    ],
    "foreignTitle": "GTA 5"
  },
  {
    "id": "ace-angler",
    "title": "王牌钓手",
    "foreignTitle": "Ace Angler Nintendo Switch version",
    "cover": "/switch-library/ace-angler/cover.webp",
    "genre": "模拟、动作",
    "publisher": "BANDAI",
    "releaseDate": "2019-07-25",
    "requiredSystem": "9.2",
    "language": "中、日、英",
    "updatedAt": "2026-10-17T00:00:00+08:00",
    "cardLanguage": "中文",
    "extractionCode": "pwqz",
    "shareVersion": "本体+1.2.5整合版/[NSP-XCI][原版+魔改9.2]",
    "description": "本作是一款体感模拟钓鱼游戏，玩家可以挥动Joy-Con以投掷浮标、再转动另一支手腕模拟捲线动作，重现钓竿钓鱼的乐趣。\n除剧情模式以外，本作还为玩家带来了复古街机风格的“硬币模式”以及4人本地联机的“同乐模式”。\n在鱼类数量方面，本作拥有250余种鱼类供玩家垂钓，喜爱钓鱼活动的玩家不要错过。",
    "screenshots": [
      "/switch-library/ace-angler/screenshot-01.webp",
      "/switch-library/ace-angler/screenshot-02.webp",
      "/switch-library/ace-angler/screenshot-03.webp"
    ]
  },
  {
    id: 'octopath-traveler-2',
    title: '八方旅人2',
    foreignTitle: 'OCTOPATH TRAVELER II',
    cover: '/switch-library/octopath-traveler-2/cover.webp',
    genre: '角色扮演',
    publisher: 'Square Enix',
    releaseDate: '2023-02-24',
    requiredSystem: '待确认',
    language: '中文',
    updatedAt: '2026-10-17T00:00:00+08:00',
    extractionCode: 'ajym',
    shareVersion: '中文国语配音版',
    description: `启程吧，展开专属于你的故事——

2018年发售至今，全球出货量与下载量突破300万套的“歧路旅人”系列全新RPG。以点阵图融合3DCG的“HD-2D”画面效果，实现了更进一步的进化。

在名为“索里斯帝亚”的全新大地，新的8位旅人在崭新的时代展开旅程。要前往何方、做什么、成为哪段故事的主角，全都由你决定。`,
    screenshots: Array.from({ length: 4 }, (_, index) => `/switch-library/octopath-traveler-2/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
  },
  {
    id: 'digimon-story-time-stranger',
    title: '数码宝贝物语 时空异客',
    foreignTitle: 'DIGIMON STORY TIME STRANGER',
    cover: '/switch-library/digimon-story-time-stranger/cover.webp',
    genre: '角色扮演',
    publisher: 'Bandai Namco Entertainment',
    releaseDate: '待确认',
    requiredSystem: '待确认',
    language: '中文',
    updatedAt: '2026-10-17T00:00:00+08:00',
    extractionCode: '4fib',
    shareVersion: '本体+1.2.2升补+14DLC|NSZ|',
    description: `《数码宝贝物语》系列最新作品。本作是一款角色扮演游戏，玩家将在追查世界毁灭谜团的过程中，体验横跨人类世界与异世界的冒险，并搜集、培育种类丰富的数码宝贝。

故事舞台位于日本东京。身为秘密组织探员的主角与未知生物“数码宝贝”邂逅，并被卷入神秘爆炸。回过神来时，世界已经回溯至8年前。过去与未来、人类世界与异世界、人类与数码宝贝，两种截然不同的要素交织出壮阔故事。

游戏收录超过450只数码宝贝，可通过进化、退化和自定义培育专属伙伴，并以战略性编组挑战回合制战斗。`,
    screenshots: Array.from({ length: 6 }, (_, index) => `/switch-library/digimon-story-time-stranger/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
  },
  {
    id: 'new-sword-heroes-trilogy',
    title: '新剑侠情缘 三部曲',
    cover: '/switch-library/new-sword-heroes-trilogy/cover.webp',
    genre: '动作、角色扮演',
    publisher: '玩家移植',
    releaseDate: '待确认',
    requiredSystem: '待确认',
    language: '中文',
    updatedAt: '2026-10-17T00:00:00+08:00',
    extractionCode: 'dy1s',
    shareVersion: '移植版V1.0',
    description: `《新剑侠情缘》是1997年发行的DOS版《剑侠情缘》的重新制作版本，主要剧情相同，结局有所扩充。

游戏采用即时动作RPG玩法，遇敌后即刻进入战斗。部分剧情需要清除当前画面中的全部敌人才能继续，玩家需要仔细探索场景，寻找可能躲藏的敌人。`,
    screenshots: [],
  },
  {
    id: 'ace-angler-fishing-spirits',
    title: '王牌钓手 欢钓水族馆',
    foreignTitle: 'Ace Angler: Fishing Spirits',
    cover: '/switch-library/ace-angler-fishing-spirits/cover.webp',
    genre: '模拟、动作、聚会',
    publisher: 'Bandai Namco Entertainment',
    releaseDate: '2022-10-27',
    requiredSystem: '19.0.0',
    language: '中文',
    updatedAt: '2026-10-17T00:00:00+08:00',
    extractionCode: '87d3',
    shareVersion: '本体+1.2.2升补+2DLC|NSZ|原版|',
    description: `欢迎来到梦想中的水族馆主题游乐园。摇动并旋转Joy-Con，体验仿佛置身海浪之中的体感钓鱼乐趣。玩家可以独自或与朋友游玩园区景点、收集奖牌，并用奖牌升级自己的水族馆。

除核心钓鱼玩法外，游戏还包含故事模式、在线竞赛、聚会小游戏和奖牌推杆游戏。水族馆收录超过250种海洋生物，包括大白鲨和巨型乌贼，并提供丰富的鱼类知识。`,
    screenshots: Array.from({ length: 4 }, (_, index) => `/switch-library/ace-angler-fishing-spirits/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
  },
  {
    id: 'gta-chinatown-wars',
    title: 'GTA 血战唐人街',
    foreignTitle: 'Grand Theft Auto: Chinatown Wars',
    cover: '/switch-library/gta-chinatown-wars/cover.webp',
    genre: '动作、冒险、开放世界',
    publisher: '玩家移植',
    releaseDate: '待确认',
    requiredSystem: '待确认',
    language: '中文',
    cardLanguage: '中文',
    updatedAt: '2026-10-20T00:00:00+08:00',
    extractionCode: '6i94',
    shareVersion: 'V1.01移植版',
    description: `《GTA：血战唐人街》是R星于2009年推出的掌机开放世界名作，采用独特的俯视视角与美漫画风。玩家扮演主角李煌，在自由城寻找家族宝剑并调查父仇。

游戏结合了耐玩的黑市交易系统和丰富的触屏小游戏，是GTA系列中颇具创新性的衍生作品。`,
    screenshots: [],
  },
  {
    id: 'diablo-2-resurrected',
    title: '暗黑破坏神2：重制版',
    foreignTitle: 'Diablo II: Resurrected',
    cover: '/switch-library/diablo-2-resurrected/cover.webp',
    genre: '动作、角色扮演',
    publisher: 'Blizzard Entertainment',
    releaseDate: '2021-09-23',
    requiredSystem: '待确认',
    language: '中文',
    cardLanguage: '中文',
    updatedAt: "2026-11-14T03:00:40+08:00",
    extractionCode: "8v7s",
    shareVersion: "本体+1.0.35.0升补+1DLC+离线MOD｜NSP",
    description: `动作角色扮演游戏标杆再登巅峰。《暗黑破坏神2：重制版》包含经典本体及“毁灭之王”扩展内容，并以现代3D视觉效果、重制音效和全新过场动画重现受地狱蹂躏的庇护之地。

选择不同职业探索随机生成的区域、收集装备并构筑角色，在不断提升难度的冒险中挑战恶魔大军。

## 职业与技能路线

不同职业在近战、远程、法术或召唤方面各有专长。升级前可先决定一条主要路线，再选择适合的技能和装备。

## 探索地牢与收集装备

战斗和探索会带来不同属性的装备。可以根据遇到的敌人调整抗性和技能搭配，再挑战后续地牢。`,
    screenshots: Array.from({ length: 7 }, (_, index) => `/switch-library/diablo-2-resurrected/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
    shareQr: "https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=https%3A%2F%2Fpan.baidu.com%2Fs%2F1OPLscBLzYmzQnfZS3XKTtA%3Fpwd%3D8v7s",
    quarkQr: "https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=https%3A%2F%2Fpan.quark.cn%2Fs%2Ff93cb02bcae3",
  },
  {
    id: 'monster-hunter-rise-sunbreak',
    title: '怪物猎人崛起：曙光',
    foreignTitle: 'MONSTER HUNTER RISE: SUNBREAK',
    cover: '/switch-library/monster-hunter-rise-sunbreak/cover.webp',
    genre: '动作、角色扮演',
    publisher: 'CAPCOM',
    releaseDate: '2022-06-30',
    requiredSystem: '16.0.3',
    language: '中文',
    cardLanguage: '中文',
    updatedAt: '2026-10-20T00:00:00+08:00',
    extractionCode: 'x5di',
    shareVersion: '16.0.2++273DLC',
    description: `蓬勃跃动的狩猎本能！自由灵活的动作、可随心驰骋的全新原野，以及带来未知惊喜的怪物，共同构成《怪物猎人崛起》的崭新狩猎体验。

大型扩展“曙光”带来新的据点、原野、怪物、任务和大师等级内容，让猎人的冒险进一步升级。`,
    screenshots: Array.from({ length: 4 }, (_, index) => `/switch-library/monster-hunter-rise-sunbreak/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
  },
  {
    id: 'mario-kart-8-deluxe',
    title: '马里奥赛车8 豪华版',
    foreignTitle: 'Mario Kart 8 Deluxe',
    cover: '/switch-library/mario-kart-8-deluxe/cover.webp',
    genre: '竞速、聚会',
    publisher: 'Nintendo',
    releaseDate: '2017-04-28',
    requiredSystem: '待确认',
    language: '中文',
    cardLanguage: '中文',
    updatedAt: '2026-10-20T00:00:00+08:00',
    extractionCode: '25jy',
    shareVersion: '4.01',
    description: `本作收录Wii U版《马里奥赛车8》发售后推出的下载内容，并加入新角色、赛道、车辆等元素，以系列中内容丰富的豪华版本重新登场。

对战模式加入专用赛道和全新规则。“智能驾驶”功能可帮助车辆保持在赛道内，让初次接触的玩家也能轻松游玩。游戏支持Nintendo Switch的多种游玩模式及网络对战。`,
    screenshots: Array.from({ length: 5 }, (_, index) => `/switch-library/mario-kart-8-deluxe/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
  },
  {
    id: 'zelda-breath-of-the-wild',
    title: '塞尔达传说 旷野之息',
    foreignTitle: 'The Legend of Zelda: Breath of the Wild',
    cover: '/switch-library/zelda-breath-of-the-wild/cover.webp',
    genre: '动作、冒险、开放世界',
    publisher: 'Nintendo',
    releaseDate: '2017-03-03',
    requiredSystem: '8.0.0',
    language: '中文',
    cardLanguage: '中文',
    updatedAt: '2026-10-20T00:00:00+08:00',
    extractionCode: 'z33i',
    shareVersion: '1.8.2',
    description: `以广阔世界为舞台，去哪里、做什么，冒险的一切都由玩家决定。狩猎野生动物、消灭魔物、探访各处景点，通过奔跑、游泳、滑翔与攀登享受自由自在的冒险。

大灾厄使海拉鲁王国走向灭亡。100年后，主角林克从地下遗迹的长眠中苏醒，在不可思议的声音引导下重新踏上大地。`,
    screenshots: Array.from({ length: 5 }, (_, index) => `/switch-library/zelda-breath-of-the-wild/screenshot-${String(index + 1).padStart(2, '0')}.webp`),
  },
  ...catalogAdditions,
]

export const SWITCH2_LIBRARY_GAMES: SwitchLibraryGame[] = switch2Catalog
