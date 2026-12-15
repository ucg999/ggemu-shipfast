import { classicGameCopy } from '#/lib/classic-game-copy'
import type { PublicGame } from '#/lib/ggemu'
import { classicLibraryHref } from '#/lib/arcade-mahjong-games'
import { getGameCardDisplayName } from '#/lib/game-display-name'

const chapters = [
  {
    id: 'gta', label: 'GTA 系列', title: 'GTA 侠盗猎车手，先去哪座城？',
    match: /^(grand-theft-auto|vice-city|san-andreas|gta5-)/,
    text: '想看街区从车窗外掠过，可以从《GTA 3》的自由城开始。喜欢海滨公路和霓虹夜景，选《罪恶都市》。想沿着公路穿过小镇、山地与荒漠，选《圣安地列斯》。回到初代和《GTA 2》，俯视视角下，提前看清下一个路口比把油门踩到底更重要。',
  },
  {
    id: 'wuxia', label: '武侠仙侠', title: '武侠与仙侠，选一段江湖故事',
    match: /^(jian-xia|xin-jian|jianxia|jin-yong|xuan-yuan|chinese-paladin)/,
    text: '想跟着角色一路走完故事，从《仙剑奇侠传》或《轩辕剑贰》出发。喜欢自己决定先拜访谁、邀请谁同行，可以试试《金庸群侠传》。偏爱即时战斗，就从《剑侠情缘》系列挑一部，或单独体验外传《月影传说》。',
  },
  {
    id: 'strategy', label: '策略战术', title: '从一座基地到一场战役',
    match: /^(san-guo-qun|age-of|command-|commandos|plants-vs)/,
    text: '《帝国时代2》要在采集资源和发展军队之间分配人手，《红色警戒》更考验建造顺序和出击时机。想把注意力放在小队配合上，选《盟军敢死队》。只有几分钟，也可以在《植物大战僵尸》里琢磨第一排向日葵该种在哪儿。',
  },
  {
    id: 'build', label: '经营建造', title: '种田、盖房，或买下整条街',
    match: /^(stardew|minecraft|richman|rich-man)/,
    text: '在《星露谷物语》里，第一笔收入可以买种子，也可以攒起来升级工具。在《我的世界》离线版里，先给自己搭个过夜的小屋。想体验另一种经营乐趣，可以从《大富翁2》玩到《大富翁4》，比较不同地图上的买地和收租策略。',
  },
  {
    id: 'action', label: '动作竞速', title: '短局对战和弯道竞速',
    match: /^(crazyarcade|counter-strike|kartrider)/,
    text: '《跑跑卡丁车》适合反复练同一个弯道，试出更快的出弯路线。《泡泡堂 FLASH》要在放下水泡前给自己留条退路。想重温网吧时代的团队对战，可以看看《反恐精英 1.6》。',
  },
  {
    id: 'puzzle', label: '休闲益智', title: '算准角度，抓住时机',
    match: /^(angry-birds|cut-the-rope)/,
    text: '《愤怒的小鸟2》里，先观察哪块支撑一倒就能带动整座建筑。《Cut The Rope DX》则要看糖果摆动的方向，试着只改变一次剪绳的时机，看看能不能多吃一颗星。',
  },
  {
    id: 'cards', label: '棋牌卡牌', title: '从经典牌局到牌组搭配',
    match: /^(balatro|sanguosha|doudizhu|governor-of-poker)/,
    text: '喜欢研究牌型和倍率，可以试试《小丑牌》（Balatro）。《三国杀》更看重角色技能与出牌顺序。想玩熟悉的传统牌局，这里还收录了《全民斗地主》和两代《州长扑克》。',
  },
]

export function ClassicGuideNav() {
  return <nav aria-label="按玩法查看经典游戏" className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-primary">
    {chapters.map(c => <a key={c.id} href={'#guide-' + c.id} className="hover:underline">{c.label}</a>)}
  </nav>
}

