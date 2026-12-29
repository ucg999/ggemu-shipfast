import { PlayerAvatar, PlayerName } from './player-avatar'
import { PAYOUTS } from '#/lib/poker-king'
import type { PokerRankings } from '#/lib/poker-coin-store'

export function PokerKingRankings({ rankings, preview, onRefresh, loaded, loading, error }: { rankings: PokerRankings; preview: boolean; onRefresh: () => void; loaded: boolean; loading: boolean; error: string }) {
  return <section className="pk-rankings" aria-label="扑克王排行榜"><header><h2>扑克王排行榜</h2><button type="button" disabled={loading} onClick={onRefresh}>{loading?'刷新中…':'手动刷新'}</button></header>
    <p>会员退币或退出时提交成绩，退币后可手动刷新查看。</p>
    {!loaded&&<p>点击刷新，查看最新排名</p>}{error&&<p role="alert">{error}</p>}
    {preview && <p>本地测试榜 · 不计入线上成绩</p>}
    <div className="pk-rankings-columns"><section><h3>牌型最高得主 <small>各牌型累计中奖次数</small></h3>
      {PAYOUTS.map(award => { const champion = rankings.champions.find(item => item.hand === award.name); return <div className="pk-rank-row" key={award.name}><span>{award.name}</span><b className="flex min-w-0 items-center gap-1">{champion && <PlayerAvatar playerNumber={champion.playerNumber} size="1.65rem" />}<span className="truncate"><PlayerName playerNumber={champion?.playerNumber} surface="dark">{champion?.displayName ?? (loaded?'虚位以待':'待刷新')}</PlayerName></span></b><strong>{champion ? `${champion.count.toLocaleString()}次` : '—'}</strong></div> })}
    </section><section><h3>排行榜 <small>退币或退出时累计盈利，亏损不扣榜分</small></h3>
      {Array.from({ length: 10 }, (_, index) => { const row = rankings.coins[index]; return <div className="pk-rank-row" key={index}><span>第{index + 1}名</span><b className="flex min-w-0 items-center gap-1">{row && <PlayerAvatar playerNumber={row.playerNumber} size="1.65rem" />}<span className="truncate"><PlayerName playerNumber={row?.playerNumber} surface="dark">{row?.displayName ?? (loaded?'虚位以待':'待刷新')}</PlayerName></span></b><strong>{row ? `${row.coins.toLocaleString()}币` : '—'}</strong></div> })}
      <p>会员成绩参与排行。游客使用浏览器游戏币，不计入榜单。</p>
    </section><section><h3>本周净赢榜 <small>每周第一名奖 1,000 游戏币 · 北京时间周一结算</small></h3>
      {Array.from({ length: 3 }, (_, index) => { const row = rankings.weeklyCoins[index]; return <div className="pk-rank-row" key={index}><span>第{index + 1}名</span><b className="flex min-w-0 items-center gap-1">{row && <PlayerAvatar playerNumber={row.playerNumber} size="1.65rem" />}<span className="truncate"><PlayerName playerNumber={row?.playerNumber} surface="dark">{row?.displayName ?? (loaded?'虚位以待':'待刷新')}</PlayerName></span></b><strong>{row ? `${row.coins.toLocaleString()}币` : '—'}</strong></div> })}
    </section></div>
  </section>
}
