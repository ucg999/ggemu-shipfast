import { allowGuestRound, consumeGuestRound } from '#/lib/coin-guest-trial'
import { GAME_RANKINGS_ENABLED } from '#/lib/game-rankings'
import { MemberGameGate } from '#/components/member-game-gate'
import { BONUS_RANK_NAMES, type BonusRankEvent } from '#/lib/coin-bonus-ranking'
import { BONUS_NAMES, chooseBonusKind, makeBonusPlan, bonusPayout } from '#/lib/coin-bonus'
import type { BonusKind, BonusPlan } from '#/lib/coin-bonus'
import { playBonusSound, prepareBonusAudio, disposeBonusAudio } from '#/lib/coin-bonus-audio'
import { Link, createFileRoute } from '@tanstack/react-router'
import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useMemberGameplayRunning } from '#/components/member-playtime-tracker'
import type { CSSProperties } from 'react'

import { HomeCoinBag, useGlobalCoinBalance } from '#/components/home/coin-rewards'
import { CoinMachineWelcome } from '#/components/coin-machine-welcome'
import { CoinChallengeCommunity, type RankableCoinWin } from '#/components/coin-challenge-community'
import { PokerWinFireworks as CoinWinFireworks } from '#/components/poker-win-fireworks'
import { SiteLayout } from '#/components/site-layout'
import type { Locale } from '#/lib/ggemu'
import { addCoinBalance as persistedAddCoinBalance, getCoinRank, readCoinBalance as persistedReadCoinBalance, spendCoinBalance as persistedSpendCoinBalance } from '#/lib/coin-wallet'
import { createSpinAudioClock } from '#/lib/spin-audio-clock'
import { normalizeLocale } from '#/lib/i18n'
import { getLocalizedSeoLinks, getSeoOrigin } from '#/lib/seo'
import { useRequiredMemberAccess } from '#/lib/member-client'
import { useCoinJackpot } from '#/lib/use-coin-jackpot'
import { createCoinLightStore } from '#/lib/coin-light-store'
import { createBufferedWriter } from '#/lib/buffered-writer'
import { chooseJackpotRound, COIN_COMPARE_WIN_CHANCE, type JackpotCompareRound } from '#/lib/coin-jackpot-rules'

const COIN_CHALLENGE_STORAGE_KEY = 'retro-games-coin-challenge-machine'
const COIN_CHALLENGE_RTP_STORAGE_KEY = 'retro-games-coin-challenge-rtp-ledger'
const BAR_50_LIGHT_INDEX = 2
const BAR_100_LIGHT_INDEX = 3
const BAR_25_LIGHT_INDEX = 4
const PENALTY_LIGHT_INDEX = 9
const LUCKY_LIGHT_INDEX = 21
const CHALLENGE_OPTION_COUNT = 8
const MAIN_SPIN_DURATION_MS = 5000
const MAX_MACHINE_CREDITS = 99_999
const BOTTOM_OPTION_ORDER = [7, 6, 5, 4, 3, 2, 1, 0] as const
const MOBILE_BET_SHIFT_CLASSES = [
  '-translate-x-[30%]', '-translate-x-[20%]', '-translate-x-[12%]', '-translate-x-[6%]',
  'translate-x-[6%]', 'translate-x-[12%]', 'translate-x-[20%]', 'translate-x-[30%]',
] as const
const DESKTOP_BET_SHIFT_CLASSES = [
  'sm:translate-x-[30%]', 'sm:translate-x-[20%]', 'sm:translate-x-[12%]', 'sm:translate-x-[6%]',
  'sm:-translate-x-[6%]', 'sm:-translate-x-[12%]', 'sm:-translate-x-[20%]', 'sm:-translate-x-[30%]',
] as const
const OPTION_PAYOUT_MULTIPLIERS = [5, 10, 10, 10, 20, 20, 20, 100] as const

const TRACK_LIGHTS = createTrackLights()
const DEMO_TRACK_LIGHTS = TRACK_LIGHTS.map((light, index) => index === 23 ? { ...light, option: 3 } : light)
const LEFT_COMPARE_LIGHTS = TRACK_LIGHTS
  .map((light, index) => ({ light, index }))
  .filter(({ light }) => Math.abs(light.x - 21.7) < 0.1)
  .map(({ index }) => index)
const RIGHT_COMPARE_LIGHTS = TRACK_LIGHTS
  .map((light, index) => ({ light, index }))
  .filter(({ light }) => Math.abs(light.x - 78.27) < 0.1)
  .map(({ index }) => index)

type CoinChallengeState = {
  bets: Array<number>
  bonusWin: number
  credits: number
}

type CoinChallengeExitState = {
  collectibleWin: number
  gameMode: 'normal' | 'gold' | 'ghost'
}

type CoinChallengeSearch = {
  embed?: '1'
  demo?: '1'
}

type SharedCoinRound = {
  token: string
  startsAt: number
  target: number
  awardMemberId?: string | null
  awardAmount?: number
  round?: number
  jackpot?: number
}

export const Route = createFileRoute('/$locale/coin-challenge')({
  validateSearch: (search: Record<string, unknown>): CoinChallengeSearch => ({
    demo: import.meta.env.DEV && (search.demo === '1' || search.demo === 1) ? '1' : undefined,
    embed: search.embed === '1' || search.embed === 1 ? ('1' as const) : undefined,
  }),
  loader: () => getSeoOrigin(),
  head: ({ loaderData, params }) => {
    const locale = normalizeLocale(params.locale)
    const title = getCoinChallengeTitle(locale)

    return {
      links: loaderData
        ? getLocalizedSeoLinks({
            locale,
            origin: loaderData,
            path: '/coin-challenge',
          })
        : undefined,
      meta: [
        { title: `${title}｜怀旧游戏厅` },
        {
          name: 'description',
          content: getCoinChallengeDescription(locale),
        },
      ],
    }
  },
  component: () => <MemberGameGate locale={Route.useParams().locale} name="游戏币娱乐游戏"><CoinChallengePage/></MemberGameGate>,
})

function chooseModeTarget(mode:'gold'|'ghost',completedRounds:number,_suggestedTarget:number,bets:number[],random=Math.random) {
  return chooseJackpotRound(bets,mode,completedRounds,random).target
}

