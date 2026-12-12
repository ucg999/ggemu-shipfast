const articles = {
  'grand-theft-auto-v-html5-2013': {
    title: 'GTA V：三个人的洛圣都',
    story: '迈克尔、富兰克林与崔佛有着截然不同的生活，却因为一连串劫案走到一起。故事穿过洛圣都的商业街、住宅区与布莱恩郡的荒野，让三人的野心、旧账和选择不断交织。',
    heading: '从街头任务到劫案筹备',
    tip: '驾驶、枪战与任务中的人物配合构成了冒险的主要节奏。先跟随任务提示熟悉街区和路线，再探索城市外的公路与山地。追车时留意路口和车辆制动距离，交火时利用掩体，并观察任务是否要求保留目标或保护同伴。',
    controls: '进入游戏后先查看当前网页版提供的操作说明，确认移动、视角、上下车和射击按键。第一次驾驶时找一段空旷道路练习刹车和转向。遇到加载画面先等待完成，再按页面提示开始；需要保存进度时，使用当前版本实际提供的存档功能。',
    source: 'https://www.rockstargames.com/gta-v',
  },
  'grand-theft-auto-iii-html5-2001': {
    title: 'GTA III：第一次穿过自由城',
    story: '一次抢劫后的背叛把克劳德送上囚车，一场意外又让他重获自由。波特兰区是这段故事的起点。码头边的货车、街口的高架铁路和山坡上的住宅区，让这座城市的不同街区各有辨识度。',
    heading: '先认路，再追求速度',
    tip: '接任务前可以先沿藏身处附近的道路绕一圈。雷达标出了目标的方向，但隔着高架或围墙时，朝图标直开往往会错过入口。留意能转进去的下一个路口，比在窄巷里掉头更快。',
    controls: '优先确认上下车、手刹和切换视角的按键。第一次在路易吉的俱乐部附近停车时试试手刹，就能在追车任务开始前摸清车辆的转弯幅度。',
    source: 'https://www.rockstargames.com/games/grandtheftauto3',
  },
  'san-andreas-html5-2004': {
    title: '圣安地列斯：从洛圣都出发',
    story: '回到格罗夫街时，CJ 要面对的是家人的疏离和帮派的衰落。早期任务让你骑车跟上伙伴、穿过街区，也让你慢慢认出哪些地方属于自己的生活圈。等故事走进乡村，路程、车速和地形都会改变做任务的节奏。',
    heading: '给第一趟自行车之旅留点余地',
    tip: '开局先练习骑车、刹车和重新上车。与伙伴一起骑行时留一点距离，转过街角再加速。回家后记住安全屋的位置，出城做长任务前先存一个档。',
    controls: '步行、骑车和开车使用不同的操作。启动后先查看控制设置里的移动、上下车和视角按键；骑上自行车后，再确认加速与刹车。CJ 的耐力和骑行能力会随活动逐渐提升。',
    source: 'https://www.rockstargames.com/games/sanandreas',
  },
} as const

export function ClassicGtaIntroduction({ gameId }: { gameId: string }) {
  if (gameId !== 'grand-theft-auto-v-html5-2013' && gameId !== 'grand-theft-auto-iii-html5-2001' && gameId !== 'san-andreas-html5-2004') return null
  const article = articles[gameId]
  return <section className="max-w-5xl rounded-box border border-base-300 bg-base-100 p-5 shadow-sm sm:p-7">
    <h2 className="text-2xl font-semibold">{article.title}</h2>
    <p className="mt-4 leading-7">{article.story}</p>
    <h3 className="mt-6 text-xl font-semibold">{article.heading}</h3>
    <p className="mt-3 leading-7">{article.tip}</p>
    <h3 className="mt-6 text-xl font-semibold">网页版操作入门</h3>
    <p className="mt-3 leading-7">{article.controls}</p>
    <p className="mt-4 flex flex-wrap gap-4 text-sm">
      <a className="link" href={article.source}>Rockstar 原作介绍</a>
      <a className="link" href="https://www.rockstargames.com/VI">GTA 6 官方游戏介绍</a>
    </p>
  </section>
}