export function ClassicGuide({ games }: { games: PublicGame[] }) {
  return <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6" aria-label="经典游戏选玩指南">
    <h2 className="mb-5 text-2xl font-bold">经典游戏选玩指南</h2>
    <div className="grid gap-4 md:grid-cols-2">
      {chapters.map(c => {
        const group = games.filter(g => c.match.test(g.url_slug ?? ''))
        if (!group.length) return null
        const gta = c.id === 'gta'
        return <article id={'guide-' + c.id} key={c.id} className={'scroll-mt-24 rounded-xl border border-base-300 p-5 ' + (gta ? 'md:col-span-2 bg-base-200' : 'bg-base-100')}>
          <h3 className="text-lg font-bold">{c.title}</h3>
          <p className="mt-2 text-sm leading-7 text-base-content/80">{c.text}</p>
          {gta && <p className="mt-2 text-sm leading-6">找 GTA 5 网页版，请选 HTML5。Switch 移植版和 GTA 6（PC）链接到各自的平台资料页。</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {group.map(g => {
              const id = g.url_slug!
              return <a className="rounded-lg border border-base-300 bg-base-100 px-3 py-2 text-sm hover:border-primary hover:text-primary" key={id} href={classicLibraryHref(id,'zh-CN') ?? '/zh-CN/games/' + id}>
                {getGameCardDisplayName(g,'zh-CN')}{gta && <small className="ml-2 text-base-content/65">{g.platform}</small>}
              </a>
            })}
          </div>
          <details className="mt-4 border-t border-base-300 pt-3" open={gta}>
            <summary className="cursor-pointer text-sm font-semibold text-primary">查看 {group.length} 款游戏的版本和玩法</summary>
            <div className={gta ? 'grid gap-x-6 sm:grid-cols-2' : ''}>
              {group.map(game => {
                const id = game.url_slug ?? ''
                const copy = classicGameCopy[id]
                if (!copy) return null
                return <div key={id} className="mt-4">
                  <h4 className="font-semibold">
                    <a className="hover:underline" href={classicLibraryHref(id,'zh-CN') ?? '/zh-CN/games/' + id}>{getGameCardDisplayName(game,'zh-CN')}</a>
                    <small className="ml-2 font-normal text-base-content/65">{game.platform}</small>
                  </h4>
                  <p className="mt-1 text-sm leading-6 text-base-content/80">{copy.intro}</p>
                </div>
              })}
            </div>
          </details>
        </article>
      })}
    </div>
    <h2 className="mb-2 mt-8 text-xl font-bold">常见问题</h2>
    {[
      ['GTA 3 和 GTA 5 怎么区分？','GTA 3 是《侠盗猎车手 III》，故事发生在自由城。GTA 5 的英文名是 Grand Theft Auto V，在本页搜索 GTA5 可以找到网页版和 Switch 移植版。'],
      ['泡泡堂 FLASH 和联机版在哪儿？','经典老游戏收录的是 FLASH 版。想和朋友一起玩，请到怀旧网游选择泡泡堂复刻联机版。'],
      ['怎么找回记忆里的老游戏？','可以用游戏名的一部分搜索，例如“大富翁”或“剑侠情缘”。如果同系列有多个版本，先看卡片下方的平台，再进入详情页核对游戏信息。'],
      ['侠盗飞车和侠盗猎车手是同一个系列吗？','两种叫法都指 Grand Theft Auto，简称 GTA。找罪恶都市可搜 GTA VC，找圣安地列斯可搜 GTA SA。'],
      ['哪些经典游戏适合短时间玩一局？','想动脑可以选《割绳子 DX》，想挑战操作可以选《愤怒的小鸟2》或《跑跑卡丁车》。喜欢慢慢经营的话，可以看看《星露谷物语》和《大富翁4》。'],
      ['怎样区分 DOS、FLASH 和 HTML5 游戏？','这些标签标明本站收录的版本。比如《仙剑奇侠传》是 DOS 版，《泡泡堂》有 FLASH 和 HTML5 联机版。点开游戏详情可查看该版本的操作提示和平台信息。'],
    ].map(([q,a],i)=><details key={q} className="border-b border-base-300 py-3"><summary className="cursor-pointer font-semibold">{q}</summary><p className="mt-2 text-sm leading-7">{a}{i===1 && <a className="ml-2 link link-primary" href="/zh-CN/online-games">前往怀旧网游</a>}</p></details>)}
  </section>
}
