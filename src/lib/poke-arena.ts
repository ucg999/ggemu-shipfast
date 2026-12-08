import raw from './poke-arena-data.json' with { type: 'json' }

export type Pokemon = { index:number; dex:number; name:string; type:string; hp:number; attack:number; interval:number; skill:string; melee:string }
export const POKEMON: Pokemon[] = raw.roster.map((p,i)=>({index:i,dex:Number(p[0]),name:String(p[1]),type:String(p[2]),hp:Number(p[3]),attack:Number(p[4]),interval:Number(p[5]),skill:String(p[6]),melee:raw.melee[i]}))
export const STARTER_PICK_COUNT = 9
export const STARTERS = raw.starters.flat()
export const BASES = raw.selectable
export const LEGENDS = raw.legendaries
export const REGIONS = raw.regions
export const STARTER_GROUPS = raw.starters
export const BALLS = raw.balls
export const TYPES = raw.types as Record<string,string[]>
export const COLORS = raw.colors as Record<string,string>
export const TYPE_NAMES = raw.typeNames
export const TYPE_MATCHUPS = raw.matchups as Record<string,Record<string,number>>
export const EVOLUTIONS = raw.evolutions as Record<string,number[]>
export const EVOLUTION_BRANCHES = raw.evolutionBranches as Record<string,number[]>
export const evolutionForms = (index:number)=>EVOLUTION_BRANCHES[index]??(EVOLUTIONS[index]?[EVOLUTIONS[index][0]]:[])
const DIGIMON = raw.digimon as Record<string,{code:string;evolutionLevel:number}>
const TAILED_BEASTS = raw.tailedBeasts as Record<string,string>
export const isTailedBeast = (index:number)=>Boolean(TAILED_BEASTS[POKEMON[index]?.dex])
export const catalogNumber = (dex:number)=>TAILED_BEASTS[dex]??DIGIMON[dex]?.code??String(dex).padStart(4,'0')
export const isDigimon = (index:number)=>Boolean(DIGIMON[POKEMON[index]?.dex])
export const DEX_REGIONS=['关都','城都','丰缘','神奥','合众','卡洛斯','阿罗拉','伽勒尔','洗翠','帕底亚','数码宝贝','尾兽']
export function catalogRegion(dex:number){
 if(TAILED_BEASTS[dex])return '尾兽'
 if(DIGIMON[dex])return '数码宝贝'
 const region=[151,251,386,493,649,721,809,898,905,1025].findIndex(end=>dex<=end)
 return DEX_REGIONS[region]??'其他'
}
const captureLineages=new Map<number,{base:number;stage:number}>()
for(const base of BASES){
 const queue=[{index:base,stage:0}]
 for(let cursor=0;cursor<queue.length;cursor++){
  const {index,stage}=queue[cursor]
  if(captureLineages.has(index))continue
  captureLineages.set(index,{base,stage})
  for(const next of evolutionForms(index))queue.push({index:next,stage:stage+1})
 }
}
export const captureLineage=(index:number)=>captureLineages.get(index)
export const captureEvolutionStageLimit=(wild:number)=>LEGENDS.includes(wild)?2:Math.min(1,captureLineage(wild)?.stage??0)
export const captureValue=(index:number)=>Number((raw.rates as Record<string,number>)[POKEMON[index]?.dex]??45)
const LEGENDARY_TIER_DEX=new Set([150,151,249,250,251,643])
export function captureRarity(index:number):'普通'|'少见'|'稀有'|'神兽'|'传说'{
 if(LEGENDS.includes(index))return LEGENDARY_TIER_DEX.has(POKEMON[index].dex)?'传说':'神兽'
 const value=captureValue(index)
 return value>=150?'普通':value>=100?'少见':'稀有'
}
export const WILD_FIRST_FORM_CHANCE=.85
export function wildEncounterWeight(index:number){
 const stage=captureLineage(index)?.stage
 if(isDigimon(index)||isTailedBeast(index)||stage===undefined||stage>1)return 0
 return({普通:100,少见:40,稀有:12,神兽:2,传说:1})[captureRarity(index)]
}
const wildPools=[0,1].map(stage=>{
 const entries=POKEMON.filter(p=>!isDigimon(p.index)&&!isTailedBeast(p.index)&&captureLineage(p.index)?.stage===stage).map(p=>({index:p.index,weight:wildEncounterWeight(p.index)}))
 return{entries,total:entries.reduce((sum,p)=>sum+p.weight,0)}
})
export function rollWildEncounter(random=Math.random){
 const pool=wildPools[random()<WILD_FIRST_FORM_CHANCE?0:1]
 let cursor=random()*pool.total
 for(const entry of pool.entries){cursor-=entry.weight;if(cursor<0)return entry.index}
 return pool.entries.at(-1)!.index
}
export const sprite = (index:number)=>`/poke-arena/sprites/${POKEMON[index].dex}.png`
export const ballSprite = (id:string)=>`/poke-arena/sprites/${id}.png`
export type Unit = { index:number; base:number; hp:number; hits:number; offset:number; attacks:number; energy:number; level?:number }
export type BattleEvent = { t:number; kind:'deploy'|'hit'|'miss'|'evolve'|'cast'|'clash'|'bout'|'finish'; ally:number; enemy:number; units:Unit[][]; side?:number; skill?:string; critical?:boolean; won?:boolean; clash?:boolean; powers?:number[]; skills?:string[]; winner?:number; melee?:boolean }
export type BattlePlan = { capture?:boolean; id:string; startedAt:number; duration:number; events:BattleEvent[]; won:boolean; payout:number; firstResults:(boolean|null)[]; stakes:number[]; paidSlots:number[]; levelledBouts?:number[] }
export type PokeState = { squads?:number[][]; wildEncounter?:{hp:number;fought:boolean;failedThrows?:number;base?:number;level?:number;battles?:number;fighters?:number[];mood?:'angry'|'happy'}; injuries?:Record<string,{hp:number;healingAt:number|null}>; v:1; initial:number[]; owned:number[]; seen:number[]; levels:Record<string,number>; team:number[]; slots:number[]; balls:Record<string,number>; wins:number; streak:number; best:number; wild:number|null; round:BattlePlan|null; eevee:number; message:string }
export const captureBattleCount=(state:PokeState)=>state.wildEncounter?.battles??(state.wildEncounter?.fought?1:0)
export type PokeInput = { browserOnly?:boolean; browserCoins?:number; action:'save-team'|'capture-fight'|'claim'|'team'|'slots'|'buy'|'start'|'settle'|'finish'|'throw'|'leave'|'eevee'; indices?:number[]; ball?:string; quantity?:number; bets?:number[]; roundId?:string; form?:number; slot?:number }
export const newPokeState = ():PokeState=>({v:1,initial:[],owned:[],seen:[],levels:{},team:[],slots:Array(9).fill(-1),balls:{},wins:0,streak:0,best:0,wild:null,round:null,eevee:-1,message:'从全部御三家中选择九只伙伴，确认后不可重新领取。'})
export const rankingRecords = (state:PokeState)=>({pokemon_count:state.owned.length,wins:state.wins,best_streak:state.best})
const unique = (items:number[])=>[...new Set(items)]
const validateBases = (values:unknown,count:number)=>Array.isArray(values)&&values.length===count&&values.every(i=>Number.isInteger(i)&&BASES.includes(i))&&unique(values).length===count
export function upgradePokeState(current:PokeState):PokeState{
  // Battle events are immutable snapshots; settlement changes only round metadata.
  const state=structuredClone({...current,round:null}) as PokeState
  if(current.round){const {events,...metadata}=current.round;state.round={...structuredClone(metadata),events}}
  state.squads=Array.from({length:3},(_,index)=>[...(state.squads?.[index]??[])])
  state.injuries={...state.injuries}
  state.levels={...state.levels}
  for(const [index,value] of Object.entries(state.levels))if(!Number.isSafeInteger(value)||value<1)state.levels[index]=1
  const snorlax=POKEMON.find(p=>p.dex===143)!.index,munchlax=POKEMON.find(p=>p.dex===446)!.index
  const babyBases:Record<string,number>={...raw.babyBases,[snorlax]:munchlax}
  const baseForm=(index:number)=>babyBases[index]??index
  for(const [parent,baby] of Object.entries(babyBases)){
    if(state.owned.includes(Number(parent))){
      state.seen=unique([...state.seen,Number(parent),baby])
    }
    if(state.owned.includes(Number(parent))||state.owned.includes(baby))state.levels[baby]=Math.max(state.levels[baby]??1,state.levels[parent]??1)
    const injury=state.injuries[parent],babyInjury=state.injuries[baby]
    if(injury&&(state.owned.includes(Number(parent))||state.owned.includes(baby))&&(!babyInjury||(injury.healingAt??0)>(babyInjury.healingAt??0)))state.injuries[baby]={...injury,hp:Math.min(POKEMON[baby].hp,injury.hp/POKEMON[Number(parent)].hp*POKEMON[baby].hp)}
  }
  state.owned=unique(state.owned.map(baseForm))
  for(const index of state.owned)state.levels[index]??=1
  // A prepaid round keeps its original units until settlement is complete.
  if(!state.round){
    state.team=unique(state.team.map(baseForm))
    state.slots=state.slots.map(baseForm)
    state.squads=state.squads.map(team=>unique(team.map(baseForm)))
    if(state.wild!==null&&state.wildEncounter?.base===undefined&&!state.wildEncounter?.fought&&baseForm(state.wild)!==state.wild){
      const before=state.wild;state.wild=baseForm(before)
      if(state.wildEncounter)state.wildEncounter.hp=Math.ceil(state.wildEncounter.hp/POKEMON[before].hp*POKEMON[state.wild].hp)
    }
  }
  return state
}
export function captureChance(index:number,ball:string,hpRatio=1,mood?:'angry'|'happy'){
  if(isDigimon(index)||isTailedBeast(index))return 0
  const moodMultiplier=mood==='angry'?.75:mood==='happy'?1.25:1
  const lineage=captureLineage(index)
  if(!lineage)return 0
  if(LEGENDS.includes(index)){
    const maximum=captureRarity(index)==='传说'?.1:.2
    const chance=Math.min(maximum,.01+(maximum-.01)*(1-Math.max(0,Math.min(1,hpRatio)))/.9)
    return ball==='master-ball'?Math.min(maximum,Math.max(.01,chance*moodMultiplier)):0
  }
  if(ball==='master-ball')return 0
  const multiplier=({'poke-ball':1,'great-ball':1.5,'ultra-ball':2} as Record<string,number>)[ball]
  if(!multiplier)return 0
  const rate=captureValue(index),stage=Math.pow(.8,lineage.stage)
  const chance=Math.min(.9,Math.max(.01,Math.min(.55,rate/255*.55))*stage*multiplier*(1+2*(1-Math.max(0,Math.min(1,hpRatio)))))
  return Math.min(.9,chance*moodMultiplier)
}
export function damageMultiplier(type:string,target:number){
  const defenses=[...new Set(TYPES[POKEMON[target].dex]??[POKEMON[target].type])]
  const matchup=defenses.reduce((value,defense)=>value*(TYPE_MATCHUPS[type]?.[defense]??1),1)
  // Retain the arena's softer single weakness; double weaknesses double it.
  if(matchup===0)return 0
  if(matchup>1)return 1.5*(matchup/2)
  if(matchup<1)return .75*(matchup/.5)
  return 1
}
export function matchupHint(index:number,opponent:number){
  const attack=damageMultiplier(POKEMON[index].type,opponent),defense=damageMultiplier(POKEMON[opponent].type,index)
  if(attack===0)return{kind:'weak',symbol:'×',text:'无效'}
  if(attack>1&&defense>1)return{kind:'mixed',symbol:'↑↓',text:'互相克制'}
  if(attack>1)return{kind:'strong',symbol:'↑',text:'克制'}
  if(defense>1)return{kind:'weak',symbol:'↓',text:'被克制'}
  if(attack<1)return{kind:'weak',symbol:'▽',text:'被抵抗'}
  return{kind:'even',symbol:'=',text:'均势'}
}
export function evolutionLevel(index:number){
  const digimon=DIGIMON[POKEMON[index].dex]
  if(digimon)return digimon.evolutionLevel
  const forms=evolutionForms(index)
  if(!forms.length)return 0
  if(forms.some(next=>EVOLUTIONS[next]))return 16
  return Object.keys(EVOLUTIONS).some(parent=>evolutionForms(Number(parent)).includes(index))?36:20
}
// Ranking portraits show the form unlocked by level without changing battle rules.
export function levelRankingForm(base:number,level:number,seen:number[]=[]){
  let index=base
  for(let stage=0;stage<3;stage++){
    if(!EVOLUTIONS[index]||level<evolutionLevel(index))break
    const forms=evolutionForms(index)
    index=[...seen].reverse().find(i=>forms.includes(i))??forms[0]
  }
  return index
}
export function evolutionHint(index:number,mon?:Unit,level=1){
  if((mon?.base??index)===58)return index===58?'接触变身':`${mon?.attacks??0}/3 攻击后还原`
  const evolution=EVOLUTIONS[index],required=evolutionLevel(index)
  if(!evolution)return '最终形态'
  if((mon?.level??level)<required)return `Lv.${required} 解锁进化`
  return `${Math.min(evolution[1],Math.max(0,(mon?.hits??0)-(mon?.offset??0)))}/${evolution[1]} 命中进化`
}
function awardDueLevels(state:PokeState,now:number){
  const round=state.round
  if(!round)return
  round.levelledBouts??=[]
  round.events.forEach((event,index)=>{
    if(event.kind!=='bout'||now<round.startedAt+event.t*1000||round.levelledBouts!.includes(index))return
    if(event.won){const base=round.events[0].units[0][event.ally].base;state.levels[base]=(state.levels[base]??1)+1}
    round.levelledBouts!.push(index)
  })
}
export const BATTLE_TIME_SCALE=1.2
export function seededRandom(seed:number){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
// Every new match starts from the selected base form with fresh evolution hit counters.
const unit = (index:number,level=1,hp=POKEMON[index].hp):Unit=>({index,base:index,level,hp:Math.max(0,Math.min(POKEMON[index].hp,hp)),hits:0,offset:0,attacks:0,energy:0})
export function planBattle(team:number[],bets:number[],now:number,id:string,random:()=>number,eevee=-1,levels:Record<string,number>={},wildOpponent?:number,playerOpponent?:{team:number[];levels:Record<string,number>;hp?:Record<string,number>}):BattlePlan{
  const pool=wildOpponent!==undefined||playerOpponent?BASES.filter(index=>!isTailedBeast(index)):[...BASES], foes:number[]=[]
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
  for(const index of pool){if(LEGENDS.includes(index)&&foes.some(i=>LEGENDS.includes(i)))continue;foes.push(index);if(foes.length===3)break}
  if(wildOpponent!==undefined){foes.splice(0,foes.length,wildOpponent)}
  if(playerOpponent)foes.splice(0,foes.length,...playerOpponent.team)
  const units=[team.map(index=>unit(index,levels[index]??1)),foes.map((index,slot)=>unit(index,playerOpponent?playerOpponent.levels[index]??1:levels[team[slot]]??1,playerOpponent?.hp?.[index]))],events:BattleEvent[]=[],firstResults:(boolean|null)[]=[null,null,null]
  let ally=0,enemy=0,t=0,payout=0
  const firstAppearance=new Map<Unit,number>()
  const openingDelay=(mon:Unit)=>{
    if(LEGENDS.includes(mon.base)||mon.base===58||captureLineage(mon.base)?.stage!==0||evolutionForms(mon.base).length)return 1
    const elapsed=t-(firstAppearance.get(mon)??t)
    return 1+.25*Math.max(0,1-elapsed/7)
  }
  const alive=(side:number)=>units[side].some(mon=>mon.hp>0)
  const emit=(kind:BattleEvent['kind'],extra:Partial<BattleEvent>={})=>events.push({t:Math.round(t*100)/100,kind,ally,enemy,units:structuredClone(units),...extra})
  const changeForm=(mon:Unit,index:number,ratio=false)=>{const before=POKEMON[mon.index];mon.hp=ratio?mon.hp/before.hp*POKEMON[index].hp:mon.hp+POKEMON[index].hp-before.hp;mon.index=index}
  const deploy=()=>{
    for(const mon of [units[0][ally],units[1][enemy]]){
      if(!firstAppearance.has(mon))firstAppearance.set(mon,t)
      if(mon.base===58&&mon.index!==58){changeForm(mon,58,true);mon.attacks=0}
    }
    emit('deploy')
  }
  const openingTimers=(minimum:number,spread:number)=>[units[0][ally],units[1][enemy]].map(mon=>t+(minimum+random()*spread)*openingDelay(mon))
  deploy()
  let next=openingTimers(.65,.65),melee=openingTimers(2.2,1),transform=[1.4,1.4]
  type Shot={side:number;skill:string;melee:boolean;power:number;critical:boolean;hit:boolean;ready:number}
  let shots:(Shot|null)[]=[null,null]
  const canChangeForm=(side:number)=>wildOpponent===undefined||side===0
  const allyEvolutionLimit=wildOpponent===undefined?Infinity:captureEvolutionStageLimit(wildOpponent)
  const afterAttack=(mon:Unit,side:number,hit:boolean)=>{
      if(!canChangeForm(side))return
      if(mon.base===58&&mon.index!==58){mon.attacks++;if(mon.attacks>=3){changeForm(mon,58,true);transform[side]=t+.8;emit('evolve',{side})}}
      else if(mon.base!==58&&hit&&EVOLUTIONS[mon.index]&&(wildOpponent===undefined||side!==0||(captureLineage(mon.index)?.stage??0)<allyEvolutionLimit)&&(mon.level??1)>=evolutionLevel(mon.index)&&mon.hits-mon.offset>=EVOLUTIONS[mon.index][1]){const before=mon.index,forms=evolutionForms(before);changeForm(mon,before===6&&side===0&&forms.includes(eevee)?eevee:forms.length>1?forms[Math.floor(random()*forms.length)]:forms[0]);if(before===57||DIGIMON[POKEMON[before].dex])mon.offset=mon.hits;emit('evolve',{side})}
  }
  const strike=(shot:Shot,clash=false,power=shot.power)=>{
    const side=shot.side,mon=units[side][side===0?ally:enemy],target=units[1-side][side===0?enemy:ally]
    if(mon.hp<=0||target.hp<=0)return
    if(shot.hit){target.hp=Math.max(0,target.hp-power);mon.hits++}
    emit(shot.hit?'hit':'miss',{side,skill:shot.skill,critical:shot.critical,clash,melee:shot.melee})
    afterAttack(mon,side,shot.hit)
  }
  while(alive(0)&&alive(1)&&t<300){
    t+=.1
    for(const side of [0,1]){
      const mon=units[side][side===0?ally:enemy],target=units[1-side][side===0?enemy:ally]
      if(mon.hp<=0||target.hp<=0||shots[side])continue
      if(canChangeForm(side)&&mon.base===58&&mon.index===58&&t>=transform[side]){let index=58;while(index===58)index=Math.floor(random()*POKEMON.length);changeForm(mon,index,true);mon.attacks=0;emit('evolve',{side})}
      const close=t>=melee[side]&&random()<.55
      if(t<next[side]&&!close)continue
      const data=POKEMON[mon.index],skill=close?data.melee:mon.energy>=2?data.skill:'攻击',charged=!close&&mon.energy>=2
      const delay=openingDelay(mon)
      if(close)melee[side]=t+3.3*Math.sqrt(data.interval)*(.8+random()*.4)*delay
      else{next[side]=t+data.interval*1.3*(.75+random()*.5)*delay+(charged?.55:0);mon.energy=charged?0:mon.energy+1}
      const critical=random()<.12,hit=random()>(close?.12:.2)
      const power=Math.max(1,Math.floor(data.attack*.48*(critical?1.5:1)*(close?1.3:charged?1.85:.8)*(close?1:damageMultiplier(charged?data.type:'一般',target.index))*(.86+random()*.28)))
      const shot={side,skill,melee:close,power,critical,hit,ready:t+.28+random()*.32+(charged?.25:0)}
      if(close)strike(shot)
      else{shots[side]=shot;emit('cast',{side,skill})}
    }
    if(units[0][ally].hp<=0||units[1][enemy].hp<=0)shots=[null,null]
    if(shots[0]&&shots[1]){
      if(t>=Math.max(shots[0].ready,shots[1].ready)){
        const pair=[shots[0],shots[1]],winner=pair[0].power===pair[1].power?-1:pair[0].power>pair[1].power?0:1
        emit('clash',{powers:pair.map(s=>s.power),skills:pair.map(s=>s.skill),winner})
        if(winner>=0){const shot=pair[winner];strike({...shot,hit:true},true,Math.max(1,shot.power-Math.floor(pair[1-winner].power*.65)));afterAttack(units[1-winner][winner===0?enemy:ally],1-winner,false)}
        else for(const shot of pair)afterAttack(units[shot.side][shot.side===0?ally:enemy],shot.side,false)
        shots=[null,null]
      }
    }else for(const side of [0,1]){const shot=shots[side];if(shot&&t>=shot.ready){shots[side]=null;strike(shot)}}
    if(units[0][ally].hp<=0||units[1][enemy].hp<=0){
      const won=units[0][ally].hp>0
      if(firstResults[ally]===null){firstResults[ally]=won;if(won)payout+=bets[ally]*2}
      const winner=won?units[0][ally]:units[1][enemy]
      if(wildOpponent===undefined){winner.hp=Math.min(POKEMON[winner.index].hp,winner.hp+20);winner.level=(winner.level??1)+1}
      shots=[null,null];emit('bout',{won});t+=3
      if(!alive(0)||!alive(1))break
      const living=(side:number,slot:number)=>{for(let step=1;step<=units[side].length;step++){const i=(slot+step)%units[side].length;if(units[side][i].hp>0)return i}return slot}
      ally=living(0,ally);enemy=living(1,enemy);deploy()
      next=openingTimers(.5,.7);melee=openingTimers(1.1,.6);transform=[t+1.4,t+1.4]
    }
  }
  if(alive(0)&&alive(1)){const side=units[0].reduce((sum,m)=>sum+m.hp,0)>units[1].reduce((sum,m)=>sum+m.hp,0)?1:0;for(const mon of units[side])mon.hp=0}
  const won=alive(0);emit('finish',{won})
  return{id,startedAt:now,duration:Math.ceil(t*1000*BATTLE_TIME_SCALE),events:events.map(event=>({...event,t:Math.round(event.t*BATTLE_TIME_SCALE*100)/100})),won,payout,firstResults,stakes:[...bets],paidSlots:[],levelledBouts:[]}
}
export function applyPokeInput(current:PokeState,input:PokeInput,now:number,random= Math.random,id='preview-round'):{state:PokeState;delta:number}{
  let state=upgradePokeState(current);let delta=0
  if(!input||typeof input.action!=='string')throw new Error('游戏操作无效')
  if(input.action==='claim'){
    const previous=state.initial.length,needed=STARTER_PICK_COUNT-previous
    if(previous!==0&&previous!==3)throw new Error('初始伙伴已经领取，不能重选')
    if(state.round)throw new Error('请先完成本场对战')
    if(!validateBases(input.indices,needed)||!input.indices!.every(i=>STARTERS.includes(i)&&!state.initial.includes(i)))throw new Error(`请选择 ${needed} 只不同的御三家，已领取的初始伙伴不能重选`)
    state.initial=[...state.initial,...input.indices!]
    state.owned=unique([...state.owned,...input.indices!])
    state.seen=unique([...state.seen,...input.indices!])
    state.squads=[0,1,2].map(slot=>state.squads?.[slot]?.length?state.squads[slot]:state.initial.slice(slot*3,slot*3+3))
    if(!previous){state.team=[...state.squads[0]];state.slots=[...state.initial]}
    state.message=previous?'初始伙伴已补领。':'初始伙伴已领取。'
    return{state,delta}
  }
  if(!state.initial.length)throw new Error('请先领取初始伙伴')
  if(state.round&&!['finish','settle'].includes(input.action))throw new Error('对战正在进行，请完成本场对战')
  if(input.action==='save-team'){
    const slot=input.slot??-1
    if(!Number.isInteger(slot)||slot<0||slot>2)throw new Error('队伍位置无效')
    const team=input.indices??state.team
    if(!validateBases(team,3)||!team.every(index=>state.owned.includes(index)))throw new Error('请选择三只已拥有的宠物保存队伍')
    if(team.filter(index=>LEGENDS.includes(index)).length>1)throw new Error('每队最多选择一只神兽')
    state.squads![slot]=[...team];state.message='队伍'+(slot+1)+'已保存。'
  }else if(input.action==='capture-fight'){
    if(state.wild===null)throw new Error('当前没有野生宠物')
    const battles=captureBattleCount(state),fighters=state.wildEncounter?.fighters??[]
    if(battles>=3)throw new Error('本次捕捉最多派出三只宠物')
    const index=input.indices?.[0]
    if(index===undefined||!state.owned.includes(index)||!BASES.includes(index)||pokeHealth(state,index,now)<POKEMON[index].hp)throw new Error('请选择一只健康的已拥有宠物')
    if(fighters.includes(index))throw new Error('这只宠物已经出战，请选择另一只')
    const level=state.levels[index]??1,base=captureLineage(state.wild)?.base??state.wild
    const hp=state.wildEncounter?.hp??POKEMON[state.wild].hp
    if(hp<=0)throw new Error('野生宠物已经倒下')
    state.wildEncounter={...state.wildEncounter,hp,fought:true,base,level,battles:battles+1,fighters:[...fighters,index]}
    state.round=planBattle([index],[0],now,id,random,-1,state.levels,state.wild,{team:[state.wild],levels:{[state.wild]:level},hp:{[state.wild]:hp}});state.round.capture=true
    state.message='伙伴出战了！'
  }else if(input.action==='team'){
    if(!Array.isArray(input.indices)||input.indices.length>3||unique(input.indices).length!==input.indices.length||!input.indices.every(i=>state.owned.includes(i)&&BASES.includes(i)))throw new Error('只能使用已拥有的初始形态')
    if(input.indices.filter(i=>LEGENDS.includes(i)).length>1)throw new Error('每队最多选择一只神兽')
    state.team=[...input.indices]
  }else if(input.action==='slots'){
    if(!Array.isArray(input.indices)||input.indices.length!==9||!input.indices.every(i=>i===-1||(BASES.includes(i)&&state.owned.includes(i)))||unique(input.indices.filter(i=>i>=0)).length!==input.indices.filter(i=>i>=0).length)throw new Error('九格只能配置已拥有且不重复的宠物')
    state.slots=[...input.indices]
  }else if(input.action==='buy'){
    const ball=BALLS.find(b=>b.id===input.ball),quantity=input.quantity??0
    if(!ball?.purchasable||![1,5,10].includes(quantity))throw new Error('此宠物球无法购买')
    delta=-ball.price*quantity;state.balls[ball.id]=(state.balls[ball.id]??0)+quantity;state.message=`购买成功：${ball.name} ×${quantity}`
  }else if(input.action==='start'){
    if(state.wild!==null)throw new Error('请先完成捕捉或离开本次捕捉')
    if(!validateBases(state.team,3)||!state.team.every(i=>state.owned.includes(i)))throw new Error('请选择三只已拥有的宠物出战')
    if(!Array.isArray(input.bets)||input.bets.length!==3||!input.bets.every(b=>Number.isInteger(b)&&b>=0&&b<=100))throw new Error('每只宠物押币范围为0—100')
    if(state.team.some(index=>pokeHealth(state,index,now)<POKEMON[index].hp))throw new Error('受伤宠物不能出战，请在图鉴疗伤或更换队伍')
    delta=-input.bets.reduce((a,b)=>a+b,0)
    state.round=planBattle(state.team,input.bets,now,id,random,-1,state.levels)
    state.message='对战开始，每只宠物首次出战结算一次。'
  }else if(input.action==='settle'){
    const slot=input.slot??-1
    if(!state.round||input.roundId!==state.round.id||!Number.isInteger(slot)||slot<0||slot>2)throw new Error('结算编号无效')
    const event=state.round.events.find(e=>e.kind==='bout'&&e.ally===slot)
    if(!event||now<state.round.startedAt+event.t*1000)throw new Error('此宠物首次出战尚未结束')
    if(state.round.capture){state.round.levelledBouts=state.round.events.flatMap((event,index)=>event.kind==='bout'&&event.t*1000<=now-state.round!.startedAt?[index]:[]);return{state,delta}}
    awardDueLevels(state,now)
    state.round.paidSlots??=[]
    if(!state.round.paidSlots.includes(slot)){if(state.round.firstResults[slot]&&state.round.stakes)delta=state.round.stakes[slot]*2;state.round.paidSlots.push(slot)}
  }else if(input.action==='finish'){
    if(!state.round||input.roundId!==state.round.id)throw new Error('对战编号无效')
    if(now<state.round.startedAt+state.round.duration)throw new Error('对战尚未结束')
    if(state.round.capture){
      const final=state.round.events.at(-1)!.units
      const wild=final[1][0],base=state.wildEncounter?.base??wild.base,level=state.wildEncounter?.level??state.round.events[0].units[1][0].level??1
      const form=base===58?base:wild.index
      const hp=Math.max(0,Math.ceil(form===wild.index?wild.hp:wild.hp/POKEMON[wild.index].hp*POKEMON[form].hp))
      if(final[0][0].hp<=0){state.injuries![final[0][0].base]={hp:0,healingAt:now};state.team=state.team.filter(index=>index!==final[0][0].base)}
      for(const event of state.round.events)for(const side of event.units)for(const mon of side)state.seen.push(mon.index)
      state.seen=unique(state.seen);state.wild=form
      state.wildEncounter={...state.wildEncounter,hp,fought:true,base,level};state.round=null
      if(hp<=0){state.wild=null;state.message='野生宠物被击败，本次捕捉结束。'}else state.message='我方落败，野生宠物剩余 '+hp+' 血，可以继续投球捕捉。'
      return{state,delta}
    }
    awardDueLevels(state,now)
    delta=state.round.payout-(state.round.paidSlots??[]).reduce((sum,slot)=>sum+(state.round!.firstResults[slot]?(state.round!.stakes?.[slot]??0)*2:0),0)
    {
      const final=state.round.events.at(-1)?.units[0]??[]
      for(const mon of final)if(mon.hp<=0)state.injuries![mon.base]={hp:0,healingAt:now}
      state.team=state.team.filter(index=>pokeHealth(state,index,now)>=POKEMON[index].hp)
    }
    for(const event of state.round.events)for(const side of event.units)for(const mon of side)state.seen.push(mon.index)
    if(state.round.won){state.wins++;state.streak++;state.best=Math.max(state.best,state.streak);if(state.streak%3===0){state.wild=rollWildEncounter(random);state.wildEncounter={hp:POKEMON[state.wild].hp,fought:false,base:captureLineage(state.wild)!.base,level:1,failedThrows:0};state.seen.push(state.wild)}}else state.streak=0
    state.message=state.round.won?'挑战成功！':'本次挑战落败，连胜已重置。';state.round=null;state.seen=unique(state.seen);state=upgradePokeState(state)
  }else if(input.action==='throw'){
    if(state.wild===null)throw new Error('当前没有野生宠物')
    if(isTailedBeast(state.wild))throw new Error('尾兽不可捕捉')
    if(isDigimon(state.wild))throw new Error('数码宝贝不可捕捉')
    const ball=input.ball??'';if(!BALLS.some(b=>b.id===ball))throw new Error('宠物球无效')
    if(LEGENDS.includes(state.wild)&&ball!=='master-ball')throw new Error('神兽只能使用大师球')
    if(ball==='master-ball'&&!LEGENDS.includes(state.wild))throw new Error('大师球只能捕捉神兽或传说宠物')
    if(!(state.balls[ball]>0))throw new Error('宠物球库存不足')
    state.balls[ball]--;state.seen=unique([...state.seen,state.wild])
    const encounter=state.wildEncounter??{hp:POKEMON[state.wild].hp,fought:false}
    if(random()<captureChance(state.wild,ball,encounter.hp/POKEMON[state.wild].hp,encounter.mood)){
      const base=captureLineage(state.wild)?.base
      if(base===undefined)throw new Error('野生宠物进化记录无效')
      const level=state.wildEncounter?.level??1
      state.owned=unique([...state.owned,base]);state.levels[base]=Math.max(state.levels[base]??1,level)
      state.seen=unique([...state.seen,base,state.wild])
      state.message=`捕捉成功！${POKEMON[state.wild].name} Lv.${level}已加入收藏。${base!==state.wild?'对战时从'+POKEMON[base].name+'开始进化。':''}`;state.wild=null;state.wildEncounter=undefined
    }else{
      const failedThrows=(encounter.failedThrows??0)+1
      state.wildEncounter={...encounter,failedThrows}
      if(random()<.2){state.message=`${POKEMON[state.wild].name}挣脱了宠物球，转身逃走了！`;state.wild=null;state.wildEncounter=undefined}
      else{state.wildEncounter.mood=random()<.5?'angry':'happy';state.message=state.wildEncounter.mood==='angry'?`${POKEMON[state.wild].name}挣脱了！它很生气，正盯着你。`:`${POKEMON[state.wild].name}挣脱了！它看起来很高兴，还想陪你玩。`}
    }
  }else if(input.action==='leave'){state.wild=null;state.message='已离开本次捕捉。'}
  else if(input.action==='eevee'){if(![-1,20,21,22,23,24,25,26,27].includes(input.form??-2))throw new Error('伊布进化分支无效');state.eevee=-1}
  else throw new Error('未知的游戏操作')
  return{state,delta}
}

export function pokeHealth(state:PokeState,index:number,now=Date.now()){
 const injury=state.injuries?.[index],max=POKEMON[index].hp
 return injury?Math.min(max,injury.hp+(injury.healingAt===null?0:Math.max(0,Math.floor((now-injury.healingAt)/1000)))):max
}
