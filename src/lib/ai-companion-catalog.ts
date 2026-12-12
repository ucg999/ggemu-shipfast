import { arcadeLibrary } from './arcade-library.ts'

export const AI_COMPANIONS = [
  { id: 'xiaomei', name: '小美', voice: '温柔女声', style: '会关心你，也会陪你开心吐槽。', symbol: '美', color: '#b46e80' },
  { id: 'sangbiao', name: '丧彪', voice: '爽朗男声', style: '嘴上有点皮，打起来很讲义气。', symbol: '彪', color: '#88714c' },
  { id: 'agent1', name: '智能体1号', voice: '机器人声', style: '认真分析战况，偶尔一本正经地搞笑。', symbol: '01', color: '#547a83' },
] as const
export type AiPersona = typeof AI_COMPANIONS[number]['id']
export type CompanionGame = { id:string; title:string; href:string; category:string; slots:number; team:boolean }
const cpsSlots: Record<string,number> = { 'dino-shooting':3, dino:3, dinodw:3, ffight:2, captcomm:4, wof:3, knights:3, raiden:2, fireshrk:2, karatblz:4 }
export const COMPANION_GAMES: CompanionGame[] = [
  ...arcadeLibrary.map(g=>({id:g.id,title:g.title,href:g.href,category:'街机',slots:cpsSlots[g.id]||1,team:!!g.aiCompanion})),
]
export function companionSeats(game:CompanionGame) { return game.team?Array.from({length:game.slots-1},(_,n)=>n+2):[0] }
