import type { PublicGame } from './ggemu'
export const PRIORITY_GAME_SEO_UPDATED_AT = '2026-11-26'
type GameSeoProfile = {
 updatedAt?: string
 title: string
 description: string
 keywords?: string
 intro: string
 faqs: { question: string; answer: string }[]
}
export const PRIORITY_GAME_SEO: Record<string, GameSeoProfile> = {
 'grand-theft-auto-v-html5-2013': {
  updatedAt: '2026-12-31',
  title: 'GTA 5 网页版在线玩｜侠盗猎车手 5（GTA V）操作指南',
  description: '在浏览器中打开 GTA 5 网页版（Grand Theft Auto V）。查看《侠盗猎车手 5》的 HTML5 游戏入口，了解如何开始游戏、确认驾驶按键，以及怎样区分网页版和 Switch 移植版。',
  keywords: 'GTA 5, GTA5网页版, GTA V, 侠盗猎车手5在线玩, 侠盗飞车5, Grand Theft Auto V',
  intro: '想在浏览器里玩《侠盗猎车手 5》？本页是标有 HTML5 的 GTA 5 网页版入口。点击「开始游戏」，等资源加载完成后，先在操作说明里找到上下车和刹车键，再开车去探索洛圣都。',
  faqs: [
   { question: 'GTA 5、GTA V 和侠盗猎车手 5 是同一款游戏吗？', answer: '是的。GTA 是 Grand Theft Auto 的缩写，罗马数字 V 代表 5。本站收录了不同平台的版本，选择时请看游戏名称旁的平台标记。' },
   { question: '怎么区分 GTA 5 网页版和 Switch 移植版？', answer: '想直接在浏览器中启动游戏，选择标有 HTML5 的本页。想查看 Switch 移植版资料，可以在经典老游戏专题的 GTA 系列中选择标有 Switch 的条目。' },
   { question: 'GTA 5 网页版加载后按键没反应怎么办？', answer: '先等加载画面结束，再点击游戏画面，让键盘输入回到游戏中。步行和驾驶的按键可能不同，请打开当前版本的操作说明，分别确认移动、上下车和刹车键。' },
  ],
 },
 'kartrider-html5-2026': {
  updatedAt: '2026-12-27',
  title: '跑跑卡丁车网页版在线玩｜免下载 HTML5 赛车与漂移技巧',
  description: '跑跑卡丁车网页版（KartRider）在线玩，无需安装游戏客户端。浏览器加载 HTML5 赛车，重温经典卡丁车竞速；查看游戏入口、漂移过弯技巧和加载问题解答，从入弯到出弯练习稳定跑线。',
  intro: '想免下载在线玩跑跑卡丁车，可以从本页「开始游戏」进入 HTML5 网页版，首次需要加载游戏资源。练习漂移时，选一个接着长直道的弯，先正常开一圈，记住出弯时车头朝向哪里。下一圈只改变起漂的位置。哪条路线能让你更早摆正车头、沿直道加速，就先把它练熟。',
  faqs: [
   {question: '跑跑卡丁车网页版需要下载客户端吗？', answer: '这个 HTML5 版本可以直接在浏览器中打开。点击「开始游戏」，等待游戏资源加载完成即可。'},
   {question: '漂移时总撞外墙，应该怎么调整？', answer: '如果刚入弯就冲向外墙，下一圈试着提前一点减速。若已经过了弯心才擦墙，试着早点结束漂移，给车身留出回正的空间。'},
   {question: '跑跑卡丁车网页版打不开或加载慢怎么办？', answer: '首次进入需要下载网页游戏资源，请保持网络连接并等待加载。若仍是空白页面，可使用最新版 Chrome 重新打开；不要在加载过程中反复刷新。游戏内的按键和可用模式以当前页面提示为准。'},
  ],
 },
 'grand-theft-auto-iii-html5-2001':{
  "updatedAt": "2026-12-10",
  "title": "GTA 3 自由城网页版｜侠盗猎车手 III 在线玩与入门指南",
  "description": "在浏览器中游玩 2001 年的《侠盗猎车手 III》。从波特兰区的第一段车程认识自由城，了解怎样跟随雷达接任务、返回藏身处存档，以及自由城与 GTA 6 的罪恶都市有什么区别。",
  "intro": "在《GTA III》里，克劳德从自由城的波特兰区起步。第一次开车时，先用雷达找到藏身处，再沿街记住车库和主干道的位置。等任务把你带到同一片街区，这些地标往往比临时找一辆快车更有用。",
  "faqs": [
    {
      "question": "GTA 3 开局该去哪里？",
      "answer": "跟随开场任务接上 8-Ball，按雷达指示开到藏身处，再前往路易吉的俱乐部。记住这段路线，之后接任务和存档都会用到。"
    },
    {
      "question": "GTA III 的自由城和 GTA 6 是同一座城市吗？",
      "answer": "GTA III 的舞台是自由城（Liberty City）。GTA 6 的故事发生在雷奥奈达州（Leonida），其中包括罪恶都市（Vice City）。想看系列早期的罪恶都市，可以接着玩 2002 年的《Vice City》。"
    },
    {
      "question": "GTA 3 网页版怎样确认存档成功？",
      "answer": "在任务之外返回藏身处存档，记下任务名和进度时间。下次进入时打开读取菜单，核对存档后再继续；换浏览器或清理网站数据之前，先检查播放器是否提供备份功能。"
    }
  ]
},
 'san-andreas-html5-2004':{
  "updatedAt": "2026-12-10",
  "title": "GTA 圣安地列斯网页版｜San Andreas 在线玩与 CJ 开局指南",
  "description": "在线体验 2004 年的《侠盗猎车手：圣安地列斯》。跟随 CJ 骑车回到洛圣都的格罗夫街，熟悉任务标记、角色养成和存档，也可对照 GTA 6 了解两作的城市背景。",
  "intro": "1992 年，卡尔·约翰逊（CJ）在母亲遇害后回到洛圣都。故事从格罗夫街附近几条熟悉的街道展开，后来才延伸到乡间和另外两座城市。自行车、理发店和健身房都是这个世界的一部分，主线之外也有理由停下来逛一逛。",
  "faqs": [
    {
      "question": "圣安地列斯开局怎样回到格罗夫街？",
      "answer": "走出起点附近的小巷，骑上自行车，跟随雷达上的 CJ 标记回家。刚开始不用穿过整座城市，先记住约翰逊家和附近路口即可。"
    },
    {
      "question": "圣安地列斯有哪些城市？和 GTA 6 有什么关系？",
      "answer": "CJ 的旅程横跨洛圣都、圣菲耶罗和拉斯文图拉斯。GTA 6 则以雷奥奈达州和罪恶都市为舞台。如果你是从 GTA 6 认识这个系列，可以从 CJ 的街区出发，体验另一代 GTA 如何把一座城的故事慢慢扩展到整个州。"
    },
    {
      "question": "玩圣安地列斯时去哪里存档？",
      "answer": "在任务之外进入可用的安全屋，走到软盘图标处选择存档槽。准备尝试支线或秘籍时，可以先留一个单独的存档，方便回到原来的主线进度。"
    }
  ]
},
 'vice-city-html5-2002':{
  title:'GTA罪恶都市网页版在线玩｜侠盗猎车手 Vice City',
  description:'在浏览器中启动GTA罪恶都市网页版，查看启动方法、键盘操作、加载问题与存档提示。无需安装本地游戏客户端，首次游玩需下载运行资源；设备兼容性以播放器提示为准。',
  intro:'GTA罪恶都市网页版是本站的《侠盗猎车手：罪恶都市》浏览器游戏入口。先阅读启动说明，再点击开始游戏，等待播放器下载运行资源。网页游戏依然需要加载资源，首次进入较慢时请保留页面；操作与设置以实际播放器为准。',
  faqs:[{question:'GTA罪恶都市网页版需要下载安装吗？',answer:'不需要安装本地游戏客户端，但浏览器启动时仍要下载运行资源。首次加载时间取决于网络和设备性能。'},{question:'罪恶都市网页版加载慢怎么办？',answer:'先等待播放器完成资源下载，避免反复刷新。若出现明确错误，可记录错误提示并通过网站联系方式反馈；不同设备的兼容情况可能不同。'},{question:'GTA网页版存档能一直保留吗？',answer:'请使用当前播放器提供的存档功能，并在可用时导出备份。不要把浏览器缓存当作永久存档；清理浏览器数据或更换设备前应先检查备份。'}]},
 'the-king-of-fighters-97-arcade-1997':{
  title:'拳皇97在线玩｜KOF97街机原版·操作与入门攻略',
  description:'拳皇97街机原版在线游戏入口，查看KOF97投币、开始、四攻击键与新手入门说明。浏览器加载后游玩，并可对比拳皇97大蛇版的版本区别。',
  intro:'这里是拳皇97（KOF97）的街机原版入口。先熟悉播放器的投币、开始和四个攻击键，再选择角色组成队伍。页面下方提供操作说明；不同设备和播放器的键位可能不同，请以控制设置为准。',
  faqs:[{question:'拳皇97怎么投币和开始？',answer:'打开游戏播放器后，使用其投币和开始按钮；电脑玩家可查看播放器当前键位映射。先投币再开始，不能把游戏内投币键与网站账号金币操作混为一谈。'},{question:'拳皇97原版和大蛇版有什么区别？',answer:'原版保留原作的选人和游戏规则，大蛇版是单独的改版入口，角色可选范围及规则以对应播放器中的实际游戏为准。'},{question:'手机能玩拳皇97吗？',answer:'支持触屏操作的播放器可在手机使用屏幕按键。建议横屏体验；如果按键或画面不适配，请查看播放器设置或改用电脑。'}]},
 'the-king-of-fighters-97-plus-arcade-1997':{
  title:'拳皇97大蛇版在线玩｜KOF97 Plus改版·版本说明',
  description:'拳皇97大蛇版（KOF97 Plus）浏览器游戏入口，提供投币开始、角色选择与操作说明。与拳皇97街机原版分别展示，便于选择想玩的版本。',
  intro:'这里是拳皇97大蛇版（KOF97 Plus）的独立入口，与街机原版分开提供。改版中的可选角色与游戏规则请以实际选人界面为准；想体验原版规则，可以通过下方链接切换到拳皇97街机原版。',
  faqs:[{question:'拳皇97大蛇版是原版吗？',answer:'不是同一个版本。本站把KOF97 Plus大蛇版与拳皇97街机原版分别提供，方便按自己的偏好选择。'},{question:'大蛇版怎样选择隐藏角色？',answer:'先完成投币并进入选人界面，查看当前改版实际提供的角色。不同改版的角色和选择方法可能不同，不保证所有版本使用相同秘技。'},{question:'拳皇97大蛇版和原版使用同一份存档吗？',answer:'不同版本可能使用不同ROM或核心状态，请分别保存，不要直接混用即时存档。'}]}
}
const kartEnglish: GameSeoProfile = {
 updatedAt: '2026-12-23',
 title: 'Play KartRider Online | Browser Racing & Drifting Guide',
 description: 'Play KartRider in your browser with no client download. Learn when to drift, how to avoid the outside wall and how to carry speed onto the straight.',
 intro: 'Pick a corner that leads onto a long straight. Drive through it once without drifting, then try a short drift on the next lap. Use the same roadside marker each time and compare how soon you can straighten the kart and accelerate.',
 faqs: [
  {question: 'Do I need to download KartRider to play?', answer: 'No client download is needed for this HTML5 version. Use the play button above and wait for the game to load in your browser.'},
  {question: 'Why do I keep hitting the outside wall?', answer: 'If you run wide as you enter the turn, slow down a little earlier. If you clip the wall on the way out, end the drift sooner so you have room to straighten up.'},
  {question: 'Should I drift around every corner?', answer: 'Try steering through gentle bends without drifting. On tighter turns, compare your exit speed with and without a short drift. For a sequence of bends, check where each exit puts you for the next turn.'},
 ],
}

export function getPriorityGameSeoById(id: string, locale: string) {
 if (locale === 'en' && id === 'kartrider-html5-2026') return kartEnglish
 return locale === 'zh-CN' ? PRIORITY_GAME_SEO[id] : undefined
}

export function getPriorityGameSeo(game: PublicGame, locale = 'zh-CN') {
 return getPriorityGameSeoById(game.url_slug || '', locale)
}