function createSharedRandom(token: string) {
  let seed = 2166136261
  for (const character of token) {
    seed ^= character.charCodeAt(0)
    seed = Math.imul(seed, 16777619)
  }
  return () => {
    seed += 0x6D2B79F5
    let value = seed
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function ModeBackground({ active, src }: { active: boolean; src: string }) {
  const [requested, setRequested] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (active) setRequested(true)
  }, [active])

  // Keep a visited background mounted for fade-out and subsequent mode entries.
  // Unvisited modes never receive an image src or make a network request.
  if (!requested) return null

  return (
    <img
      alt=""
      aria-hidden="true"
      draggable={false}
      src={src}
      onLoad={() => setLoaded(true)}
      onError={() => setLoaded(false)}
      className={`pointer-events-none absolute inset-0 h-full w-full object-contain transition-opacity duration-1000 ease-in-out motion-reduce:transition-none ${active && loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  )
}

function CoinChallengePage() {
  const { locale } = Route.useParams()
  const { embed, demo } = Route.useSearch()
  const localDemo = import.meta.env.DEV && demo === '1'
  const trackLights = DEMO_TRACK_LIGHTS
  const demoMachine = useRef<CoinChallengeState>({ ...createEmptyChallengeState(), credits: 1000 })
  const demoExit = useRef<CoinChallengeExitState>({ collectibleWin: 0, gameMode: 'normal' })
  const demoLedger = useRef<CoinChallengeRtpLedger>({ paid: 0, wagered: 0 })
  const [machineWriter] = useState(() => createBufferedWriter<CoinChallengeState>(value => {
    if (localDemo) demoMachine.current = value
    else persistedSaveCoinChallengeState(value)
  }, 200))
  const readCoinBalance = () => localDemo ? 1000 : persistedReadCoinBalance()
  const spendCoinBalance = (amount: number) => localDemo || persistedSpendCoinBalance(amount)
  const addCoinBalance = (amount: number) => { if (!localDemo) persistedAddCoinBalance(amount) }
  const readCoinChallengeState = () => localDemo ? demoMachine.current : persistedReadCoinChallengeState()
  const saveCoinChallengeState = (value: CoinChallengeState) => { machineWriter.cancel(); if (localDemo) demoMachine.current = value; else persistedSaveCoinChallengeState(value) }
  const readCoinChallengeExitState = () => localDemo ? demoExit.current : persistedReadCoinChallengeExitState()
  const saveCoinChallengeExitState = (value: CoinChallengeExitState) => { if (localDemo) demoExit.current = value; else persistedSaveCoinChallengeExitState(value) }
  const readRtpLedger = () => localDemo ? demoLedger.current : persistedReadRtpLedger()
  const saveRtpLedger = (value: CoinChallengeRtpLedger) => { if (localDemo) demoLedger.current = value; else persistedSaveRtpLedger(value) }

  const lang = normalizeLocale(locale)
  const title = getCoinChallengeTitle(lang)
  const copy = getCoinChallengeCopy(lang)
  const globalCoins = useGlobalCoinBalance()
  const [machine, setMachine] = useState<CoinChallengeState>(() =>
    createEmptyChallengeState(),
  )
  const [lightStore] = useState(createCoinLightStore)
  const setActiveLight = lightStore.setActive
  const [gameMode, setGameMode] = useState<'normal' | 'gold' | 'ghost'>('normal')
  const { member } = useRequiredMemberAccess(false)
  const jackpot = useCoinJackpot(false, member?.id)
  const [celebration, setCelebration] = useState(0)
  useEffect(() => {
    if (jackpot.winVersion > 0) setCelebration(value => value + 1)
  }, [jackpot.winVersion])
  const startRequestPendingRef = useRef(false)
  const jackpotPageActiveRef = useRef(true)
  useEffect(() => {
    jackpotPageActiveRef.current = true
    return () => { jackpotPageActiveRef.current = false }
  }, [])
  const [joinedRoom] = useState(false)
  const [roomPlayers] = useState<Array<{ memberId: string; seat?: number | null; bets: number[] }>>([])
  const [sharedJackpot, setSharedJackpot] = useState(0)
  const [sharedCompetitionRound, setSharedCompetitionRound] = useState(0)
  const [sharedWinnerSeat, setSharedWinnerSeat] = useState<number | null>(null)
  const [sharedAwardRemaining, setSharedAwardRemaining] = useState(0)
  const joinedRoomRef = useRef(false)
  const handledSharedRoundRef = useRef<string | null>(null)
  const launchedSharedRoundRef = useRef<string | null>(null)
  const ensuringSharedRoundRef = useRef(false)
  const pendingSharedLaunchRef = useRef(false)
  const pendingSharedAwardRef = useRef<{ token: string; memberId: string | null; amount: number } | null>(null)
  const sharedStartTimerRef = useRef<number | null>(null)
  const sharedAwardTimerRef = useRef<number | null>(null)
  const sharedRandomRef = useRef<() => number>(Math.random)
  const handleStartRef = useRef<(skipSharedWaiting?: boolean, forcedTarget?: number) => Promise<boolean>>(async () => false)
  const [modeRounds, setModeRounds] = useState(0)
  const bonusHits = useRef({ lucky: 0, gold: 0, ghost: 0, bomb: 0 })
  const [sessionHits, setSessionHits] = useState({ lucky: 0, gold: 0, ghost: 0, bomb: 0 })
  const [bonusEvents, setBonusEvents] = useState<BonusRankEvent[]>([])
  const [bonusMessage, setBonusMessage] = useState('')
  const [testBonus, setTestBonus] = useState<BonusKind>('free')
  const forcedBonus = useRef<BonusKind | null>(null)

  const setLuckyLitLights = lightStore.setLit
  const [bonusResultKind, setBonusResultKind] = useState<BonusKind | null>(null)
  const [winningLight, setWinningLight] = useState<number | null>(null)
  const [specialCellEffect, setSpecialCellEffect] = useState<'lucky' | 'penalty' | 'jackpot' | null>(null)
  const [shouldResetAllBets, setShouldResetAllBets] = useState(false)
  const [isSpinning, setIsSpinning] = useState(false)
  useMemberGameplayRunning(isSpinning)
  useEffect(() => { if (!isSpinning) machineWriter.flush() }, [isSpinning, machineWriter])
  const [autoSpinActive, setAutoSpinActive] = useState(false)
  const [roundWin, setRoundWin] = useState(0)
  const [collectibleWin, setCollectibleWin] = useState(0)
  const [rankableWins, setRankableWins] = useState<Array<RankableCoinWin>>([])
  const [compareMode, setCompareMode] = useState(false)
  const [isWithdrawing, setIsWithdrawing] = useState(false)
  const [poolTransferDisplay, setPoolTransferDisplay] = useState<{
    pending: number
    pool: number
  } | null>(null)
  const [creditTransferDisplay, setCreditTransferDisplay] = useState<{
    credits: number
    pool: number
  } | null>(null)
  const spinClockRef = useRef<ReturnType<typeof createSpinAudioClock> | null>(null)
  const spinTimerRef = useRef<number | null>(null)
  const bonusFlashTimerRef = useRef<number | null>(null)
  const nextRoundWinStopTimerRef = useRef<number | null>(null)
  const transferTimerRef = useRef<number | null>(null)
  const comparePreviewTimerRef = useRef<number | null>(null)
  const creditHoldTimeoutRef = useRef<number | null>(null)
  const creditHoldIntervalRef = useRef<number | null>(null)
  const betHoldTimeoutRef = useRef<number | null>(null)
  const betHoldIntervalRef = useRef<number | null>(null)
  const autoSpinHoldTimeoutRef = useRef<number | null>(null)
  const autoSpinIntervalRef = useRef<number | null>(null)
  const autoSpinHeldRef = useRef(false)
  const autoSpinActiveRef = useRef(false)
  const cancelledAutoPointerRef = useRef<number | null>(null)
  const suppressStartClickRef = useRef(false)
  const shouldResetAllBetsRef = useRef(shouldResetAllBets)
  const rankCreditUnitRef = useRef(20)
  const autoRankRefillEnabledRef = useRef(true)
  const autoRankRefillInProgressRef = useRef(false)
  const betNoteIndexRef = useRef(0)
  const audioContextRef = useRef<AudioContext | null>(null)
  const coinDropAudioRef = useRef<HTMLAudioElement | null>(null)
  const mainSpinAudioRef = useRef<HTMLAudioElement | null>(null)
  const withdrawAudioRef = useRef<HTMLAudioElement | null>(null)
  const winAudioRef = useRef<HTMLAudioElement | null>(null)
  const winAudioAltRef = useRef<HTMLAudioElement | null>(null)
  const bonusWinAudioRef = useRef<HTMLAudioElement | null>(null)
  const winAudioSourceRef = useRef<MediaElementAudioSourceNode | null>(null)
  const winAudioGainRef = useRef<GainNode | null>(null)
  const winAudioAltSourceRef = useRef<MediaElementAudioSourceNode | null>(null)
  const winAudioAltGainRef = useRef<GainNode | null>(null)
  const luckyAudioRef = useRef<HTMLAudioElement | null>(null)
  const penaltyAudioRef = useRef<HTMLAudioElement | null>(null)
  const jackpotAudioRef = useRef<HTMLAudioElement | null>(null)
  const modeEntryAudioRef = useRef<HTMLAudioElement | null>(null)
  const ghostEntryAudioRef = useRef<HTMLAudioElement | null>(null)
  const instantAudiosRef = useRef<HTMLAudioElement[]>([])
  const machineRef = useRef<CoinChallengeState>(createEmptyChallengeState())
  const collectibleWinRef = useRef(0)
  const gameModeRef = useRef(gameMode)
  const storageInitializedRef = useRef(false)
  gameModeRef.current = gameMode
  shouldResetAllBetsRef.current = shouldResetAllBets

  useEffect(() => {
    if (gameMode === 'ghost' && !isSpinning &&
      machine.credits + machine.bonusWin + collectibleWin <= 0) {
      setGameMode('normal')
      setModeRounds(0)
    }
  }, [gameMode, isSpinning, machine.credits, machine.bonusWin, collectibleWin])

  useEffect(() => {
    if (!autoRankRefillEnabledRef.current || autoRankRefillInProgressRef.current || isSpinning || isWithdrawing || compareMode || poolTransferDisplay || creditTransferDisplay) return
    const current = machineRef.current
    const refillAmount = rankCreditUnitRef.current
    if (current.credits !== 0 || current.credits + refillAmount > MAX_MACHINE_CREDITS) return
    if (readCoinBalance() < refillAmount) return

    autoRankRefillInProgressRef.current = true
    if (!spendCoinBalance(refillAmount)) {
      autoRankRefillInProgressRef.current = false
      return
    }

    // Commit both sides of the transfer against the same snapshot. Updating the
    // ref and storage immediately prevents rapid renders from charging the wallet
    // twice while React is still applying the visible credit update.
    const next = {
      ...current,
      credits: current.credits + refillAmount,
    }
    machineRef.current = next
    saveCoinChallengeState(next)
    setMachine(next)
    autoRankRefillInProgressRef.current = false
  }, [compareMode, creditTransferDisplay, isSpinning, isWithdrawing, machine.credits, poolTransferDisplay])

  useEffect(() => {
    const storedMachine = readCoinChallengeState()
    const storedExitState = readCoinChallengeExitState()
    const storedRemaining = storedMachine.credits + storedMachine.bonusWin + storedExitState.collectibleWin
    const storedRefund = storedExitState.gameMode === 'ghost'
      ? Math.floor(storedRemaining / 2)
      : storedRemaining
    if (storedRefund > 0) addCoinBalance(storedRefund)
    let emptyMachine = createEmptyChallengeState()
    const rankCreditUnit = localDemo ? 1000 : getRankCreditUnit(readCoinBalance())
    rankCreditUnitRef.current = rankCreditUnit
    if (spendCoinBalance(rankCreditUnit)) {
      emptyMachine = { ...emptyMachine, credits: rankCreditUnit }
    }
    machineRef.current = emptyMachine
    saveCoinChallengeState(emptyMachine)
    saveCoinChallengeExitState({ collectibleWin: 0, gameMode: 'normal' })
    setMachine(emptyMachine)
    storageInitializedRef.current = true

    const cashOutOnExit = () => {
      machineWriter.flush()
      spinClockRef.current?.stop()
      spinClockRef.current = null
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current)
        spinTimerRef.current = null
      }
      if (bonusFlashTimerRef.current !== null) {
        window.clearTimeout(bonusFlashTimerRef.current)
        bonusFlashTimerRef.current = null
      }
      if (nextRoundWinStopTimerRef.current !== null) {
        window.clearTimeout(nextRoundWinStopTimerRef.current)
        nextRoundWinStopTimerRef.current = null
      }
      if (transferTimerRef.current !== null) {
        window.clearInterval(transferTimerRef.current)
        transferTimerRef.current = null
      }
      if (comparePreviewTimerRef.current !== null) {
        window.clearInterval(comparePreviewTimerRef.current)
        comparePreviewTimerRef.current = null
      }
      if (sharedAwardTimerRef.current !== null) {
        window.clearInterval(sharedAwardTimerRef.current)
        sharedAwardTimerRef.current = null
      }
      stopCreditHold()
      const current = machineRef.current
      const remainingCoins = current.credits + current.bonusWin + collectibleWinRef.current
      const refund = gameModeRef.current === 'ghost'
        ? Math.floor(remainingCoins / 2)
        : remainingCoins
      if (refund > 0) addCoinBalance(refund)
      const resetMachine = createEmptyChallengeState()
      machineRef.current = resetMachine
      collectibleWinRef.current = 0
      saveCoinChallengeState(resetMachine)
      saveCoinChallengeExitState({ collectibleWin: 0, gameMode: 'normal' })
      setMachine(resetMachine)
      setCollectibleWin(0)
      setRoundWin(0)
      setShouldResetAllBets(false)
      setIsSpinning(false)
      setCompareMode(false)
      setPoolTransferDisplay(null)
      setCreditTransferDisplay(null)
      setLuckyLitLights([])
      setBonusResultKind(null)
    }
    window.addEventListener('pagehide', cashOutOnExit)
    const flushWhenHidden = () => { if (document.visibilityState === 'hidden') machineWriter.flush() }
    document.addEventListener('visibilitychange', flushWhenHidden)
    coinDropAudioRef.current = new Audio('/coin-challenge-drop.mp3')
    coinDropAudioRef.current.preload = 'auto'
    mainSpinAudioRef.current = new Audio('/coin-challenge-spin-main.mp3')
    mainSpinAudioRef.current.preload = 'auto'
    mainSpinAudioRef.current.volume = 1
    withdrawAudioRef.current = new Audio('/coin-challenge-withdraw.mp3')
    withdrawAudioRef.current.preload = 'auto'
    winAudioRef.current = new Audio('/coin-challenge-win.mp3')
    winAudioRef.current.preload = 'auto'
    winAudioAltRef.current = new Audio('/coin-challenge-win-alt.mp3')
    winAudioAltRef.current.preload = 'auto'
    bonusWinAudioRef.current = new Audio('/coin-challenge-bonus-win.mp3')
    bonusWinAudioRef.current.preload = 'auto'
    luckyAudioRef.current = new Audio('/coin-challenge-lucky.mp3')
    luckyAudioRef.current.preload = 'auto'
    luckyAudioRef.current.volume = 1
    penaltyAudioRef.current = new Audio('/coin-challenge-penalty.mp3')
    penaltyAudioRef.current.preload = 'auto'
    penaltyAudioRef.current.volume = 1
    jackpotAudioRef.current = new Audio('/coin-challenge-jackpot.mp3')
    jackpotAudioRef.current.preload = 'auto'
    jackpotAudioRef.current.volume = 1
    modeEntryAudioRef.current = new Audio('/coin-challenge-mode-entry.mp3')
    modeEntryAudioRef.current.preload = 'auto'
    ghostEntryAudioRef.current = new Audio('/coin-challenge-ghost-entry.mp3')
    ghostEntryAudioRef.current.preload = 'auto'

    const instantAudios = [
      coinDropAudioRef.current,
      withdrawAudioRef.current,
      winAudioRef.current,
      winAudioAltRef.current,
      bonusWinAudioRef.current,
      luckyAudioRef.current,
      penaltyAudioRef.current,
      jackpotAudioRef.current,
      modeEntryAudioRef.current,
      ghostEntryAudioRef.current,
    ].filter((audio): audio is HTMLAudioElement => Boolean(audio))
    instantAudiosRef.current = instantAudios

    // Mobile browsers may defer both downloading and unlocking audio until the
    // first touch. Load every result sound now, then silently unlock them on the
    // first interaction so reel-result callbacks can play without a late start.
    instantAudios.forEach((audio) => {
      audio.load()
      // Prime the HTTP cache as some mobile engines treat `preload=auto` only
      // as a hint and otherwise wait until the result has already landed.
      void fetch(audio.src, { cache: 'force-cache' }).catch(() => {})
    })
    let resultAudioUnlocked = false
    const unlockResultAudio = () => {
      if (resultAudioUnlocked) return
      resultAudioUnlocked = true
      try {
        const AudioContextClass = window.AudioContext ??
          (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (AudioContextClass) {
          const context = audioContextRef.current ?? new AudioContextClass()
          audioContextRef.current = context
          if (context.state === 'suspended') void context.resume().catch(() => {})
          const source = context.createBufferSource()
          source.buffer = context.createBuffer(1, 1, context.sampleRate)
          source.connect(context.destination)
          source.start()
        }
      } catch {
        // Audio remains optional if a browser declines early initialization.
      }
      window.removeEventListener('pointerdown', unlockResultAudio, true)
      window.removeEventListener('keydown', unlockResultAudio, true)
    }
    window.addEventListener('pointerdown', unlockResultAudio, true)
    window.addEventListener('keydown', unlockResultAudio, true)

    return () => {
      window.removeEventListener('pointerdown', unlockResultAudio, true)
      window.removeEventListener('keydown', unlockResultAudio, true)
      window.removeEventListener('pagehide', cashOutOnExit)
      document.removeEventListener('visibilitychange', flushWhenHidden)
      cashOutOnExit()
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current)
      }
      if (bonusFlashTimerRef.current !== null) {
        window.clearTimeout(bonusFlashTimerRef.current)
      }
      if (nextRoundWinStopTimerRef.current !== null) {
        window.clearTimeout(nextRoundWinStopTimerRef.current)
      }
      if (transferTimerRef.current !== null) {
        window.clearInterval(transferTimerRef.current)
      }
      if (comparePreviewTimerRef.current !== null) {
        window.clearInterval(comparePreviewTimerRef.current)
      }
      window.speechSynthesis?.cancel()
      stopCreditHold()
      stopBetHold()
      if (audioContextRef.current) {
        disposeBonusAudio(audioContextRef.current)
        if (audioContextRef.current.state !== 'closed') void audioContextRef.current.close()
        audioContextRef.current = null
      }
      coinDropAudioRef.current?.pause()
      coinDropAudioRef.current = null
      mainSpinAudioRef.current?.pause()
      mainSpinAudioRef.current = null
      withdrawAudioRef.current?.pause()
      withdrawAudioRef.current = null
      winAudioRef.current?.pause()
      if (winAudioRef.current) winAudioRef.current.onended = null
      winAudioRef.current = null
      winAudioAltRef.current?.pause()
      if (winAudioAltRef.current) winAudioAltRef.current.onended = null
      winAudioAltRef.current = null
      luckyAudioRef.current?.pause()
      luckyAudioRef.current = null
      penaltyAudioRef.current?.pause()
      penaltyAudioRef.current = null
      jackpotAudioRef.current?.pause()
      if (jackpotAudioRef.current) jackpotAudioRef.current.onended = null
      jackpotAudioRef.current = null
      modeEntryAudioRef.current?.pause()
      if (modeEntryAudioRef.current) modeEntryAudioRef.current.onended = null
      modeEntryAudioRef.current = null
      ghostEntryAudioRef.current?.pause()
      if (ghostEntryAudioRef.current) ghostEntryAudioRef.current.onended = null
      ghostEntryAudioRef.current = null
      instantAudiosRef.current = []
    }
  }, [])

  useEffect(() => {
    collectibleWinRef.current = collectibleWin
    if (storageInitializedRef.current) {
      saveCoinChallengeExitState({ collectibleWin, gameMode: gameModeRef.current })
    }
  }, [collectibleWin])

  useEffect(() => {
    if (storageInitializedRef.current) {
      saveCoinChallengeExitState({ collectibleWin: collectibleWinRef.current, gameMode })
    }
  }, [gameMode])

  function updateMachine(
    update: (current: CoinChallengeState) => CoinChallengeState,
    immediate = false,
  ) {
    const next = update(machineRef.current)
    machineRef.current = next
    if (immediate) saveCoinChallengeState(next)
    else machineWriter.queue(next)
    setMachine(next)
  }

  function playTrackTick(emphasized = false) {
    try {
      const AudioContextClass =
        window.AudioContext ??
        (window as typeof window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!AudioContextClass) return
      const context = audioContextRef.current ?? new AudioContextClass()
      audioContextRef.current = context
      if (context.state === 'suspended') void context.resume()

      const now = context.currentTime
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'square'
      oscillator.frequency.setValueAtTime(emphasized ? 760 : 520, now)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(emphasized ? 0.32 : 0.22, now + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (emphasized ? 0.14 : 0.07))
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(now)
      oscillator.stop(now + (emphasized ? 0.15 : 0.08))
    } catch {
      // Audio remains optional when the browser blocks playback.
    }
  }

  function celebrateWin(lightIndex: number) {
    setWinningLight(lightIndex)
    safelyRunAudio(() => {
    const useAlternate = Math.random() < 0.5
    const winAudio = useAlternate ? winAudioAltRef.current : winAudioRef.current
    const sourceRef = useAlternate ? winAudioAltSourceRef : winAudioSourceRef
    const gainRef = useAlternate ? winAudioAltGainRef : winAudioGainRef
    if (winAudio) {
      try {
        const AudioContextClass =
          window.AudioContext ??
          (window as typeof window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        if (AudioContextClass) {
          const context = audioContextRef.current ?? new AudioContextClass()
          audioContextRef.current = context
          if (!sourceRef.current || !gainRef.current) {
            const source = context.createMediaElementSource(winAudio)
            const gain = context.createGain()
            gain.gain.value = 2.8
            source.connect(gain)
            gain.connect(context.destination)
            sourceRef.current = source
            gainRef.current = gain
          }
          if (context.state === 'suspended') void context.resume()
        }
      } catch {
        // Fall back to the media element's normal volume.
      }
      winAudio.volume = 1
      playCompleteAudio(winAudio, () => setWinningLight(null))
    }
    })
  }

  function playCompleteAudio(audio: HTMLAudioElement | null, onEnded?: () => void) {
    if (!audio) return
    // The most recent result always owns the sound channel. Stop any earlier
    // non-running-light sound so mobile devices immediately announce the cell
    // that just landed instead of overlapping or waiting.
    instantAudiosRef.current.forEach((playingAudio) => {
      if (playingAudio === audio || playingAudio.paused) return
      playingAudio.onended = null
      playingAudio.pause()
      try { playingAudio.currentTime = 0 } catch {}
    })
    // Results should sound when the reel actually lands. Re-triggering the same
    // sound starts it immediately instead of making mobile players wait for a
    // queued copy left over from an earlier result.
    audio.onended = onEnded
      ? () => safelyRunAudio(onEnded)
      : null
    try { audio.currentTime = 0 } catch {}
    void audio.play().catch(() => safelyRunAudio(() => onEnded?.()))
  }

  function playBetClick() {
    try {
      const AudioContextClass =
        window.AudioContext ??
        (window as typeof window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!AudioContextClass) return
      const context = audioContextRef.current ?? new AudioContextClass()
      audioContextRef.current = context
      if (context.state === 'suspended') void context.resume()

      const scale = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77]
      const frequency = scale[betNoteIndexRef.current % scale.length]
      betNoteIndexRef.current = (betNoteIndexRef.current + 1) % scale.length
      const now = context.currentTime
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'triangle'
      oscillator.frequency.setValueAtTime(frequency, now)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(0.38, now + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(now)
      oscillator.stop(now + 0.21)
    } catch {
      // Betting remains usable when audio playback is unavailable.
    }
  }

  function playLuckyAudio() {
    const audio = luckyAudioRef.current
    if (!audio) return
    try {
    safelyRunAudio(() => window.speechSynthesis?.cancel())
    playCompleteAudio(audio)
    } catch {
      // Audio must never interrupt round settlement.
    }
  }

  function playPenaltyAudio() {
    const audio = penaltyAudioRef.current
    if (!audio) return
    try {
    safelyRunAudio(() => window.speechSynthesis?.cancel())
    playCompleteAudio(audio)
    } catch {
      // Audio must never interrupt round settlement.
    }
  }

  function playJackpotAudio() {
    const audio = jackpotAudioRef.current
    if (!audio) {
      setSpecialCellEffect(null)
      return
    }
    try {
    safelyRunAudio(() => window.speechSynthesis?.cancel())
    playCompleteAudio(audio, () => setSpecialCellEffect(null))
    } catch {
      setSpecialCellEffect(null)
    }
  }

  function playBonusWinAnnouncement() {
    safelyRunAudio(() => {
      window.speechSynthesis.cancel()
      playCompleteAudio(bonusWinAudioRef.current)
    })
  }

  function handleCollectPrize() {
    if (isSpinning || isWithdrawing || compareMode || poolTransferDisplay || collectibleWin < 1) return
    const amount = collectibleWin
    const startingPool = machine.bonusWin
    const finalPool = Math.min(9999, startingPool + amount)
    const frames = Math.min(60, amount)
    let frame = 0

    updateMachine((current) => ({
      ...current,
      bonusWin: Math.min(9999, current.bonusWin + amount),
    }))
    setPoolTransferDisplay({ pending: amount, pool: startingPool })
    if (transferTimerRef.current !== null) window.clearInterval(transferTimerRef.current)
    transferTimerRef.current = window.setInterval(() => {
      frame += 1
      const progress = Math.min(1, frame / frames)
      setPoolTransferDisplay({
        pending: Math.max(0, Math.round(amount * (1 - progress))),
        pool: Math.round(startingPool + (finalPool - startingPool) * progress),
      })
      if (progress >= 1) {
        if (transferTimerRef.current !== null) window.clearInterval(transferTimerRef.current)
        transferTimerRef.current = null
        setRoundWin(0)
        setCollectibleWin(0)
        window.setTimeout(() => setPoolTransferDisplay(null), 160)
      }
    }, 30)
  }

  function handleInsertCredit() {
    if (creditTransferDisplay) return
    const latestMachine = machineRef.current
    autoRankRefillEnabledRef.current = true
    const creditAmount = 1
    if (latestMachine.credits + creditAmount > MAX_MACHINE_CREDITS || !spendCoinBalance(creditAmount)) {
      stopCreditHold()
      return
    }

    const coinDropAudio = coinDropAudioRef.current
    safelyRunAudio(() => {
    if (coinDropAudio) {
      playCompleteAudio(coinDropAudio)
    }

    })
    updateMachine((current) => ({
      ...current,
      credits: Math.min(MAX_MACHINE_CREDITS, current.credits + creditAmount),
    }), true)
  }

  function stopCreditHold() {
    if (creditHoldTimeoutRef.current !== null) {
      window.clearTimeout(creditHoldTimeoutRef.current)
      creditHoldTimeoutRef.current = null
    }
    if (creditHoldIntervalRef.current !== null) {
      window.clearInterval(creditHoldIntervalRef.current)
      creditHoldIntervalRef.current = null
    }
  }

  function unlockGameAudio() {
    safelyRunAudio(() => {
      const AudioContextClass =
        window.AudioContext ??
        (window as typeof window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (AudioContextClass) {
        const context = audioContextRef.current ?? new AudioContextClass()
        audioContextRef.current = context
        prepareBonusAudio(context)
        if (context.state === 'suspended') void context.resume().catch(() => {})
      }
      if (sharedStartTimerRef.current !== null) {
        window.clearTimeout(sharedStartTimerRef.current)
        sharedStartTimerRef.current = null
      }

      for (const audio of [
        coinDropAudioRef.current,
        withdrawAudioRef.current,
        winAudioRef.current,
        winAudioAltRef.current,
        luckyAudioRef.current,
        penaltyAudioRef.current,
        jackpotAudioRef.current,
        modeEntryAudioRef.current,
        ghostEntryAudioRef.current,
      ]) {
        if (audio?.networkState === HTMLMediaElement.NETWORK_EMPTY) audio.load()
      }
    })
  }

  function handleInsertCreditHundred() {
    stopCreditHold()
    if (isSpinning || isWithdrawing || compareMode || poolTransferDisplay || creditTransferDisplay) return
    const amount = 98
    const latestMachine = machineRef.current
    if (latestMachine.credits + amount > MAX_MACHINE_CREDITS || !spendCoinBalance(amount)) {
      return
    }
    autoRankRefillEnabledRef.current = true
    safelyRunAudio(() => {
      const audio = coinDropAudioRef.current
      if (audio) {
        playCompleteAudio(audio)
      }
    })
    updateMachine(current => ({
      ...current,
      credits: Math.min(MAX_MACHINE_CREDITS, current.credits + amount),
    }), true)
  }

  function handleCreditPointerDown() {
    if (creditTransferDisplay) return
    stopCreditHold()
    handleInsertCredit()
    creditHoldTimeoutRef.current = window.setTimeout(() => {
      creditHoldIntervalRef.current = window.setInterval(handleInsertCredit, 110)
    }, 360)
  }

  function handleWithdraw() {
    if (gameMode === 'ghost') {
      const remainingCoins = machine.credits + machine.bonusWin + collectibleWin
      const refund = Math.floor(remainingCoins / 2)
      if (isSpinning || compareMode || isWithdrawing || poolTransferDisplay || creditTransferDisplay || remainingCoins < 1) return
      autoRankRefillEnabledRef.current = false
      safelyRunAudio(() => {
        const withdrawAudio = withdrawAudioRef.current
        if (withdrawAudio) {
          playCompleteAudio(withdrawAudio)
        }
      })
      if (refund > 0) addCoinBalance(refund)
      collectibleWinRef.current = 0
      setCollectibleWin(0)
      setRoundWin(0)
      updateMachine((current) => ({ ...current, credits: 0, bonusWin: 0 }), true)
      setGameMode('normal')
      setModeRounds(0)
      setWinningLight(null)
      return
    }
    const prizeCoins = machine.bonusWin + collectibleWin
    const withdrawPrizeOnly = prizeCoins > 0
    const totalCoins = withdrawPrizeOnly ? prizeCoins : machine.credits
    if (isSpinning || compareMode || isWithdrawing || poolTransferDisplay || creditTransferDisplay || totalCoins < 1) return
    if (withdrawPrizeOnly) {
      setRankableWins(current => [
        { amount: prizeCoins, id: crypto.randomUUID() },
        ...current,
      ].slice(0, 5))
    }
    autoRankRefillEnabledRef.current = false
    setIsWithdrawing(true)
    safelyRunAudio(() => {
    setWinningLight(null)
    const withdrawAudio = withdrawAudioRef.current
    if (withdrawAudio) {
      playCompleteAudio(withdrawAudio)
    }
    })
    // One press settles winnings only. CREDIT is returned by a later press once
    // both winning displays are empty, so a player cannot accidentally cash out
    // the entire machine together with the prize pool.
    let remainingCredits = withdrawPrizeOnly ? 0 : machine.credits
    let remainingPool = withdrawPrizeOnly ? machine.bonusWin : 0
    let remainingPending = withdrawPrizeOnly ? collectibleWin : 0
    let withdrawTick = 0
    const maximumStep = Math.max(1, Math.ceil(totalCoins / 24))
    const finishWithdrawal = () => {
      if (transferTimerRef.current !== null) window.clearInterval(transferTimerRef.current)
      transferTimerRef.current = null
      setIsWithdrawing(false)
      const withdrawAudio = withdrawAudioRef.current
      if (withdrawAudio) {
        withdrawAudio.onended = null
        withdrawAudio.pause()
        try { withdrawAudio.currentTime = 0 } catch {}
      }
    }
    if (transferTimerRef.current !== null) window.clearInterval(transferTimerRef.current)
    transferTimerRef.current = window.setInterval(() => {
      const remaining = remainingCredits + remainingPool + remainingPending
      if (remaining < 1) {
        finishWithdrawal()
        return
      }
      const step = Math.min(remaining, maximumStep, 2 ** Math.floor(withdrawTick / 8))
      withdrawTick += 1
      const pendingStep = Math.min(remainingPending, step)
      remainingPending -= pendingStep
      const poolStep = Math.min(remainingPool, step - pendingStep)
      remainingPool -= poolStep
      const creditStep = Math.min(remainingCredits, step - pendingStep - poolStep)
      remainingCredits -= creditStep
      if (pendingStep > 0) {
        setCollectibleWin(remainingPending)
        setRoundWin((current) => Math.max(0, current - pendingStep))
      }
      if (poolStep > 0 || creditStep > 0) {
        updateMachine((current) => ({
          ...current,
          bonusWin: Math.max(0, current.bonusWin - poolStep),
          credits: Math.max(0, current.credits - creditStep),
        }), true)
      }
      addCoinBalance(pendingStep + poolStep + creditStep)
      if (remainingCredits + remainingPool + remainingPending < 1) finishWithdrawal()
    }, 45)
  }

  function handleCompareStart() {
    if (isSpinning || isWithdrawing || compareMode || poolTransferDisplay || creditTransferDisplay || collectibleWin < 1) return
    setCompareMode(true)
    setLuckyLitLights(LEFT_COMPARE_LIGHTS)
    let previewSide = false
    comparePreviewTimerRef.current = window.setInterval(() => {
      previewSide = !previewSide
      setLuckyLitLights(previewSide ? LEFT_COMPARE_LIGHTS : RIGHT_COMPARE_LIGHTS)
      playTrackTick(false)
    }, 180)
  }

  function handleCompareOrReset() {
    if (collectibleWin > 0) {
      handleCompareStart()
      return
    }
    if (gameMode !== 'normal') return
    if (isSpinning || isWithdrawing || compareMode || poolTransferDisplay || creditTransferDisplay) return
    const displayedBet = machine.bets.reduce((sum, value) => sum + value, 0)
    if (displayedBet < 1) return
    // Bets left visible after a completed round are only the repeat-bet template.
    // Refund coins only while the displayed bet belongs to the pending round.
    const refund = shouldResetAllBets ? 0 : displayedBet
    updateMachine((current) => ({
      ...current,
      bets: Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0),
      credits: Math.min(MAX_MACHINE_CREDITS, current.credits + refund),
    }))
    setShouldResetAllBets(false)
  }

  function handleCompareChoice(choice: 'big' | 'small') {
    if (!compareMode || isSpinning || startRequestPendingRef.current) return
    startRequestPendingRef.current = true
    if (comparePreviewTimerRef.current !== null) {
      window.clearInterval(comparePreviewTimerRef.current)
      comparePreviewTimerRef.current = null
    }
    setIsSpinning(true)
    let step = 0
    const compareStake = collectibleWin
    let playerWins = Math.random() < COIN_COMPARE_WIN_CHANCE
    let compareRound: JackpotCompareRound | null = null
    let comparePlanReady = false
    // Register while the comparison lights run; the stored server outcome
    // controls whether this loss can contribute to the shared pool.
    void jackpot.prepareCompare(compareStake).then(round => {
      compareRound = round
      if (round) playerWins = round.playerWins
      comparePlanReady = true
    })
    const animate = () => {
      const side = step % 2 === 0 ? 'big' : 'small'
      setLuckyLitLights(side === 'big' ? LEFT_COMPARE_LIGHTS : RIGHT_COMPARE_LIGHTS)
      playTrackTick(step > 10)
      step += 1
      if (step >= 16 && comparePlanReady) {
        const finalSide = playerWins ? choice : choice === 'big' ? 'small' : 'big'
        setLuckyLitLights(finalSide === 'big' ? LEFT_COMPARE_LIGHTS : RIGHT_COMPARE_LIGHTS)
        setRoundWin(playerWins ? Math.min(999, compareStake * 2) : 0)
        setCollectibleWin(playerWins ? Math.min(9999, compareStake * 2) : 0)
        setCompareMode(false)
        setIsSpinning(false)
        startRequestPendingRef.current = false
        if (!playerWins) void jackpot.finishCompare(compareRound)
        spinTimerRef.current = window.setTimeout(() => setLuckyLitLights([]), 900)
        return
      }
      spinTimerRef.current = window.setTimeout(animate, Math.min(295, 55 + step * 15))
    }
    animate()
  }

  function handleBet(index: number) {
    if (gameMode !== 'normal') return
    if (isSpinning || compareMode || poolTransferDisplay || creditTransferDisplay) return
    if (joinedRoom && roomPlayers.some(player =>
      player.memberId !== member?.id && (player.bets[index] ?? 0) > 0
    )) return
    const resetAllBets = shouldResetAllBetsRef.current
    const currentMachine = machineRef.current
    if (joinedRoom && !resetAllBets && currentMachine.bets.some((value, itemIndex) => itemIndex !== index && value > 0)) return
    if (!resetAllBets && currentMachine.bets[index] >= 9) return
    if (currentMachine.credits < 1) {
      stopBetHold()
      showCreditEmptyOnce()
      return
    }

    playBetClick()
    // A hold callback outlives the render that created it. Update the ref
    // immediately so subsequent ticks do not keep clearing the bet grid.
    shouldResetAllBetsRef.current = false
    updateMachine((current) => {
      if (current.credits < 1) return current
      const currentBets = resetAllBets
        ? Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0)
        : current.bets
      if (currentBets[index] >= 9) return current

      return {
        bets: currentBets.map((value, itemIndex) =>
          itemIndex === index ? Math.min(9, value + 1) : value,
        ),
        bonusWin: current.bonusWin,
        credits: current.credits - 1,
      }
    })
    setShouldResetAllBets(false)
  }

  function startBetHold(index: number) {
    stopBetHold()
    const timeout = window.setTimeout(() => {
      handleBet(index)
      betHoldIntervalRef.current = window.setInterval(() => handleBet(index), 140)
    }, 320)
    betHoldTimeoutRef.current = timeout
  }

  function stopBetHold() {
    if (betHoldTimeoutRef.current !== null) window.clearTimeout(betHoldTimeoutRef.current)
    if (betHoldIntervalRef.current !== null) window.clearInterval(betHoldIntervalRef.current)
    betHoldTimeoutRef.current = null
    betHoldIntervalRef.current = null
  }

  function showCreditEmptyOnce() {
    // Insufficient CREDIT is intentionally silent so repeated play is not
    // interrupted by modal dialogs.
  }

  async function requestSharedStart() {
    if (ensuringSharedRoundRef.current) return
    ensuringSharedRoundRef.current = true
    try {
      const response = await fetch('/api/coin-challenge-community', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'round-start' }),
      })
      const result = await response.json() as { shared?: boolean; round?: SharedCoinRound }
      if (result.shared && result.round) {
        scheduleSharedRound(result.round)
        return
      }
    } catch {
      // Network trouble must not block a local round.
    } finally {
      ensuringSharedRoundRef.current = false
    }
    if (!joinedRoomRef.current) handleStart(true)
  }

  function scheduleSharedRound(round: SharedCoinRound) {
    if (handledSharedRoundRef.current === round.token) return
    handledSharedRoundRef.current = round.token
    // Every browser in the room derives the same special-round sequence from
    // the server token, so gold, ghost, lucky and bomb animations cannot split.
    sharedRandomRef.current = createSharedRandom(round.token)
    setSharedJackpot(Math.max(0, round.jackpot ?? 0))
    setSharedCompetitionRound(Math.max(0, round.round ?? 0))
    pendingSharedAwardRef.current = {
      token: round.token,
      memberId: round.awardMemberId ?? null,
      amount: Math.max(0, round.awardAmount ?? 0),
    }
    if (sharedStartTimerRef.current !== null) window.clearTimeout(sharedStartTimerRef.current)
    const launchRound = async () => {
      if (launchedSharedRoundRef.current === round.token) return
      pendingSharedLaunchRef.current = true
      sharedStartTimerRef.current = null
      if (await handleStartRef.current(true, round.target)) {
        launchedSharedRoundRef.current = round.token
        pendingSharedLaunchRef.current = false
        // Keep the visible wager until the light has stopped and the result is
        // confirmed. Ordinary rounds clear in finishRound; special modes clear
        // only when the whole mode exits.
        return
      }
      // A transfer/animation can briefly overlap the deadline. Keep the
      // server round alive locally and retry instead of leaving the counter
      // frozen at zero.
      sharedStartTimerRef.current = window.setTimeout(launchRound, 150)
    }
    sharedStartTimerRef.current = window.setTimeout(launchRound, Math.max(0, round.startsAt - Date.now()))
  }

  function animateSharedAward(memberId: string | null, amount: number) {
    if (amount < 1 || !memberId) return
    if (sharedAwardTimerRef.current !== null) window.clearInterval(sharedAwardTimerRef.current)
    const winnerSeat = roomPlayers.find(player => player.memberId === memberId)?.seat ?? null
    const isWinner = memberId === member?.id
    let remaining = amount
    setSharedWinnerSeat(winnerSeat)
    setSharedAwardRemaining(amount)
    setSharedJackpot(amount)
    sharedAwardTimerRef.current = window.setInterval(() => {
      const step = Math.min(remaining, Math.max(1, Math.ceil(amount / 80)))
      remaining -= step
      if (isWinner) addCoinBalance(step)
      setSharedAwardRemaining(remaining)
      setSharedJackpot(remaining)
      if (remaining > 0) return
      if (sharedAwardTimerRef.current !== null) window.clearInterval(sharedAwardTimerRef.current)
      sharedAwardTimerRef.current = null
      setSharedCompetitionRound(0)
      window.setTimeout(() => setSharedWinnerSeat(null), 2200)
    }, 90)
  }

  async function handleStart(skipSharedWaiting = false, forcedTarget?: number): Promise<boolean> {
    const activeLight = lightStore.getSnapshot().active
    if (isSpinning || startRequestPendingRef.current || compareMode || poolTransferDisplay || creditTransferDisplay) return false
    if(gameMode==='normal'&&!allowGuestRound('coin-challenge'))return false
    startRequestPendingRef.current = true
    let spinLaunched = false
    let waitingForJackpot = false
    try {
    if (!skipSharedWaiting && member && joinedRoom && gameMode === 'normal') {
      const ownSeat = roomPlayers.find(player => player.memberId === member.id)?.seat
      if (ownSeat !== 1) return false
      void requestSharedStart()
      return true
    }
    if (nextRoundWinStopTimerRef.current !== null) window.clearTimeout(nextRoundWinStopTimerRef.current)
    const hasPlayingWinAudio = [winAudioRef.current, winAudioAltRef.current].some(audio => audio && !audio.paused)
    if (hasPlayingWinAudio) {
      nextRoundWinStopTimerRef.current = window.setTimeout(() => {
        for (const audio of [winAudioRef.current, winAudioAltRef.current]) {
          if (!audio) continue
          audio.onended = null
          audio.pause()
          try { audio.currentTime = 0 } catch {}
        }
        nextRoundWinStopTimerRef.current = null
      }, 1000)
    }
    safelyRunAudio(() => {
    setWinningLight(null)
    setSpecialCellEffect(null)
    window.speechSynthesis?.cancel()
    })

    let roundBets = machine.bets
    let usedAutomaticBet = false
    if (!roundBets.some((value) => value > 0)) {
      if (joinedRoom && forcedTarget !== undefined) {
        roundBets = Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0)
      } else {
        if (gameMode !== 'normal') {
          // A room observer can enter a shared bonus mode without having placed
          // a wager. Let the automatic rounds run to their exit instead of
          // leaving the machine permanently locked in that mode.
          roundBets = Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0)
        } else {
          if (machine.credits < 1) {
            showCreditEmptyOnce()
            return false
          }
          const randomOption = Math.floor(Math.random() * CHALLENGE_OPTION_COUNT)
          roundBets = Array.from(
            { length: CHALLENGE_OPTION_COUNT },
            (_, index) => index === randomOption ? 1 : 0,
          )
          usedAutomaticBet = true
          updateMachine((current) => ({
            ...current,
            bets: roundBets,
            credits: Math.max(0, current.credits - 1),
          }))
          setShouldResetAllBets(false)
        }
      }
    }

    let totalBet = roundBets.reduce((sum, value) => sum + value, 0)
    const freeModeSpin = gameMode === 'ghost' || gameMode === 'gold'
    if(!freeModeSpin&&!allowGuestRound('coin-challenge'))return false
    let repeatBetCost = !freeModeSpin && shouldResetAllBets && !usedAutomaticBet ? totalBet : 0
    if (machine.credits < repeatBetCost) {
      if (joinedRoom && forcedTarget !== undefined) {
        // A shared room must still advance for observers or players whose
        // repeat stake no longer fits their credit balance.
        roundBets = Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0)
        totalBet = 0
        repeatBetCost = 0
      } else {
        showCreditEmptyOnce()
        return false
      }
    }
    if(!freeModeSpin&&!consumeGuestRound('coin-challenge'))return false
    setIsSpinning(true)
    setLuckyLitLights([])
    setBonusResultKind(null)
    if (bonusFlashTimerRef.current !== null) {
      window.clearTimeout(bonusFlashTimerRef.current)
      bonusFlashTimerRef.current = null
    }
    // The plan is generated locally; running lights never wait for a round API.
    let spinStartLight = activeLight
    const mainSpinDurationMs = MAIN_SPIN_DURATION_MS / 0.9
    waitingForJackpot = gameMode === 'normal'
    if (waitingForJackpot) {
      spinClockRef.current?.stop()
      spinClockRef.current = createSpinAudioClock(mainSpinAudioRef.current, mainSpinDurationMs, undefined, 10_000)
    }
    const advanceOpening = () => {
      if (!waitingForJackpot || !jackpotPageActiveRef.current) return
      spinStartLight = (activeLight + Math.floor((spinClockRef.current?.elapsed() ?? 0) / 80)) % trackLights.length
      setActiveLight(spinStartLight)
      spinTimerRef.current = window.setTimeout(advanceOpening, 80)
    }
    advanceOpening()
    const jackpotRound = gameMode === 'normal'
      ? await jackpot.prepare(roundBets, gameMode, modeRounds,
          Math.max(0, machine.credits - repeatBetCost - (usedAutomaticBet ? 1 : 0)) + Math.min(9999, machine.bonusWin + collectibleWin))
      : null
    waitingForJackpot = false
    if (gameMode === 'normal' && spinTimerRef.current !== null) {
      window.clearTimeout(spinTimerRef.current)
      spinTimerRef.current = null
    }
    if (!jackpotPageActiveRef.current) return false
    const carriedWin = collectibleWin
    if (carriedWin > 0) {
      updateMachine((current) => ({
        ...current,
        bonusWin: joinedRoom ? current.bonusWin : Math.min(9999, current.bonusWin + carriedWin),
        credits: joinedRoom ? Math.min(MAX_MACHINE_CREDITS, current.credits + carriedWin) : current.credits,
      }))
      collectibleWinRef.current = 0
      setCollectibleWin(0)
      setRoundWin(0)
    }
    const spinElapsedAtPlan = gameMode === 'normal' ? spinClockRef.current?.elapsed() ?? 0 : 0
    // Registration uses the opening part of this spin, rather than adding a
    // second full spin after the response. Slow responses keep a smooth exit.
    const runningLightsDurationMs = Math.max(1600, mainSpinDurationMs - 350 - spinElapsedAtPlan)
    const rtpLedger = readRtpLedger()
    const nextTotalWagered = rtpLedger.wagered + (freeModeSpin ? 0 : totalBet)
    saveRtpLedger({ ...rtpLedger, wagered: nextTotalWagered })

    updateMachine((current) => ({
      bets: roundBets,
      bonusWin: current.bonusWin,
      credits: Math.max(0, current.credits - repeatBetCost),
    }))

    const normalTarget = forcedTarget ?? (gameMode === 'normal' ? chooseStandardTarget(roundBets) : 0)
    const exitLights = [BAR_50_LIGHT_INDEX, BAR_25_LIGHT_INDEX, LUCKY_LIGHT_INDEX, PENALTY_LIGHT_INDEX]
    const target = jackpotRound?.target ?? (gameMode === 'normal'
      ? normalTarget
      : chooseModeTarget(
          gameMode,
          modeRounds,
          normalTarget,
          roundBets,
          joinedRoom ? sharedRandomRef.current : Math.random,
        ))
    const outcome = trackLights[target]
    const trackLength = trackLights.length
    const distance = (target - spinStartLight + trackLength) % trackLength
    const totalSteps = trackLength * (3 + Math.floor(Math.random() * 2)) + distance
    const spinWeights = Array.from({ length: Math.max(1, totalSteps - 1) }, (_, index) => {
      const progress = (index + 1) / totalSteps
      if (progress < 0.14) {
        const openingProgress = progress / 0.14
        return 2.75 - 1.75 * openingProgress
      }
      if (progress > 0.7) {
        const closingProgress = (progress - 0.7) / 0.3
        return 1 + closingProgress ** 2 * 6.5
      }
      return 1
    })
    const spinWeightTotal = spinWeights.reduce((sum, weight) => sum + weight, 0)
    const minimumStepDelayMs = 12
    const openingDelayMs = 80
    const spinDelayBudgetMs = Math.max(
      spinWeights.length * minimumStepDelayMs,
      runningLightsDurationMs - openingDelayMs,
    )
    const weightedDelayBudgetMs = Math.max(
      0,
      spinDelayBudgetMs - spinWeights.length * minimumStepDelayMs,
    )
    const stepTimes = [openingDelayMs]
    for (const weight of spinWeights) {
      stepTimes.push(stepTimes[stepTimes.length - 1] + minimumStepDelayMs +
        (weight / spinWeightTotal) * weightedDelayBudgetMs)
    }
    stepTimes[stepTimes.length - 1] = runningLightsDurationMs
    let completedSteps = 0
    // Any visible win was moved into the pool above before this spin starts.
    // Do not keep a second pending copy or a bomb can appear to award coins.
    let penaltyPendingBalance = 0
    let penaltyPoolBalance = Math.min(9999, machine.bonusWin + carriedWin)
    let penaltyCreditBalance = Math.max(
      0,
      machine.credits - repeatBetCost - (usedAutomaticBet ? 1 : 0),
    )

    const advance = () => {
      const elapsed = (spinClockRef.current?.elapsed() ?? 0) - spinElapsedAtPlan
      while (completedSteps < totalSteps && elapsed >= stepTimes[completedSteps]) {
        completedSteps += 1
      }
      setActiveLight((spinStartLight + completedSteps) % trackLength)

      if (completedSteps >= totalSteps) {
        spinClockRef.current?.stop()
        spinClockRef.current = null
        if (gameMode !== 'normal') {
          if (exitLights.includes(target)) {
            finishRound(0, 0, 0, target)
            setGameMode('normal')
            setModeRounds(0)
            setWinningLight(target)
            if (joinedRoom) {
              updateMachine((current) => ({
                ...current,
                bets: Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0),
              }))
              setShouldResetAllBets(false)
            }
          } else {
            const option = outcome.option
            if (option === null) {
              finishRound(0, 0, 0, target)
              return
            }
            setModeRounds((current) => current + 1)
            finishRound(roundBets[option] * outcome.multiplier, option, outcome.multiplier, target)
            spinTimerRef.current = window.setTimeout(() => handleStartRef.current(true), 700)
          }
          return
        }
        if ([BAR_50_LIGHT_INDEX, LUCKY_LIGHT_INDEX, BAR_25_LIGHT_INDEX, PENALTY_LIGHT_INDEX].includes(target)) {
          const mode = target === BAR_50_LIGHT_INDEX ? 'gold' : target === LUCKY_LIGHT_INDEX ? 'lucky' : target === BAR_25_LIGHT_INDEX ? 'ghost' : 'bomb'
          bonusHits.current[mode] += 1
          setSessionHits({ ...bonusHits.current })
          if (mode === 'bomb' || mode === 'ghost') {
            setBonusEvents(events => [...events, { id: crypto.randomUUID(), kind: mode }])
          }
        }
        if (target === BAR_50_LIGHT_INDEX || target === LUCKY_LIGHT_INDEX) {
          const mode = target === BAR_50_LIGHT_INDEX ? 'gold' : 'lucky'
          const kind = forcedBonus.current ?? chooseBonusKind(mode, bonusHits.current[mode])
          forcedBonus.current = null
          const plan = makeBonusPlan(kind)
          setBonusMessage(`${plan.title} · ${mode === 'gold' ? '黄金' : '幸运'}随机触发`)
          setSpecialCellEffect('lucky')
          if (mode === 'gold') {
            setGameMode('gold')
            safelyRunAudio(() => playCompleteAudio(modeEntryAudioRef.current))
          } else {
            playLuckyAudio()
          }
          runBonusPlan(plan)
          return
        }
        if (target === BAR_50_LIGHT_INDEX || target === BAR_25_LIGHT_INDEX) {
          setGameMode(target === BAR_50_LIGHT_INDEX ? 'gold' : 'ghost')
          setModeRounds(0)
          finishRound(0, 0, 0, target)
          setWinningLight(target)
          const entryAudio = target === BAR_50_LIGHT_INDEX
            ? modeEntryAudioRef.current
            : ghostEntryAudioRef.current
          if (entryAudio) {
            safelyRunAudio(() => {
            entryAudio.volume = 1
            playCompleteAudio(entryAudio, () => setWinningLight(null))
            })
          }
          spinTimerRef.current = window.setTimeout(() => handleStartRef.current(true), 700)
          return
        }
        if (target === LUCKY_LIGHT_INDEX) {
          setSpecialCellEffect('lucky')
          playLuckyAudio()
          runLuckyRounds(target, 3, 0)
          return
        }
        if (target === PENALTY_LIGHT_INDEX) {
          setSpecialCellEffect('penalty')
          playPenaltyAudio()
          runPenaltyRounds(target, 1, 0)
          return
        }
        const option = outcome.option
        if (option === null) {
          finishRound(0, 0, 0, target)
          return
        }
        if (target === BAR_100_LIGHT_INDEX && roundBets[7] > 0) {
          setSpecialCellEffect('jackpot')
          playJackpotAudio()
        }

        finishRound(
          // Selection controls the odds; a landed, wagered symbol always pays.
          roundBets[option] * outcome.multiplier,
          option,
          outcome.multiplier,
          target,
        )
        return
      }

      spinTimerRef.current = window.setTimeout(advance, 16)
    }

    const finishRound = (
      payout: number,
      option: number,
      multiplier: number,
      lightIndex: number,
      lucky = false,
    ) => {
      void jackpot.finish(jackpotRound)
      void option
      void multiplier
      const adjustedPayout = payout
      const sharedAward = pendingSharedAwardRef.current
      if (joinedRoom && sharedAward?.token === handledSharedRoundRef.current) {
        if (sharedAward.amount > 0) animateSharedAward(sharedAward.memberId, sharedAward.amount)
        pendingSharedAwardRef.current = null
      }
      if (gameMode === 'ghost' && adjustedPayout > 0) {
        let remaining = adjustedPayout
        const centerDeduction = Math.min(collectibleWinRef.current, remaining)
        remaining -= centerDeduction
        collectibleWinRef.current -= centerDeduction
        setCollectibleWin(collectibleWinRef.current)
        setRoundWin(Math.min(999, collectibleWinRef.current))
        updateMachine((current) => {
          const poolDeduction = Math.min(current.bonusWin, remaining)
          return {
            ...current,
            bonusWin: current.bonusWin - poolDeduction,
            credits: Math.max(0, current.credits - (remaining - poolDeduction)),
          }
        })
        setWinningLight(lightIndex)
        playPenaltyAudio()
        setShouldResetAllBets(true)
        setIsSpinning(false)
        spinTimerRef.current = null
        return
      }
      if (adjustedPayout > 0) {
        const latestLedger = readRtpLedger()
        saveRtpLedger({ ...latestLedger, paid: latestLedger.paid + adjustedPayout })
        if (!lucky && lightIndex !== BAR_100_LIGHT_INDEX) {
          celebrateWin(lightIndex)
        }
      }
      updateMachine((current) => ({
        bets: current.bets,
        bonusWin: current.bonusWin,
        credits: current.credits,
      }))
      setRoundWin((current) => Math.min(999, current + adjustedPayout))
      setCollectibleWin((current) => Math.min(9999, current + adjustedPayout))
      if (lucky) setSpecialCellEffect(null)
      setShouldResetAllBets(true)
      setIsSpinning(false)
      spinTimerRef.current = null
      if (joinedRoom && gameMode === 'normal' &&
        lightIndex !== BAR_50_LIGHT_INDEX && lightIndex !== BAR_25_LIGHT_INDEX) {
        updateMachine((current) => ({
          ...current,
          bets: Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0),
        }))
        setShouldResetAllBets(false)
      }
    }

    const runBonusPlan = (plan: BonusPlan) => {
      let stage = 0
      let previous = target
      const landed: number[] = []
      const finishBonus = () => {
        const payout = bonusPayout(plan, roundBets)
        // The running-light ranking counts a result only when the player
        // actually wagered on a winning target and earned points.
        if (payout > 0 && plan.kind in BONUS_RANK_NAMES) {
          setBonusEvents(events => [...events, {
            id: crypto.randomUUID(),
            kind: plan.kind as BonusRankEvent['kind'],
          }])
        }
        setLuckyLitLights(plan.targets)
        setBonusResultKind(payout > 0 ? plan.kind : null)
        if (bonusFlashTimerRef.current !== null) window.clearTimeout(bonusFlashTimerRef.current)
        if (payout > 0) {
          setCelebration(value => value + 1)
          bonusFlashTimerRef.current = window.setTimeout(() => {
            setBonusResultKind(null)
            bonusFlashTimerRef.current = null
          }, 2200)
        }
        setBonusMessage(`${plan.title} · 获得 ${payout} 分`)
        setGameMode('normal')
        setModeRounds(0)
        finishRound(payout, 0, 1, plan.targets[plan.targets.length - 1], true)
        if (payout > 0) playBonusWinAnnouncement()
      }
      const runStage = () => {
        const targets = plan.simultaneous ? plan.targets : [plan.targets[stage]]
        const started = performance.now()
        const duration = plan.allStars ? 2400 : plan.train ? 5200 : 1800
        const tick = () => {
          const progress = Math.min(1, (performance.now() - started) / duration)
          if (progress >= 1) {
            landed.push(...targets)
            setLuckyLitLights([...landed])
            setActiveLight(targets[targets.length - 1])
            safelyRunAudio(() => playBonusSound(audioContextRef.current, plan.kind, stage))
            previous = targets[targets.length - 1]
            stage += 1
            if (plan.simultaneous || stage >= plan.targets.length) {
              spinTimerRef.current = window.setTimeout(finishBonus, 240)
            } else {
              spinTimerRef.current = window.setTimeout(runStage, 350)
            }
            return
          }
          // The train pulls away slowly, then gathers speed as one connected row.
          const eased = plan.train ? progress ** 2 : 1 - (1 - progress) ** 2
          if (plan.allStars) {
            if (progress < .68) {
              const travel = progress / .68
              const backAndForth = travel < .5 ? travel * 2 : (1 - travel) * 2
              const offset = Math.floor(backAndForth * 12) % 2
              setLuckyLitLights(Array.from({ length: 12 }, (_, index) => index * 2 + offset))
            } else {
              const finalePhase = Math.floor(((progress - .68) / .32) * 6)
              setLuckyLitLights(finalePhase % 3 === 2
                ? Array.from({ length: trackLength }, (_, index) => index)
                : Array.from({ length: 12 }, (_, index) => index * 2 + finalePhase % 2))
            }
          } else {
            const visibleTargetCount = plan.train
              ? Math.min(targets.length, 1 + Math.floor(Math.max(0, (progress - .1) / .42) * targets.length))
              : targets.length
            setLuckyLitLights([...landed, ...targets.slice(0, visibleTargetCount).map((end, index) => {
              const start = (previous + index * (plan.train ? 1 : 5)) % trackLength
              const steps = trackLength * 2 + (end - start + trackLength) % trackLength
              return (start + Math.floor(steps * eased)) % trackLength
            })])
          }
          spinTimerRef.current = window.setTimeout(tick, 24)
        }
        tick()
      }
      runStage()
    }

    const runLuckyRounds = (
      startIndex: number,
      remaining: number,
      accumulatedPayout: number,
    ) => {
      const candidates = trackLights
        .map((light, index) => ({ ...light, index }))
        .filter((light) => light.option !== null)
      const selected = candidates[Math.floor((joinedRoom ? sharedRandomRef.current() : Math.random()) * candidates.length)]

      if (!selected || selected.option === null) {
        finishRound(accumulatedPayout, 0, 1, startIndex, true)
        return
      }
      const selectedOption = selected.option

      const luckyDistance =
        (selected.index - startIndex + trackLength) % trackLength
      const luckySteps = trackLength + luckyDistance
      let luckyCompleted = 0

      const advanceLucky = () => {
        luckyCompleted += 1
        playTrackTick(luckyCompleted >= luckySteps)
        setActiveLight((current) => (current + 1) % trackLength)

        if (luckyCompleted >= luckySteps) {
          setLuckyLitLights((current) =>
            current.includes(selected.index)
              ? current
              : [...current, selected.index],
          )
          const chancePayout =
            roundBets[selectedOption] * selected.multiplier
          const nextPayout = accumulatedPayout + chancePayout

          if (remaining <= 1) {
            finishRound(nextPayout, selectedOption, selected.multiplier, selected.index, true)
            return
          }

          spinTimerRef.current = window.setTimeout(
            () => runLuckyRounds(selected.index, remaining - 1, nextPayout),
            180,
          )
          return
        }

        spinTimerRef.current = window.setTimeout(advanceLucky, 34)
      }

      spinTimerRef.current = window.setTimeout(advanceLucky, 100)
    }

    const runPenaltyRounds = (
      startIndex: number,
      remaining: number,
      accumulatedPenalty: number,
    ) => {
      const candidates = trackLights
        .map((light, index) => ({ ...light, index }))
        .filter((light) => light.option !== null)
      const selected = jackpotRound
        ? candidates.find(item => item.index === jackpotRound.penaltyTarget)
        : candidates[Math.floor((joinedRoom ? sharedRandomRef.current() : Math.random()) * candidates.length)]

      if (!selected || selected.option === null) {
        void jackpot.finish(jackpotRound)
        setShouldResetAllBets(true)
        setIsSpinning(false)
        setSpecialCellEffect(null)
        spinTimerRef.current = null
        return
      }
      const selectedOption = selected.option

      const distance = (selected.index - startIndex + trackLength) % trackLength
      const steps = trackLength + distance
      let completed = 0
      const advancePenalty = () => {
        completed += 1
        playTrackTick(completed >= steps)
        setActiveLight((current) => (current + 1) % trackLength)

        if (completed >= steps) {
          // A bomb only charges a landed symbol that the player actually bet on.
          const penalty = roundBets[selectedOption] * selected.multiplier
          let remainingPenalty = penalty
          const pendingDeduction = Math.min(penaltyPendingBalance, remainingPenalty)
          penaltyPendingBalance -= pendingDeduction
          remainingPenalty -= pendingDeduction
          const poolDeduction = Math.min(penaltyPoolBalance, remainingPenalty)
          penaltyPoolBalance -= poolDeduction
          remainingPenalty -= poolDeduction
          const creditDeduction = Math.min(penaltyCreditBalance, remainingPenalty)
          penaltyCreditBalance -= creditDeduction
          const actualPenalty = pendingDeduction + poolDeduction + creditDeduction
          const nextPenalty = accumulatedPenalty + actualPenalty
          setCollectibleWin(penaltyPendingBalance)
          setRoundWin(Math.min(999, penaltyPendingBalance))
          updateMachine((current) => ({
            ...current,
            bonusWin: Math.max(0, current.bonusWin - poolDeduction),
            credits: Math.max(0, current.credits - creditDeduction),
          }))
          if (actualPenalty > 0) {
            const latestLedger = readRtpLedger()
            saveRtpLedger({
              ...latestLedger,
              wagered: latestLedger.wagered + actualPenalty,
            })
          }
          setLuckyLitLights((current) => [...current, selected.index])

          if (remaining > 1) {
            spinTimerRef.current = window.setTimeout(
              () => runPenaltyRounds(selected.index, remaining - 1, nextPenalty),
              240,
            )
          } else {
            void jackpot.finish(jackpotRound, nextPenalty)
            setShouldResetAllBets(true)
            setIsSpinning(false)
            if (joinedRoom) {
              updateMachine((current) => ({
                ...current,
                bets: Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0),
              }))
              setShouldResetAllBets(false)
            }
            spinTimerRef.current = window.setTimeout(() => {
              setLuckyLitLights([])
              setSpecialCellEffect(null)
            }, 900)
          }
          return
        }
        spinTimerRef.current = window.setTimeout(advancePenalty, 42 + completed * 3)
      }

      spinTimerRef.current = window.setTimeout(advancePenalty, 100)
    }

    if (gameMode !== 'normal') {
      spinClockRef.current?.stop()
      spinClockRef.current = createSpinAudioClock(mainSpinAudioRef.current, mainSpinDurationMs)
    }
    spinTimerRef.current = window.setTimeout(advance, 16)
    spinLaunched = true
    return true
    } finally {
      if (waitingForJackpot && spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current)
        spinTimerRef.current = null
      }
      waitingForJackpot = false
      startRequestPendingRef.current = false
      if (!spinLaunched) {
        spinClockRef.current?.stop()
        spinClockRef.current = null
        setIsSpinning(false)
      }
    }
  }

  handleStartRef.current = handleStart

  function cancelPendingAutoSpinHold() {
    autoSpinHeldRef.current = false
    if (autoSpinHoldTimeoutRef.current !== null) {
      window.clearTimeout(autoSpinHoldTimeoutRef.current)
      autoSpinHoldTimeoutRef.current = null
    }
  }

  function stopAutoSpin() {
    cancelPendingAutoSpinHold()
    autoSpinActiveRef.current = false
    setAutoSpinActive(false)
    if (autoSpinIntervalRef.current !== null) {
      window.clearInterval(autoSpinIntervalRef.current)
      autoSpinIntervalRef.current = null
    }
  }

  function beginAutoSpinHold(event: React.PointerEvent<HTMLButtonElement>) {
    if (cancelledAutoPointerRef.current === event.pointerId) {
      cancelledAutoPointerRef.current = null
      return
    }
    if (event.button !== 0 || event.currentTarget.disabled) return
    autoSpinHeldRef.current = true
    suppressStartClickRef.current = false
    event.currentTarget.setPointerCapture?.(event.pointerId)
    autoSpinHoldTimeoutRef.current = window.setTimeout(() => {
      if (!autoSpinHeldRef.current) return
      suppressStartClickRef.current = true
      autoSpinActiveRef.current = true
      setAutoSpinActive(true)
      handleStartRef.current()
      autoSpinIntervalRef.current = window.setInterval(() => {
        if (autoSpinActiveRef.current) handleStartRef.current()
      }, 180)
    }, 480)
  }

  useEffect(() => {
    const cancelFromClick = (event: PointerEvent) => {
      if (!autoSpinActiveRef.current) return
      cancelledAutoPointerRef.current = event.pointerId
      suppressStartClickRef.current = true
      stopAutoSpin()
    }
    const releasePendingHold = () => cancelPendingAutoSpinHold()
    const stopWhenHidden = () => { if (document.hidden) stopAutoSpin() }
    window.addEventListener('pointerdown', cancelFromClick, true)
    window.addEventListener('pointerup', releasePendingHold)
    window.addEventListener('pointercancel', releasePendingHold)
    document.addEventListener('visibilitychange', stopWhenHidden)
    return () => {
      stopAutoSpin()
      window.removeEventListener('pointerdown', cancelFromClick, true)
      window.removeEventListener('pointerup', releasePendingHold)
      window.removeEventListener('pointercancel', releasePendingHold)
      document.removeEventListener('visibilitychange', stopWhenHidden)
    }
  }, [])

  const game = (
    <div className="fixed inset-0 z-[80] bg-black sm:static sm:z-auto sm:flex sm:h-[calc(100dvh-80px)] sm:items-center sm:justify-center sm:bg-base-100 sm:p-3">
    {celebration > 0 && <CoinWinFireworks key={celebration} />}
    <section
      className="relative min-h-screen touch-manipulation overflow-hidden bg-black text-white sm:min-h-0 sm:w-full sm:max-w-[760px] sm:overflow-visible sm:rounded-2xl sm:border sm:border-white/20 sm:shadow-2xl"
      onDoubleClick={(event) => event.preventDefault()}
      onPointerDownCapture={() => {
        unlockGameAudio()
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'Enter' || event.key === ' ') unlockGameAudio()
      }}
    >
      {embed !== '1' ? <Link
        aria-label={getBackLabel(lang)}
        className="absolute left-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-black/65 text-xl text-white backdrop-blur transition hover:bg-white hover:text-black"
        params={{ locale: lang }}
        title={getBackLabel(lang)}
        to="/$locale"
      >
        <i className="ri-arrow-left-line" />
      </Link> : null}
      <div className="absolute right-3 top-3 z-20 rounded-xl bg-black/70 p-1 backdrop-blur">
        {localDemo ? <span>免费试玩</span> : <HomeCoinBag
          balance={globalCoins.balance}
          lang={lang}
          onOpen={globalCoins.showBalance}
        />}
      </div>
      {localDemo && <div className="absolute left-2 bottom-1 z-30 max-w-[95%] rounded-lg bg-black/90 p-2 text-xs text-yellow-200">

        <div role="status">{bonusMessage || '幸运 / 黄金新玩法测试'}</div>
        <select aria-label="奖励测试类型" disabled={isSpinning} value={testBonus} onChange={event => setTestBonus(event.target.value as BonusKind)} className="mt-1 bg-black text-white">
          {Object.entries(BONUS_NAMES).map(([kind, name]) => <option key={kind} value={kind}>{name}</option>)}
        </select>
        <button type="button" disabled={isSpinning || compareMode || isWithdrawing} className="ml-2 rounded bg-amber-500 px-2 py-1 text-black disabled:opacity-40" onClick={async () => {
          const isGold = ['random-lights', 'big-three', 'all-fruits', 'big-four', 'train', 'all-stars'].includes(testBonus)
          forcedBonus.current = testBonus
          if (!(await handleStart(true, isGold ? BAR_50_LIGHT_INDEX : LUCKY_LIGHT_INDEX))) forcedBonus.current = null
        }}>测试奖励</button>
        <div className="text-[10px] text-white/60">测试按钮可直接预览；正常命中仍按次数解锁</div>
      </div>}
      {GAME_RANKINGS_ENABLED && <CoinChallengeCommunity deferWrites demo={localDemo} sessionHits={sessionHits} bonusEvents={bonusEvents} recentWins={rankableWins} />}
      {sharedWinnerSeat !== null ? (
        <>
          <style>{`@keyframes sharedPrizeFly{0%{transform:translate(0,0) scale(.7);opacity:0}15%{opacity:1}100%{transform:translate(58vw,-38vh) scale(.25);opacity:0}}`}</style>
          <div className="pointer-events-none absolute inset-x-0 top-[17%] z-40 text-center">
            <span className="inline-block animate-pulse rounded-full bg-amber-300 px-5 py-2 text-base font-black text-black shadow-[0_0_28px_rgba(253,224,71,.95)]">
              {sharedWinnerSeat}P 胜利 · 奖池 {sharedAwardRemaining}
            </span>
          </div>
          {Array.from({ length: 7 }, (_, index) => (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[29%] top-[12%] z-50 h-3 w-3 rounded-full border border-amber-100 bg-amber-400 shadow-[0_0_8px_#fde047]"
              key={index}
              style={{ animation: `sharedPrizeFly 1.15s ${index * 0.12}s linear infinite` }}
            />
          ))}
        </>
      ) : null}

      <h1 className="sr-only sm:not-sr-only sm:absolute sm:left-16 sm:top-5 sm:text-base sm:font-bold">{title}</h1>
      {embed !== '1' ? <CoinMachineWelcome lang={lang} /> : null}
      <div className="flex min-h-screen items-center justify-center bg-black p-0 sm:min-h-0 sm:px-4 sm:pb-4 sm:pt-16">
        <div className="relative aspect-[5/8] w-full max-w-[min(750px,62.5vh)] shrink-0 select-none sm:max-w-[min(520px,calc((100dvh-188px)*0.625))]">
        <img
          alt={title}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          draggable={false}
          src="/coin-challenge-classic-bg.webp?v=20261012"
        />
        {(['gold', 'ghost'] as const).map((mode) => (
          <ModeBackground
            key={mode}
            active={gameMode === mode}
            src={`/coin-challenge-${mode}.webp?v=20261012`}
          />
        ))}
        {[BAR_50_LIGHT_INDEX, BAR_25_LIGHT_INDEX].includes(winningLight ?? -1) ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[16.15%] z-[2] h-[8.15%] w-[12.8%] animate-[pulse_0.22s_linear_infinite] bg-white/60 mix-blend-screen"
            style={{ left: winningLight === BAR_50_LIGHT_INDEX ? '30.8%' : '56.65%' }}
          />
        ) : null}

        {specialCellEffect === 'lucky' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[4.65%] top-[40.35%] z-[2] h-[8.15%] w-[13%] animate-[pulse_0.22s_linear_infinite] overflow-hidden"
          >
            <span className="absolute -inset-[65%] animate-[spin_0.65s_linear_infinite] bg-[repeating-conic-gradient(from_0deg,rgba(255,255,90,0.72)_0deg_12deg,rgba(80,255,70,0.08)_12deg_25deg)] mix-blend-screen" />
          </div>
        ) : null}
        {specialCellEffect === 'penalty' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[82.35%] top-[40.35%] z-[2] h-[8.15%] w-[13%] animate-[pulse_0.2s_linear_infinite] overflow-hidden"
          >
            <span className="absolute -inset-[65%] animate-[spin_0.55s_linear_infinite] bg-[repeating-conic-gradient(from_0deg,rgba(255,70,220,0.72)_0deg_12deg,rgba(120,40,255,0.08)_12deg_25deg)] mix-blend-screen" />
          </div>
        ) : null}
        {specialCellEffect === 'jackpot' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[43.55%] top-[16.15%] z-[2] h-[8.15%] w-[13%] animate-[pulse_0.16s_linear_infinite] overflow-hidden bg-cyan-300/80"
          >
            <span className="absolute -inset-[65%] animate-[spin_0.45s_linear_infinite] bg-[repeating-conic-gradient(from_0deg,rgba(255,255,255,0.95)_0deg_10deg,rgba(0,220,255,0.12)_10deg_22deg)] mix-blend-screen" />
          </div>
        ) : null}

        <button
          aria-label={copy.collectPrize}
          className={`absolute left-[19%] top-[8%] h-[5.35%] w-[20.5%] cursor-pointer rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed sm:left-[17.17%] ${sharedWinnerSeat !== null ? 'animate-pulse shadow-[0_0_24px_8px_rgba(250,204,21,.9)]' : ''}`}
          disabled={isSpinning || isWithdrawing || compareMode || Boolean(poolTransferDisplay) || collectibleWin < 1}
          onClick={handleCollectPrize}
          title={copy.collectPrize}
          type="button"
        >
          <SevenSegmentNumber
            digits={4}
            value={creditTransferDisplay?.pool ?? poolTransferDisplay?.pool ?? (joinedRoom && roomPlayers.length >= 2 ? sharedJackpot : machine.bonusWin)}
          />
          {joinedRoom && roomPlayers.length >= 2 ? (
            <span className="pointer-events-none absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap rounded bg-black/75 px-1.5 py-0.5 text-[7px] font-bold text-amber-300 sm:text-[8px]">
              五局奖池 · 第 {sharedCompetitionRound} 局
            </span>
          ) : null}
        </button>

        <button
          aria-label={copy.insertCredit}
          className="absolute left-[63.5%] top-[8%] h-[5.35%] w-[20.5%] cursor-pointer rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 sm:left-[63.83%]"
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              handleInsertCredit()
            }
          }}
          onDoubleClick={handleInsertCreditHundred}
          onPointerCancel={stopCreditHold}
          onPointerDown={handleCreditPointerDown}
          onPointerLeave={stopCreditHold}
          onPointerUp={stopCreditHold}
          title={copy.insertCredit}
          type="button"
        >
          <span className="absolute inset-0">
            <SevenSegmentNumber
              digits={4}
              value={creditTransferDisplay?.credits ?? machine.credits}
            />
          </span>
        </button>

        <button
          aria-label={copy.withdraw}
          className="absolute left-[3.7%] top-[87.2%] z-10 h-[9.3%] w-[15.5%] cursor-pointer rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={isSpinning || compareMode || isWithdrawing || Boolean(poolTransferDisplay) || Boolean(creditTransferDisplay) || machine.credits + machine.bonusWin + collectibleWin < 1}
          onClick={handleWithdraw}
          type="button"
        />
        <button
          aria-label={copy.big}
          className="absolute left-[23%] top-[87.4%] z-10 h-[8.5%] w-[10.5%] cursor-pointer rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={!compareMode || isSpinning}
          onClick={() => handleCompareChoice('big')}
          type="button"
        />
        <button
          aria-label={copy.small}
          className="absolute left-[69%] top-[87.4%] z-10 h-[8.5%] w-[10.5%] cursor-pointer rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={!compareMode || isSpinning}
          onClick={() => handleCompareChoice('small')}
          type="button"
        />
        <button
          aria-label={collectibleWin > 0 ? copy.compare : copy.resetBet}
          className="absolute left-[84%] top-[87.2%] z-10 h-[9.3%] w-[15%] cursor-pointer rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={isSpinning || isWithdrawing || compareMode || Boolean(poolTransferDisplay) || Boolean(creditTransferDisplay) || (collectibleWin < 1 && (gameMode !== 'normal' || !machine.bets.some((value) => value > 0)))}
          onClick={handleCompareOrReset}
          title={collectibleWin > 0 ? copy.compare : copy.resetBet}
          type="button"
        />

        <CoinTrackLights lights={trackLights} store={lightStore} winningLight={winningLight} bonusResultKind={bonusResultKind} />

        <div
          aria-live="polite"
          className="absolute left-[44%] top-[43.25%] z-[4] h-[3.3%] w-[12%]"
        >
          <SevenSegmentNumber digits={3} value={poolTransferDisplay?.pending ?? roundWin} />
        </div>

        <div className="absolute left-[8.5%] right-[7.75%] top-[74.38%] grid h-[13.1%] origin-center grid-cols-8 gap-[5.9%] sm:scale-x-[1.08]">
          {BOTTOM_OPTION_ORDER.map((optionIndex, displayIndex) => (
            <button
              aria-label={copy.addBet(optionIndex + 1)}
              className="group relative min-w-0 cursor-pointer rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
              disabled={gameMode !== 'normal' || isSpinning || compareMode || Boolean(poolTransferDisplay) || Boolean(creditTransferDisplay) || (joinedRoom && roomPlayers.some(player => player.memberId !== member?.id && (player.bets[optionIndex] ?? 0) > 0))}
              key={optionIndex}
              onClick={() => handleBet(optionIndex)}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId)
                startBetHold(optionIndex)
              }}
              onPointerCancel={stopBetHold}
              onPointerUp={stopBetHold}
              title={copy.addBet(optionIndex + 1)}
              type="button"
            >
              <span
                className={`absolute inset-x-0 top-0 h-[26.25%] transition group-active:brightness-150 sm:scale-x-[.9259] ${MOBILE_BET_SHIFT_CLASSES[displayIndex]} ${DESKTOP_BET_SHIFT_CLASSES[displayIndex]}`}
              >
                <SevenSegmentNumber compact digits={1} value={machine.bets[optionIndex]} />
              </span>
              {joinedRoom ? (
                <span className="pointer-events-none absolute left-1/2 top-[27%] z-20 flex min-w-max -translate-x-1/2 flex-col items-center gap-px">
                  {roomPlayers
                    .filter(player => (player.bets[optionIndex] ?? 0) > 0)
                    .sort((left, right) => (left.seat ?? 99) - (right.seat ?? 99))
                    .map(player => (
                      <span className="rounded-sm bg-black/80 px-1 py-px text-[7px] font-black leading-none text-amber-300 shadow-sm sm:text-[8px]" key={player.memberId}>
                        {player.seat ?? '?'}P×{player.bets[optionIndex]}
                      </span>
                    ))}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        <button
          aria-label={copy.start}
          className="absolute left-[34.5%] top-[88.1%] z-10 h-[8.2%] w-[31%] cursor-pointer rounded-[28%] bg-transparent text-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed disabled:grayscale"
          disabled={(joinedRoom && roomPlayers.find(player => player.memberId === member?.id)?.seat !== 1) || (isSpinning && !autoSpinActive) || compareMode || Boolean(poolTransferDisplay) || Boolean(creditTransferDisplay)}
          onClick={() => {
            if (suppressStartClickRef.current) {
              suppressStartClickRef.current = false
              return
            }
            handleStart()
          }}
          onPointerDown={beginAutoSpinHold}
          onPointerLeave={() => { if (!autoSpinActiveRef.current) cancelPendingAutoSpinHold() }}
          type="button"
        >
          <span className="sr-only">{autoSpinActive ? '自动转动中' : isSpinning ? copy.running : `${copy.start}，长按自动转`}</span>
          {autoSpinActive ? <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border border-yellow-200/80 bg-amber-300 px-4 py-1 text-base font-black tracking-[0.2em] text-red-950 shadow-[0_0_20px_rgba(253,224,71,1)] sm:text-lg">自动</span> : null}
        </button>

        </div>
      </div>
    </section>
    </div>
  )

  return embed === '1'
    ? <main className="min-h-dvh bg-black">{game}</main>
    : <SiteLayout locale={lang} hideFooter>{game}</SiteLayout>
}

function safelyRunAudio(action: () => unknown) {
  try {
    void Promise.resolve(action()).catch(() => {})
  } catch {
    // Optional audio must not interrupt gameplay or settlement.
  }
}

function createEmptyChallengeState(): CoinChallengeState {
  return {
    bets: Array.from({ length: CHALLENGE_OPTION_COUNT }, () => 0),
    bonusWin: 0,
    credits: 0,
  }
}

function getRankCreditUnit(balance: number) {
  return Math.max(20, getCoinRank(balance).min)
}

type CoinChallengeRtpLedger = {
  paid: number
  wagered: number
}

function persistedReadRtpLedger(): CoinChallengeRtpLedger {
  try {
    const stored = window.localStorage.getItem(COIN_CHALLENGE_RTP_STORAGE_KEY)
    const parsed = stored ? JSON.parse(stored) as Partial<CoinChallengeRtpLedger> : null
    return {
      paid: Math.max(0, Math.floor(Number(parsed?.paid) || 0)),
      wagered: Math.max(0, Math.floor(Number(parsed?.wagered) || 0)),
    }
  } catch {
    return { paid: 0, wagered: 0 }
  }
}

function persistedSaveRtpLedger(ledger: CoinChallengeRtpLedger) {
  try {
    window.localStorage.setItem(COIN_CHALLENGE_RTP_STORAGE_KEY, JSON.stringify(ledger))
  } catch {
    // The current round remains playable when storage is unavailable.
  }
}

function persistedReadCoinChallengeState(): CoinChallengeState {
  try {
    const stored = window.localStorage.getItem(COIN_CHALLENGE_STORAGE_KEY)
    const parsed = stored ? (JSON.parse(stored) as Partial<CoinChallengeState>) : null
    const storedBets = Array.isArray(parsed?.bets) ? parsed.bets : []

    return {
      bets: Array.from({ length: CHALLENGE_OPTION_COUNT }, (_, index) =>
        Math.max(0, Math.min(9, Math.floor(Number(storedBets[index]) || 0))),
      ),
      bonusWin: Math.max(
        0,
        Math.min(9999, Math.floor(Number(parsed?.bonusWin) || 0)),
      ),
      credits: Math.max(
        0,
        Math.min(MAX_MACHINE_CREDITS, Math.floor(Number(parsed?.credits) || 0)),
      ),
    }
  } catch {
    return createEmptyChallengeState()
  }
}

function persistedSaveCoinChallengeState(state: CoinChallengeState) {
  try {
    const exitState = persistedReadCoinChallengeExitState()
    window.localStorage.setItem(
      COIN_CHALLENGE_STORAGE_KEY,
      JSON.stringify({ ...state, ...exitState }),
    )
  } catch {
    // The machine remains usable for the current page when storage is unavailable.
  }
}

function persistedReadCoinChallengeExitState(): CoinChallengeExitState {
  try {
    const stored = window.localStorage.getItem(COIN_CHALLENGE_STORAGE_KEY)
    const parsed = stored ? JSON.parse(stored) as Partial<CoinChallengeExitState> : null
    const gameMode = parsed?.gameMode === 'ghost' || parsed?.gameMode === 'gold'
      ? parsed.gameMode
      : 'normal'
    return {
      collectibleWin: Math.max(
        0,
        Math.min(9999, Math.floor(Number(parsed?.collectibleWin) || 0)),
      ),
      gameMode,
    }
  } catch {
    return { collectibleWin: 0, gameMode: 'normal' }
  }
}

function persistedSaveCoinChallengeExitState(exitState: CoinChallengeExitState) {
  try {
    const machine = persistedReadCoinChallengeState()
    window.localStorage.setItem(
      COIN_CHALLENGE_STORAGE_KEY,
      JSON.stringify({ ...machine, ...exitState }),
    )
  } catch {
    // The current game remains playable when storage is unavailable.
  }
}

const CoinTrackLights = memo(function CoinTrackLights({ lights, store, winningLight, bonusResultKind }: {
  lights: readonly { x: number; y: number }[]
  store: ReturnType<typeof createCoinLightStore>
  winningLight: number | null
  bonusResultKind: BonusKind | null
}) {
  const { active, lit } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  return <>{lights.map((light, index) => <span
    aria-hidden="true"
    key={`${light.x}-${light.y}`}
    className={`pointer-events-none absolute z-[3] block aspect-square w-[2.7%] -translate-x-1/2 -translate-y-1/2 rounded-[18%] transition-[background-color,box-shadow,transform] duration-75 [left:var(--track-x)] max-sm:[left:calc(var(--track-x)_+_var(--mobile-track-shift))] sm:[left:calc(var(--track-x)_+_var(--desktop-track-shift))] ${
      winningLight === index ? 'animate-[pulse_0.18s_linear_infinite] scale-125 bg-yellow-200 shadow-[0_0_16px_6px_rgba(255,230,50,1)]'
      : bonusResultKind && lit.includes(index) ? 'animate-[pulse_0.16s_linear_infinite] scale-125 bg-yellow-100 shadow-[0_0_18px_7px_rgba(255,235,70,1)]'
      : active === index || lit.includes(index) ? 'scale-110 bg-red-500 shadow-[0_0_10px_3px_rgba(255,20,20,0.95)]'
      : 'bg-transparent shadow-none'
    }`}
    style={{
      '--mobile-track-shift': getMobileTrackShift(light), '--desktop-track-shift': getDesktopTrackShift(light),
      '--track-x': getTrackColumnX(light.x), top: `${light.y}%`,
      animationDelay: bonusResultKind === 'all-stars' && lit.includes(index) ? `${index % 2 ? .11 : 0}s` : undefined,
    } as CSSProperties}
  />)}</>
})

function SevenSegmentNumber({
  compact = false,
  digits,
  value,
}: {
  compact?: boolean
  digits: number
  value: number
}) {
  const characters = String(Math.max(0, Math.floor(value)))
    .slice(-digits)
    .padStart(digits, '0')

  return (
    <span
      className={`flex h-full w-full items-center justify-center gap-[3%] ${
        compact ? 'px-[28%] py-[11%]' : 'px-[5%] py-[7%]'
      }`}
    >
      {Array.from(characters).map((character, index) => (
        <SevenSegmentDigit character={character} key={`${index}-${character}`} />
      ))}
    </span>
  )
}

function SevenSegmentDigit({ character }: { character: string }) {
  const activeSegments = new Set(SEVEN_SEGMENT_DIGITS[character] ?? [])

  return (
    <svg
      aria-hidden="true"
      className="h-full min-w-0 flex-1 overflow-visible"
      preserveAspectRatio="none"
      viewBox="0 0 40 72"
    >
      {SEVEN_SEGMENT_SHAPES.map((points, index) => (
        <polygon
          fill={activeSegments.has(index) ? '#ef1010' : '#260000'}
          key={points}
          points={points}
          style={activeSegments.has(index)
            ? { filter: 'drop-shadow(0 0 2px rgba(255, 20, 20, 0.9))' }
            : undefined}
        />
      ))}
    </svg>
  )
}

const SEVEN_SEGMENT_SHAPES = [
  '8,4 32,4 35,7 32,10 8,10 5,7',
  '33,9 36,12 36,31 33,34 30,31 30,13',
  '33,38 36,41 36,60 33,63 30,60 30,42',
  '8,62 32,62 35,65 32,68 8,68 5,65',
  '4,38 7,41 7,60 4,63 1,60 1,41',
  '4,9 7,13 7,31 4,34 1,31 1,12',
  '8,33 32,33 35,36 32,39 8,39 5,36',
] as const

const SEVEN_SEGMENT_DIGITS: Record<string, Array<number>> = {
  '0': [0, 1, 2, 3, 4, 5],
  '1': [1, 2],
  '2': [0, 1, 6, 4, 3],
  '3': [0, 1, 6, 2, 3],
  '4': [5, 6, 1, 2],
  '5': [0, 5, 6, 2, 3],
  '6': [0, 5, 6, 4, 2, 3],
  '7': [0, 1, 2],
  '8': [0, 1, 2, 3, 4, 5, 6],
  '9': [0, 1, 2, 3, 5, 6],
}

function getTrackColumnX(x: number) {
  if (x === 21.7 || x === 26.93) return `calc(${x}% - 1px)`
  if (x === 38.47) return `calc(${x}% - 2px)`
  if (x === 73.15 || x === 78.27) return `calc(${x}% + 1px)`
  return `${x}%`
}

function createTrackLights() {
  const lights: Array<{
    multiplier: number
    option: number | null
    x: number
    y: number
  }> = []
  const outcomes: Array<{ multiplier?: number; option: number | null }> = [
    { multiplier: 10, option: 1 },
    { multiplier: 10, option: 3 },
    { multiplier: 50, option: 7 },
    { multiplier: 100, option: 7 },
    { multiplier: 25, option: 7 },
    { multiplier: 5, option: 0 },
    { multiplier: 10, option: 2 },
    { option: 4 },
    { multiplier: 3, option: 4 },
    { option: null },
    { option: 0 },
    { multiplier: 2, option: 1 },
    { multiplier: 10, option: 1 },
    { multiplier: 10, option: 3 },
    { multiplier: 3, option: 6 },
    { multiplier: 20, option: 6 },
    { multiplier: 5, option: 0 },
    { multiplier: 2, option: 2 },
    { multiplier: 10, option: 2 },
    { option: 5 },
    { multiplier: 3, option: 5 },
    { option: null },
    { option: 0 },
    { multiplier: 2, option: 1 },
  ]
  const addLight = (x: number, y: number) => {
    const outcome = outcomes[lights.length]
    lights.push({
      multiplier: outcome?.multiplier ?? (
        outcome?.option === null || outcome?.option === undefined
          ? 1
          : OPTION_PAYOUT_MULTIPLIERS[outcome.option]
      ),
      option: outcome?.option ?? null,
      x,
      y,
    })
  }
  const horizontal = [21.7, 26.93, 38.47, 50, 61.53, 73.15, 78.27]
  const vertical = [24.77, 28.28, 36.35, 44.43, 52.55, 60.63, 64.14]

  horizontal.forEach((x) => addLight(x, vertical[0]))
  vertical.slice(1).forEach((y) => addLight(horizontal[6], y))
  horizontal.slice(0, -1).reverse().forEach((x) => addLight(x, vertical[6]))
  vertical.slice(1, -1).reverse().forEach((y) => addLight(horizontal[0], y))

  return lights
}

function chooseStandardTarget(bets:ReadonlyArray<number>,random=Math.random) {
  return chooseJackpotRound([...bets],'normal',0,random).target
}

function getMobileTrackShift(light: { x: number; y: number }) {
  const isLeftColumn = Math.abs(light.x - 21.7) < 0.1
  const isRightColumn = Math.abs(light.x - 78.27) < 0.1
  let shift = light.x < 50 ? -2.5 : light.x > 50 ? 2.5 : 0

  if (isLeftColumn) shift -= 0.5
  if (isRightColumn) shift += 0.5
  if (Math.abs(light.x - 26.93) < 0.1) {
    return `${shift}%`
  }
  if (Math.abs(light.x - 38.47) < 0.1) return `calc(${shift}% + 7px)`
  if (Math.abs(light.x - 61.53) < 0.1) return `calc(${shift}% - 5px)`
  return `${shift}%`
}

function getDesktopTrackShift(light: { x: number; y: number }) {
  const isFirstColumn = Math.abs(light.x - 21.7) < 0.1
  const isThirdColumn = Math.abs(light.x - 38.47) < 0.1
  const isSixthColumn = Math.abs(light.x - 73.15) < 0.1
  const isSeventhColumn = Math.abs(light.x - 78.27) < 0.1
  let shift = light.x < 49.9 ? -3.33 : light.x > 50.1 ? 3.33 : 0

  if (Math.abs(light.x - 26.93) < 0.1) shift += 0.67
  if (Math.abs(light.x - 38.47) < 0.1) shift += 2
  if (Math.abs(light.x - 61.53) < 0.1) shift -= 2
  if (Math.abs(light.x - 73.15) < 0.1) shift -= 0.67
  if (isFirstColumn) return `calc(${shift}% + 1px)`
  if (isThirdColumn) return `calc(${shift}% + 1px)`
  if (isSixthColumn) return `calc(${shift}% - 1px)`
  if (isSeventhColumn) return `calc(${shift}% - 1px)`
  return `${shift}%`
}

function getCoinChallengeTitle(locale: Locale) {
  if (locale === 'zh-TW') return '遊戲幣娛樂遊戲'
  if (locale === 'en') return 'Coin Entertainment Game'
  if (locale === 'ja') return 'コインエンターテインメントゲーム'
  return '游戏币娱乐游戏'
}

function getCoinChallengeDescription(locale: Locale) {
  if (locale === 'zh-TW') return '遊戲幣娛樂遊戲獨立遊戲介面。'
  if (locale === 'en') return 'The dedicated Coin Entertainment Game screen.'
  if (locale === 'ja') return 'コインエンターテインメントゲームの専用画面です。'
  return '游戏币娱乐游戏独立游戏界面。'
}

function getCoinChallengeCopy(locale: Locale) {
  if (locale === 'zh-TW') {
    return {
      addBet: (position: number) => `第 ${position} 個圖案增加 1 枚遊戲幣`,
      collectPrize: '將中央獎金轉入獎池',
      creditEmpty: 'CREDIT 不足，請先點擊頂部 CREDIT 投入遊戲幣。',
      insertCredit: '依目前段位從遊戲幣箱投入一檔遊戲幣',
      luckyResult: (payout: number) => `馬里奧幸運三連轉完成，共獲得 ${payout} 分`,
      placeBet: '請先點擊下方圖案投入至少 1 枚遊戲幣。',
      result: (position: number | null, payout: number, multiplier: number) =>
        position === null
          ? '停在未對應圖案，本次未中獎'
          : payout > 0
            ? `第 ${position} 格 ×${multiplier} 中獎 ${payout} 分，下局開始時轉入 CREDIT`
            : `停在第 ${position} 格，本次未中獎`,
      running: '轉動中',
      start: '開始',
      withdraw: '退幣',
      big: '大',
      small: '小',
      compare: '比大小',
      resetBet: '清空下注並退回 CREDIT',
      walletEmpty: '遊戲幣箱餘額不足，玩遊戲或看別人玩可以獲得遊戲幣。',
    }
  }
  if (locale === 'en') {
    return {
      addBet: (position: number) => `Add one coin to option ${position}`,
      collectPrize: 'Move the center win into the prize pool',
      creditEmpty: 'No CREDIT. Click the CREDIT display to insert a coin first.',
      insertCredit: 'Insert one rank-based coin bundle from your coin box',
      luckyResult: (payout: number) => `Mario lucky triple spin complete: ${payout} points won.`,
      placeBet: 'Add at least one coin to an option first.',
      result: (position: number | null, payout: number, multiplier: number) =>
        position === null
          ? 'Stopped on an unmatched symbol. No win this round.'
          : payout > 0
            ? `Option ${position} ×${multiplier} wins ${payout}. It moves to CREDIT when the next round starts.`
            : `Stopped on option ${position}. No win this round.`,
      running: 'RUNNING',
      start: 'START',
      withdraw: 'RETURN COINS',
      big: 'BIG',
      small: 'SMALL',
      compare: 'DOUBLE OR NOTHING',
      resetBet: 'Reset bets and refund CREDIT',
      walletEmpty: 'Your coin box is empty. Play games or watch others play to earn coins.',
    }
  }
  if (locale === 'ja') {
    return {
      addBet: (position: number) => `${position} 番の絵柄にコインを1枚追加`,
      collectPrize: '中央の賞金をジャックポットへ移す',
      creditEmpty: 'CREDITがありません。上のCREDIT表示を押してコインを入れてください。',
      insertCredit: '現在のランクに応じた単位でコイン箱から投入',
      luckyResult: (payout: number) => `マリオのラッキー3連続回転完了：合計${payout}点。`,
      placeBet: '先に下の絵柄へコインを1枚以上入れてください。',
      result: (position: number | null, payout: number, multiplier: number) =>
        position === null
          ? '対応しない絵柄で停止。今回は当たりなし。'
          : payout > 0
            ? `${position} 番 ×${multiplier} が当たり：${payout}点。次のラウンド開始時にCREDITへ移動します。`
            : `${position} 番で停止。今回は当たりなし。`,
      running: '回転中',
      start: '開始',
      withdraw: 'コインを戻す',
      big: '大',
      small: '小',
      compare: '大小勝負',
      resetBet: 'ベットをリセットしてCREDITへ戻す',
      walletEmpty: 'コイン箱の残高が不足しています。ゲームを遊ぶか、ほかの人のプレイを見てコインを獲得できます。',
    }
  }
  return {
    addBet: (position: number) => `第 ${position} 个图案增加 1 个游戏币`,
    collectPrize: '将中央奖金转入奖池',
    creditEmpty: 'CREDIT 不足，请先点击顶部 CREDIT 投入游戏币。',
    insertCredit: '按当前段位从游戏币箱投入一档游戏币',
    luckyResult: (payout: number) => `马里奥幸运三连转完成，共获得 ${payout} 分`,
    placeBet: '请先点击下方图案，至少投入 1 个游戏币。',
    result: (position: number | null, payout: number, multiplier: number) =>
      position === null
        ? '停在未对应图案，本次未中奖'
        : payout > 0
          ? `第 ${position} 格 ×${multiplier} 中奖 ${payout} 分，下局开始时转入 CREDIT`
          : `停在第 ${position} 格，本次未中奖`,
    running: '转动中',
    start: '开始',
    withdraw: '退币',
    big: '大',
    small: '小',
    compare: '比大小',
    resetBet: '清空下注并退回 CREDIT',
    walletEmpty: '游戏币箱余额不足，玩游戏或看别人玩可以获得游戏币。',
  }
}

function getBackLabel(locale: Locale) {
  if (locale === 'zh-TW') return '返回首頁'
  if (locale === 'en') return 'Back to Home'
  if (locale === 'ja') return 'ホームに戻る'
  return '返回首页'
}




