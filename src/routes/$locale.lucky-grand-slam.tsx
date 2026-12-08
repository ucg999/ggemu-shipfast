import { Link, createFileRoute } from '@tanstack/react-router'
import { useMemberGameplayRunning } from '#/components/member-playtime-tracker'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

import { HomeCoinBag, useGlobalCoinBalance } from '#/components/home/coin-rewards'
import { CoinMachineWelcome } from '#/components/coin-machine-welcome'
import { SiteLayout } from '#/components/site-layout'
import type { Locale } from '#/lib/ggemu'
import { addCoinBalance, getCoinRank, readCoinBalance, spendCoinBalance } from '#/lib/coin-wallet'
import { createSpinAudioClock } from '#/lib/spin-audio-clock'
import { normalizeLocale } from '#/lib/i18n'
import { getLocalizedSeoLinks, getSeoOrigin } from '#/lib/seo'

const COIN_CHALLENGE_STORAGE_KEY = 'retro-games-lucky-grand-slam-machine'
const COIN_CHALLENGE_RTP_STORAGE_KEY = 'retro-games-lucky-grand-slam-rtp-ledger'
const BAR_50_LIGHT_INDEX = 18
const BAR_100_LIGHT_INDEX = 4
const BAR_25_LIGHT_INDEX = 11
const PENALTY_LIGHT_INDEX = 25
const LUCKY_LIGHT_INDEX = 8
const SPECIAL_FEATURES_ENABLED = false
const CHALLENGE_OPTION_COUNT = 9
const MAIN_SPIN_DURATION_MS = 5000
const MAX_MACHINE_CREDITS = 99_999
const BOTTOM_OPTION_ORDER = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const
const OPTION_PAYOUT_MULTIPLIERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const

// Weights belong to outcome categories, not individual symbols or bet patterns.
const LANDING_GROUPS = [
  {
    name: 'all',
    weight: 100,
    cells: Array.from({ length: 28 }, (_, index) => index),
  },
] as const

const TRACK_LIGHTS = createTrackLights()
const LEFT_COMPARE_LIGHTS = TRACK_LIGHTS
  .map((light, index) => ({ light, index }))
  .filter(({ light }) => Math.abs(light.x - 15.92) < 0.1)
  .map(({ index }) => index)
const RIGHT_COMPARE_LIGHTS = TRACK_LIGHTS
  .map((light, index) => ({ light, index }))
  .filter(({ light }) => Math.abs(light.x - 83.44) < 0.1)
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
}

type LuckyGrandSlamPanel = 'wan' | 'dots' | 'bamboo'

type MahjongReelRun = {
  id: number
  tiles: Array<string>
  durationMs: number
}

type ListeningHandKind = 'ordinary' | 'grand-slam'

export const Route = createFileRoute('/$locale/lucky-grand-slam')({
  validateSearch: (search: Record<string, unknown>): CoinChallengeSearch => ({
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
            path: '/lucky-grand-slam',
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
  component: CoinChallengePage,
})

function chooseModeTarget(
  _mode: 'gold' | 'ghost',
  completedRounds: number,
  suggestedTarget: number,
  _bets: Array<number>,
  random = Math.random,
) {
  const exits = [BAR_50_LIGHT_INDEX, BAR_25_LIGHT_INDEX, LUCKY_LIGHT_INDEX, PENALTY_LIGHT_INDEX]
  // Equal overall odds for 0, 1, 2, or 3 regular spins before the exit spin.
  // Conditional exit odds are 1/4, 1/3, 1/2, then guaranteed.
  const shouldExit = completedRounds >= 3 ||
    random() < 1 / (4 - Math.max(0, completedRounds))
  if (shouldExit) return exits[Math.floor(random() * exits.length)]

  // Count spins, including unwagered symbols, rather than successful payouts.
  const candidates = TRACK_LIGHTS
    .map((light, index) => ({ ...light, index }))
    .filter(light => !exits.includes(light.index) && light.option !== null)
  if (candidates.some(light => light.index === suggestedTarget)) return suggestedTarget
  return candidates[Math.floor(random() * candidates.length)]?.index ?? exits[0]
}

function CoinChallengePage() {
  const { locale } = Route.useParams()
  const { embed } = Route.useSearch()
  const lang = normalizeLocale(locale)
  const title = getCoinChallengeTitle(lang)
  const copy = getCoinChallengeCopy(lang)
  const globalCoins = useGlobalCoinBalance()
  const [machine, setMachine] = useState<CoinChallengeState>(() =>
    createEmptyChallengeState(),
  )
  const [activeLight, setActiveLight] = useState(0)
  const [panel, setPanel] = useState<LuckyGrandSlamPanel>('wan')
  const [reelTiles, setReelTiles] = useState<Array<string>>(['白板', '白板', '白板'])
  const [reelRuns, setReelRuns] = useState<Array<MahjongReelRun | null>>([null, null, null])
  const [diceValue, setDiceValue] = useState<number | null>(null)
  const [listeningTiles, setListeningTiles] = useState<Array<string>>([])
  const [listeningHandKind, setListeningHandKind] = useState<ListeningHandKind | null>(null)
  const [listeningWaitTiles, setListeningWaitTiles] = useState<Array<string>>([])
  const [listeningFan, setListeningFan] = useState(0)
  const [winningReelIndexes, setWinningReelIndexes] = useState<Array<number>>([])
  const [gameMode, setGameMode] = useState<'normal' | 'gold' | 'ghost'>('normal')
  const [modeRounds, setModeRounds] = useState(0)
  const [luckyLitLights, setLuckyLitLights] = useState<Array<number>>([])
  const [winningLight, setWinningLight] = useState<number | null>(null)
  const [specialCellEffect, setSpecialCellEffect] = useState<'lucky' | 'penalty' | 'jackpot' | null>(null)
  const [shouldResetAllBets, setShouldResetAllBets] = useState(false)
  const [isSpinning, setIsSpinning] = useState(false)
  useMemberGameplayRunning(isSpinning)
  const [, setRoundWin] = useState(0)
  const [collectibleWin, setCollectibleWin] = useState(0)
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
  const transferTimerRef = useRef<number | null>(null)
  const reelTimerRef = useRef<number | null>(null)
  const reelWinFlashTimerRef = useRef<number | null>(null)
  const listeningTimerRef = useRef<number | null>(null)
  const listeningPayoutTimerRef = useRef<number | null>(null)
  const comparePreviewTimerRef = useRef<number | null>(null)
  const creditHoldTimeoutRef = useRef<number | null>(null)
  const creditHoldIntervalRef = useRef<number | null>(null)
  const betHoldTimeoutRef = useRef<number | null>(null)
  const betHoldIntervalRef = useRef<number | null>(null)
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
  const winAudioSourceRef = useRef<MediaElementAudioSourceNode | null>(null)
  const winAudioGainRef = useRef<GainNode | null>(null)
  const winAudioAltSourceRef = useRef<MediaElementAudioSourceNode | null>(null)
  const winAudioAltGainRef = useRef<GainNode | null>(null)
  const luckyAudioRef = useRef<HTMLAudioElement | null>(null)
  const penaltyAudioRef = useRef<HTMLAudioElement | null>(null)
  const jackpotAudioRef = useRef<HTMLAudioElement | null>(null)
  const poolAudioRef = useRef<HTMLAudioElement | null>(null)
  const modeEntryAudioRef = useRef<HTMLAudioElement | null>(null)
  const ghostEntryAudioRef = useRef<HTMLAudioElement | null>(null)
  const machineRef = useRef<CoinChallengeState>(createEmptyChallengeState())
  const collectibleWinRef = useRef(0)
  const diceValueRef = useRef(0)
  const listeningFreeSpinActiveRef = useRef(false)
  const gameModeRef = useRef(gameMode)
  const storageInitializedRef = useRef(false)
  gameModeRef.current = gameMode
  shouldResetAllBetsRef.current = shouldResetAllBets

  useEffect(() => {
    const panelImages = [
      '/lucky-grand-slam-board.jpg',
      '/lucky-grand-slam-dots-board.jpg',
      '/lucky-grand-slam-bamboo-board.jpg',
      '/lucky-grand-slam-tiles/白板.png',
      ...(['万', '筒', '条'] as const).flatMap((suit) =>
        Array.from({ length: 9 }, (_, index) =>
          `/lucky-grand-slam-tiles/${index + 1}${suit}.png`)),
    ].map((src) => {
      const image = new Image()
      image.src = src
      return image
    })
    return () => panelImages.forEach((image) => { image.src = '' })
  }, [])

  useEffect(() => () => {
    if (reelTimerRef.current !== null) window.clearTimeout(reelTimerRef.current)
    if (reelWinFlashTimerRef.current !== null) window.clearTimeout(reelWinFlashTimerRef.current)
    if (listeningTimerRef.current !== null) window.clearTimeout(listeningTimerRef.current)
    if (listeningPayoutTimerRef.current !== null) window.clearInterval(listeningPayoutTimerRef.current)
    reelTimerRef.current = null
    reelWinFlashTimerRef.current = null
    listeningTimerRef.current = null
    listeningPayoutTimerRef.current = null
    listeningFreeSpinActiveRef.current = false
  }, [])

  useEffect(() => {
    if (!isSpinning) return
    const hasActiveAnimation = Boolean(
      spinClockRef.current ||
      spinTimerRef.current !== null ||
      reelTimerRef.current !== null ||
      listeningTimerRef.current !== null ||
      listeningPayoutTimerRef.current !== null,
    )
    if (hasActiveAnimation) return

    setReelRuns([null, null, null])
    setWinningReelIndexes([])
    setListeningTiles([])
    setListeningHandKind(null)
    setListeningWaitTiles([])
    setListeningFan(0)
    diceValueRef.current = 0
    setDiceValue(null)
    listeningFreeSpinActiveRef.current = false
    setIsSpinning(false)
  }, [isSpinning, reelRuns])

  useEffect(() => {
    if (
      isSpinning ||
      listeningFreeSpinActiveRef.current ||
      listeningWaitTiles.length === 0 ||
      listeningFan <= 0 ||
      reelRuns.some(Boolean)
    ) return

    listeningFreeSpinActiveRef.current = true
    listeningTimerRef.current = window.setTimeout(() => {
      listeningTimerRef.current = null
      startListeningFreeSpins(listeningWaitTiles, listeningFan, Math.max(1, diceValue ?? 0), panel)
    }, 300)
  }, [diceValue, isSpinning, listeningFan, listeningWaitTiles, panel, reelRuns])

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
    const rankCreditUnit = getRankCreditUnit(readCoinBalance())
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
      spinClockRef.current?.stop()
      spinClockRef.current = null
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current)
        spinTimerRef.current = null
      }
      if (transferTimerRef.current !== null) {
        window.clearInterval(transferTimerRef.current)
        transferTimerRef.current = null
      }
      if (listeningPayoutTimerRef.current !== null) {
        window.clearInterval(listeningPayoutTimerRef.current)
        listeningPayoutTimerRef.current = null
      }
      if (comparePreviewTimerRef.current !== null) {
        window.clearInterval(comparePreviewTimerRef.current)
        comparePreviewTimerRef.current = null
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
    }
    window.addEventListener('pagehide', cashOutOnExit)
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
    luckyAudioRef.current = new Audio('/coin-challenge-lucky.mp3')
    luckyAudioRef.current.preload = 'auto'
    luckyAudioRef.current.volume = 1
    penaltyAudioRef.current = new Audio('/coin-challenge-penalty.mp3')
    penaltyAudioRef.current.preload = 'auto'
    penaltyAudioRef.current.volume = 1
    jackpotAudioRef.current = new Audio('/coin-challenge-jackpot.mp3')
    jackpotAudioRef.current.preload = 'auto'
    jackpotAudioRef.current.volume = 1
    poolAudioRef.current = new Audio('/coin-challenge-pool.mp3')
    poolAudioRef.current.preload = 'auto'
    modeEntryAudioRef.current = new Audio('/coin-challenge-mode-entry.mp3')
    modeEntryAudioRef.current.preload = 'auto'
    ghostEntryAudioRef.current = new Audio('/coin-challenge-ghost-entry.mp3')
    ghostEntryAudioRef.current.preload = 'auto'

    return () => {
      window.removeEventListener('pagehide', cashOutOnExit)
      cashOutOnExit()
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current)
      }
      if (transferTimerRef.current !== null) {
        window.clearInterval(transferTimerRef.current)
      }
      if (listeningPayoutTimerRef.current !== null) {
        window.clearInterval(listeningPayoutTimerRef.current)
      }
      if (comparePreviewTimerRef.current !== null) {
        window.clearInterval(comparePreviewTimerRef.current)
      }
      window.speechSynthesis?.cancel()
      stopCreditHold()
      stopBetHold()
      if (audioContextRef.current) {
        void audioContextRef.current.close()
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
      poolAudioRef.current?.pause()
      poolAudioRef.current = null
      modeEntryAudioRef.current?.pause()
      if (modeEntryAudioRef.current) modeEntryAudioRef.current.onended = null
      modeEntryAudioRef.current = null
      ghostEntryAudioRef.current?.pause()
      if (ghostEntryAudioRef.current) ghostEntryAudioRef.current.onended = null
      ghostEntryAudioRef.current = null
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
  ) {
    setMachine((current) => {
      const next = update(current)
      machineRef.current = next
      saveCoinChallengeState(next)
      return next
    })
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
      winAudio.currentTime = 0
      winAudio.onended = () => setWinningLight(null)
      void winAudio.play().catch(() => {
        safelyRunAudio(() => {
        const fallbackAudio = useAlternate ? winAudioRef.current : winAudioAltRef.current
        if (!fallbackAudio) return
        fallbackAudio.volume = 1
        fallbackAudio.currentTime = 0
        fallbackAudio.onended = () => setWinningLight(null)
        void fallbackAudio.play().catch(() => {
          // Winning remains visible when the browser blocks all audio playback.
        })
        })
      })
    }
    })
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
    audio.currentTime = 0
    void audio.play().catch(() => {
      // The lucky animation remains visible if audio playback is blocked.
    })
    } catch {
      // Audio must never interrupt round settlement.
    }
  }

  function playPenaltyAudio() {
    const audio = penaltyAudioRef.current
    if (!audio) return
    try {
    safelyRunAudio(() => window.speechSynthesis?.cancel())
    audio.currentTime = 0
    void audio.play().catch(() => {
      // The penalty animation remains visible if audio playback is blocked.
    })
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
    audio.currentTime = 0
    audio.onended = () => setSpecialCellEffect(null)
    void audio.play().catch(() => setSpecialCellEffect(null))
    } catch {
      setSpecialCellEffect(null)
    }
  }

  function stopCelebrationAudio() {
    for (const audio of [winAudioRef.current, winAudioAltRef.current, luckyAudioRef.current, penaltyAudioRef.current, jackpotAudioRef.current, modeEntryAudioRef.current, ghostEntryAudioRef.current]) {
      if (!audio) continue
      audio.onended = null
      try {
        audio.pause()
        audio.currentTime = 0
      } catch {
        // Keep controls usable even when media playback is unavailable.
      }
    }
    if (!isSpinning) {
      setWinningLight(null)
      setSpecialCellEffect(null)
    }
  }

  function playPoolAudio() {
    safelyRunAudio(() => {
    const poolAudio = poolAudioRef.current
    if (!poolAudio) return
    poolAudio.currentTime = 0
    void poolAudio.play().catch(() => {
      // Prize-pool actions remain usable when the browser blocks audio.
    })
    })
  }

  function playWinAudio(announceMahjongWin = false) {
    safelyRunAudio(() => {
      const winAudio = winAudioRef.current
      if (winAudio) {
        winAudio.volume = 1
        winAudio.currentTime = 0
        void winAudio.play().catch(() => {
          const fallbackAudio = winAudioAltRef.current
          if (!fallbackAudio) return
          fallbackAudio.volume = 1
          fallbackAudio.currentTime = 0
          void fallbackAudio.play().catch(() => {})
        })
      }

      if (announceMahjongWin && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
        const announcement = new SpeechSynthesisUtterance('你中奖了')
        announcement.lang = 'zh-CN'
        announcement.rate = 0.9
        announcement.pitch = 1.08
        announcement.volume = 1
        window.speechSynthesis.speak(announcement)
      }
    })
  }

  function addSavedDicePoint() {
    setDiceValue((current) => {
      const next = Math.min(6, (current ?? 0) + 1)
      diceValueRef.current = next
      return next
    })
  }

  function spinMahjongReels(activePanel: LuckyGrandSlamPanel, durationMs: number) {
    const suit = activePanel === 'dots' ? '筒' : activePanel === 'bamboo' ? '条' : '万'
    const results = Array.from({ length: 3 }, () => Math.floor(Math.random() * 9) + 1)
    const stopGapMs = Math.min(420, Math.max(180, Math.floor(durationMs * 0.09)))
    const runs = results.map((result, reelIndex) => ({
      id: Date.now() + reelIndex,
      durationMs: Math.max(700, durationMs - stopGapMs * (2 - reelIndex)),
      tiles: [
        reelTiles[reelIndex] ?? '白板',
        ...Array.from({ length: 27 }, (_, index) => `${(index + reelIndex * 3) % 9 + 1}${suit}`),
        `${result}${suit}`,
      ],
    }))
    if (reelTimerRef.current !== null) window.clearTimeout(reelTimerRef.current)
    if (reelWinFlashTimerRef.current !== null) window.clearTimeout(reelWinFlashTimerRef.current)
    setWinningReelIndexes([])
    setReelRuns(runs)
    reelTimerRef.current = window.setTimeout(() => {
      setReelTiles(results.map((result) => `${result}${suit}`))
      setReelRuns([null, null, null])
      const sorted = [...results].sort((first, second) => first - second)
      const isTriplet = sorted[0] === sorted[1] && sorted[1] === sorted[2]
      const isStraight = sorted[1] === sorted[0] + 1 && sorted[2] === sorted[1] + 1
      if (isTriplet || isStraight) {
        const reelPrize = isTriplet ? 100 : 50
        const latestLedger = readRtpLedger()
        saveRtpLedger({ ...latestLedger, paid: latestLedger.paid + reelPrize })
        setRoundWin((current) => Math.min(999, current + reelPrize))
        setCollectibleWin((current) => Math.min(9999, current + reelPrize))
        setWinningReelIndexes([0, 1, 2])
        addSavedDicePoint()
        playWinAudio()
      }
      reelTimerRef.current = null
    }, durationMs)
  }

  function startListeningFreeSpins(waitTiles: Array<string>, fan: number, initialSpins: number, activePanel: LuckyGrandSlamPanel) {
    void activePanel
    const pool = [
      ...(['万', '筒', '条'] as const).flatMap((suit) =>
        Array.from({ length: 9 }, (_, index) => `${index + 1}${suit}`)),
      '东方', '南方', '西方', '北方', '红中', '发财', '白板',
    ]
    setIsSpinning(true)
    const runAttempt = (spinsRemaining: number) => {
      if (spinsRemaining <= 0) {
        diceValueRef.current = 0; setDiceValue(null); setListeningTiles([]); setListeningHandKind(null); setListeningWaitTiles([]); setListeningFan(0); setIsSpinning(false); listeningFreeSpinActiveRef.current = false
        return
      }
      diceValueRef.current = spinsRemaining; setDiceValue(spinsRemaining); setWinningReelIndexes([])
      const result = pool[Math.floor(Math.random() * pool.length)]
      const durationMs = 1800
      setReelRuns([
        null,
        {
          id: Date.now(),
          durationMs,
          tiles: [
            reelTiles[1] ?? '白板',
            ...Array.from({ length: 20 }, (_, index) => pool[(index + 3) % pool.length]),
            result,
          ],
        },
        null,
      ])
      if (reelTimerRef.current !== null) window.clearTimeout(reelTimerRef.current)
      reelTimerRef.current = window.setTimeout(() => {
        setReelTiles((current) => [current[0] ?? '白板', result, current[2] ?? '白板'])
        setReelRuns([null, null, null]); reelTimerRef.current = null
        const winningIndexes = waitTiles.includes(result) ? [1] : []
        if (winningIndexes.length > 0) {
          const payout = fan * spinsRemaining
          setWinningReelIndexes(winningIndexes)
          const latestLedger = readRtpLedger()
          saveRtpLedger({ ...latestLedger, paid: latestLedger.paid + payout })
          playWinAudio(true)
          let awarded = 0
          const payoutStep = Math.max(1, Math.ceil(payout / 80))
          if (listeningPayoutTimerRef.current !== null) window.clearInterval(listeningPayoutTimerRef.current)
          listeningPayoutTimerRef.current = window.setInterval(() => {
            const awardNow = Math.min(payoutStep, payout - awarded)
            awarded += awardNow
            setRoundWin((current) => Math.min(999, current + awardNow))
            setCollectibleWin((current) => Math.min(9999, current + awardNow))
            if (awarded < payout) return

            if (listeningPayoutTimerRef.current !== null) {
              window.clearInterval(listeningPayoutTimerRef.current)
              listeningPayoutTimerRef.current = null
            }
            setListeningTiles([])
            setListeningHandKind(null)
            setListeningWaitTiles([])
            setListeningFan(0)
            diceValueRef.current = 0
            setDiceValue(null)
            listeningFreeSpinActiveRef.current = false
            setIsSpinning(false)
          }, 50)
          return
        }
        const nextSpins = spinsRemaining - 1
        diceValueRef.current = nextSpins; setDiceValue(nextSpins > 0 ? nextSpins : null)
        if (nextSpins > 0) listeningTimerRef.current = window.setTimeout(() => { listeningTimerRef.current = null; runAttempt(nextSpins) }, 260)
        else { setListeningTiles([]); setListeningHandKind(null); setListeningWaitTiles([]); setListeningFan(0); setIsSpinning(false); listeningFreeSpinActiveRef.current = false }
      }, durationMs)
    }
    runAttempt(initialSpins)
  }

  function triggerListeningOpportunity(
    lightIndex: number,
    activePanel: LuckyGrandSlamPanel,
    roundBets: ReadonlyArray<number>,
  ) {
    const windTiles: Record<number, string> = { 0: '北方', 8: '东方', 14: '南方', 22: '西方' }
    const wind = windTiles[lightIndex]
    const numberTiles: Record<number, number> = { 5: 9, 12: 7, 19: 9, 26: 8 }
    const listeningNumber = numberTiles[lightIndex]
    const hasRequiredNumberBet = listeningNumber === 7
      ? (roundBets[6] ?? 0) > 0
      : listeningNumber === 8
        ? (roundBets[7] ?? 0) > 0
        : Boolean(listeningNumber)
    const isListeningTrigger = Boolean(wind) || hasRequiredNumberBet ||
      lightIndex === BAR_100_LIGHT_INDEX ||
      lightIndex === BAR_50_LIGHT_INDEX

    if (!isListeningTrigger) {
      setListeningTiles([])
      setListeningHandKind(null)
      setListeningWaitTiles([])
      setListeningFan(0)
      setWinningReelIndexes([])
      return
    }

    if (wind || (listeningNumber && hasRequiredNumberBet)) {
      const suit = activePanel === 'dots' ? '筒' : activePanel === 'bamboo' ? '条' : '万'
      const otherSuits = suit === '万' ? ['筒', '条'] : suit === '筒' ? ['万', '条'] : ['万', '筒']
      const ordinaryWaitTile = wind ?? `${Math.floor(Math.random() * 9) + 1}${suit}`
      const ordinaryHands = [
        [
          `1${suit}`, `2${suit}`, `3${suit}`,
          `4${suit}`, `5${suit}`, `6${suit}`,
          `2${otherSuits[0]}`, `3${otherSuits[0]}`, `4${otherSuits[0]}`,
          `6${otherSuits[1]}`, `7${otherSuits[1]}`, `8${otherSuits[1]}`,
          ordinaryWaitTile,
        ],
        [
          `2${suit}`, `3${suit}`, `4${suit}`,
          `5${suit}`, `6${suit}`, `7${suit}`,
          `3${otherSuits[0]}`, `4${otherSuits[0]}`, `5${otherSuits[0]}`,
          `7${otherSuits[1]}`, `8${otherSuits[1]}`, `9${otherSuits[1]}`,
          ordinaryWaitTile,
        ],
        [
          `1${suit}`, `1${suit}`, `1${suit}`,
          `3${otherSuits[0]}`, `3${otherSuits[0]}`, `3${otherSuits[0]}`,
          `7${otherSuits[1]}`, `7${otherSuits[1]}`, `7${otherSuits[1]}`,
          `4${suit}`, `5${suit}`, `6${suit}`,
          ordinaryWaitTile,
        ],
        [
          `2${suit}`, `2${suit}`, `2${suit}`,
          `5${suit}`, `5${suit}`, `5${suit}`,
          `8${otherSuits[0]}`, `8${otherSuits[0]}`, `8${otherSuits[0]}`,
          `1${otherSuits[1]}`, `2${otherSuits[1]}`, `3${otherSuits[1]}`,
          ordinaryWaitTile,
        ],
        [
          `3${suit}`, `4${suit}`, `5${suit}`,
          `6${suit}`, `7${suit}`, `8${suit}`,
          `1${otherSuits[0]}`, `1${otherSuits[0]}`, `1${otherSuits[0]}`,
          `9${otherSuits[1]}`, `9${otherSuits[1]}`, `9${otherSuits[1]}`,
          ordinaryWaitTile,
        ],
      ]
      setListeningTiles(ordinaryHands[Math.floor(Math.random() * ordinaryHands.length)])
      setListeningHandKind('ordinary')
      setListeningWaitTiles([ordinaryWaitTile])
      setListeningFan(10)
      return
    }
    if (lightIndex === BAR_100_LIGHT_INDEX || lightIndex === BAR_50_LIGHT_INDEX) {
      const grandSlamHands = [
        {
          tiles: ['1万', '9万', '1筒', '9筒', '1条', '9条', '东方', '南方', '西方', '北方', '红中', '发财', '白板'],
          waits: ['1万', '9万', '1筒', '9筒', '1条', '9条', '东方', '南方', '西方', '北方', '红中', '发财', '白板'],
        },
        {
          tiles: ['东方', '东方', '西方', '西方', '西方', '红中', '红中', '红中', '发财', '发财', '白板', '白板', '白板'],
          waits: ['发财'],
        },
        {
          tiles: ['5万', '东方', '东方', '东方', '南方', '南方', '南方', '西方', '西方', '西方', '北方', '北方', '北方'],
          waits: ['5万'],
        },
        {
          tiles: ['2筒', '2筒', '3筒', '3筒', '4筒', '4筒', '5筒', '5筒', '6筒', '6筒', '7筒', '7筒', '8筒'],
          waits: ['8筒'],
        },
      ]
      const hand = grandSlamHands[Math.floor(Math.random() * grandSlamHands.length)]
      setListeningTiles(hand.tiles)
      setListeningHandKind('grand-slam')
      setListeningWaitTiles(hand.waits)
      setListeningFan(80)
    }
  }

  function handleCollectPrize() {
    if (isSpinning || isWithdrawing || compareMode || poolTransferDisplay || collectibleWin < 1) return
    const amount = collectibleWin
    const startingPool = machine.bonusWin
    const finalPool = Math.min(9999, startingPool + amount)
    const frames = Math.min(60, amount)
    let frame = 0

    playPoolAudio()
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
    const latestMachine = readCoinChallengeState()
    autoRankRefillEnabledRef.current = true
    const creditAmount = 1
    if (latestMachine.credits + creditAmount > MAX_MACHINE_CREDITS || !spendCoinBalance(creditAmount)) {
      stopCreditHold()
      return
    }

    const coinDropAudio = coinDropAudioRef.current
    safelyRunAudio(() => {
    if (coinDropAudio) {
      coinDropAudio.currentTime = 0
      void coinDropAudio.play().catch(() => {
        // Coin insertion remains usable when the browser blocks audio.
      })
    }

    })
    updateMachine((current) => ({
      ...current,
      credits: Math.min(MAX_MACHINE_CREDITS, current.credits + creditAmount),
    }))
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
        if (context.state === 'suspended') void context.resume().catch(() => {})
      }

      for (const audio of [
        coinDropAudioRef.current,
        withdrawAudioRef.current,
        winAudioRef.current,
        winAudioAltRef.current,
        luckyAudioRef.current,
        penaltyAudioRef.current,
        jackpotAudioRef.current,
        poolAudioRef.current,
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
    const latestMachine = readCoinChallengeState()
    if (latestMachine.credits + amount > MAX_MACHINE_CREDITS || !spendCoinBalance(amount)) {
      return
    }
    autoRankRefillEnabledRef.current = true
    safelyRunAudio(() => {
      const audio = coinDropAudioRef.current
      if (audio) {
        audio.currentTime = 0
        void audio.play().catch(() => {})
      }
    })
    updateMachine(current => ({
      ...current,
      credits: Math.min(MAX_MACHINE_CREDITS, current.credits + amount),
    }))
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
          withdrawAudio.currentTime = 0
          void withdrawAudio.play().catch(() => {})
        }
      })
      if (refund > 0) addCoinBalance(refund)
      collectibleWinRef.current = 0
      setCollectibleWin(0)
      setRoundWin(0)
      updateMachine((current) => ({ ...current, credits: 0, bonusWin: 0 }))
      setGameMode('normal')
      setModeRounds(0)
      setWinningLight(null)
      return
    }
    const prizeCoins = machine.bonusWin + collectibleWin
    const withdrawPrizeOnly = prizeCoins > 0
    const totalCoins = withdrawPrizeOnly ? prizeCoins : machine.credits
    if (isSpinning || compareMode || isWithdrawing || poolTransferDisplay || creditTransferDisplay || totalCoins < 1) return
    autoRankRefillEnabledRef.current = false
    setIsWithdrawing(true)
    safelyRunAudio(() => {
    winAudioRef.current?.pause()
    if (winAudioRef.current) winAudioRef.current.currentTime = 0
    winAudioAltRef.current?.pause()
    if (winAudioAltRef.current) winAudioAltRef.current.currentTime = 0
    setWinningLight(null)
    const withdrawAudio = withdrawAudioRef.current
    if (withdrawAudio) {
      withdrawAudio.currentTime = 0
      void withdrawAudio.play().catch(() => {
        // Withdrawal remains usable when the browser blocks audio.
      })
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
    if (transferTimerRef.current !== null) window.clearInterval(transferTimerRef.current)
    transferTimerRef.current = window.setInterval(() => {
      const remaining = remainingCredits + remainingPool + remainingPending
      if (remaining < 1) {
        if (transferTimerRef.current !== null) window.clearInterval(transferTimerRef.current)
        transferTimerRef.current = null
        safelyRunAudio(() => {
          withdrawAudioRef.current?.pause()
          if (withdrawAudioRef.current) withdrawAudioRef.current.currentTime = 0
        })
        setIsWithdrawing(false)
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
        }))
      }
      addCoinBalance(pendingStep + poolStep + creditStep)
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
    if (!compareMode || isSpinning) return
    if (comparePreviewTimerRef.current !== null) {
      window.clearInterval(comparePreviewTimerRef.current)
      comparePreviewTimerRef.current = null
    }
    setIsSpinning(true)
    let step = 0
    const compareStake = collectibleWin
    const playerWins = Math.random() < 0.45
    const finalSide = playerWins ? choice : choice === 'big' ? 'small' : 'big'
    const animate = () => {
      const side = step % 2 === 0 ? 'big' : 'small'
      setLuckyLitLights(side === 'big' ? LEFT_COMPARE_LIGHTS : RIGHT_COMPARE_LIGHTS)
      playTrackTick(step > 10)
      step += 1
      if (step >= 16) {
        setLuckyLitLights(finalSide === 'big' ? LEFT_COMPARE_LIGHTS : RIGHT_COMPARE_LIGHTS)
        setRoundWin(playerWins ? Math.min(999, compareStake * 2) : 0)
        setCollectibleWin(playerWins ? Math.min(9999, compareStake * 2) : 0)
        setCompareMode(false)
        setIsSpinning(false)
        spinTimerRef.current = window.setTimeout(() => setLuckyLitLights([]), 900)
        return
      }
      spinTimerRef.current = window.setTimeout(animate, 55 + step * 15)
    }
    animate()
  }

  function handleBet(index: number) {
    if (gameMode !== 'normal') return
    if (isSpinning || compareMode || poolTransferDisplay || creditTransferDisplay) return
    const resetAllBets = shouldResetAllBetsRef.current
    const currentMachine = machineRef.current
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

  function handleStart() {
    if (isSpinning || compareMode || poolTransferDisplay || creditTransferDisplay) return
    safelyRunAudio(() => {
    winAudioRef.current?.pause()
    if (winAudioRef.current) {
      winAudioRef.current.currentTime = 0
      winAudioRef.current.onended = null
    }
    winAudioAltRef.current?.pause()
    if (winAudioAltRef.current) {
      winAudioAltRef.current.currentTime = 0
      winAudioAltRef.current.onended = null
    }
    for (const specialAudio of [luckyAudioRef.current, penaltyAudioRef.current, jackpotAudioRef.current, modeEntryAudioRef.current, ghostEntryAudioRef.current]) {
      specialAudio?.pause()
      if (specialAudio) {
        specialAudio.currentTime = 0
        specialAudio.onended = null
      }
    }
    setWinningLight(null)
    setSpecialCellEffect(null)
    window.speechSynthesis?.cancel()
    })

    let roundBets = machine.bets
    let usedAutomaticBet = false
    if (!roundBets.some((value) => value > 0)) {
      if (gameMode !== 'normal') return
      if (machine.credits < 1) {
        showCreditEmptyOnce()
        return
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

    const totalBet = roundBets.reduce((sum, value) => sum + value, 0)
    const freeModeSpin = gameMode === 'ghost' || (gameMode === 'gold' && modeRounds === 0)
    const repeatBetCost = !freeModeSpin && shouldResetAllBets && !usedAutomaticBet ? totalBet : 0
    if (machine.credits < repeatBetCost) {
      showCreditEmptyOnce()
      return
    }
    const mainSpinDurationMs = MAIN_SPIN_DURATION_MS / 0.9
    const runningLightsDurationMs = mainSpinDurationMs - 350
    spinMahjongReels(panel, runningLightsDurationMs)
    const carriedWin = collectibleWin
    if (carriedWin > 0) {
      playPoolAudio()
      updateMachine((current) => ({
        ...current,
        bonusWin: Math.min(9999, current.bonusWin + carriedWin),
      }))
      collectibleWinRef.current = 0
      setCollectibleWin(0)
      setRoundWin(0)
    }
    const rtpLedger = readRtpLedger()
    const nextTotalWagered = rtpLedger.wagered + (freeModeSpin ? 0 : totalBet)
    saveRtpLedger({ ...rtpLedger, wagered: nextTotalWagered })

    updateMachine((current) => ({
      bets: roundBets,
      bonusWin: current.bonusWin,
      credits: Math.max(0, current.credits - repeatBetCost),
    }))

    const normalTarget = chooseStandardTarget(roundBets)
    const exitLights = [BAR_50_LIGHT_INDEX, BAR_25_LIGHT_INDEX, LUCKY_LIGHT_INDEX, PENALTY_LIGHT_INDEX]
    const target = gameMode === 'normal'
      ? normalTarget
      : chooseModeTarget(gameMode, modeRounds, normalTarget, roundBets)
    const outcome = TRACK_LIGHTS[target]
    const trackLength = TRACK_LIGHTS.length
    const distance = (target - activeLight + trackLength) % trackLength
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

    setIsSpinning(true)
    setLuckyLitLights([])
    setWinningLight(null)

    const advance = () => {
      const elapsed = spinClockRef.current?.elapsed() ?? 0
      while (completedSteps < totalSteps && elapsed >= stepTimes[completedSteps]) {
        completedSteps += 1
      }
      setActiveLight((activeLight + completedSteps) % trackLength)

      if (completedSteps >= totalSteps) {
        spinClockRef.current?.stop()
        spinClockRef.current = null
        const nextPanel = getNextPanel(panel, target)
        if (nextPanel !== panel) setPanel(nextPanel)
        triggerListeningOpportunity(target, panel, roundBets)
        if (gameMode !== 'normal') {
          if (exitLights.includes(target)) {
            finishRound(0, 0, 0, target)
            setGameMode('normal')
            setModeRounds(0)
            setWinningLight(target)
          } else {
            const option = outcome.option
            if (option === null) {
              finishRound(0, 0, 0, target)
              return
            }
            setModeRounds((current) => current + 1)
            finishRound(roundBets[option] * outcome.multiplier, option, outcome.multiplier, target)
          }
          return
        }
        if (SPECIAL_FEATURES_ENABLED && (target === BAR_50_LIGHT_INDEX || target === BAR_25_LIGHT_INDEX)) {
          setGameMode(target === BAR_50_LIGHT_INDEX ? 'gold' : 'ghost')
          setModeRounds(0)
          finishRound(0, 0, 0, target)
          setWinningLight(target)
          const entryAudio = target === BAR_50_LIGHT_INDEX
            ? modeEntryAudioRef.current
            : ghostEntryAudioRef.current
          if (entryAudio) {
            safelyRunAudio(() => {
            entryAudio.currentTime = 0
            entryAudio.volume = 1
            entryAudio.onended = () => setWinningLight(null)
            void entryAudio.play().catch(() => {})
            })
          }
          return
        }
        if (SPECIAL_FEATURES_ENABLED && target === LUCKY_LIGHT_INDEX) {
          setSpecialCellEffect('lucky')
          playLuckyAudio()
          runLuckyRounds(target, 3, 0)
          return
        }
        if (SPECIAL_FEATURES_ENABLED && target === PENALTY_LIGHT_INDEX) {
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
        if (SPECIAL_FEATURES_ENABLED && target === BAR_100_LIGHT_INDEX && roundBets[8] > 0) {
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
      void option
      void multiplier
      const adjustedPayout = gameMode === 'gold' ? payout * 2 : payout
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
        addSavedDicePoint()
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
    }

    const runLuckyRounds = (
      startIndex: number,
      remaining: number,
      accumulatedPayout: number,
    ) => {
      const candidates = TRACK_LIGHTS
        .map((light, index) => ({ ...light, index }))
        .filter((light) => light.option !== null)
      const selected = candidates[Math.floor(Math.random() * candidates.length)]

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
      const candidates = TRACK_LIGHTS
        .map((light, index) => ({ ...light, index }))
        .filter((light) => light.option !== null)
      const selected = candidates[Math.floor(Math.random() * candidates.length)]

      if (!selected || selected.option === null) {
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
            setShouldResetAllBets(true)
            setIsSpinning(false)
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

    spinClockRef.current?.stop()
    spinClockRef.current = createSpinAudioClock(mainSpinAudioRef.current, mainSpinDurationMs)
    spinTimerRef.current = window.setTimeout(advance, 16)
  }

  const game = (
    <div className="fixed inset-0 z-[80] bg-black sm:static sm:z-auto sm:flex sm:h-[calc(100dvh-80px)] sm:items-center sm:justify-center sm:bg-base-100 sm:p-3">
    <section
      className="relative min-h-screen touch-manipulation overflow-hidden bg-black text-white sm:min-h-0 sm:w-full sm:max-w-[760px] sm:rounded-2xl sm:border sm:border-white/20 sm:shadow-2xl"
      onDoubleClick={(event) => event.preventDefault()}
      onPointerDownCapture={(event) => {
        unlockGameAudio()
        if ((event.target as Element).closest('button, a')) stopCelebrationAudio()
      }}
      onClickCapture={(event) => {
        if ((event.target as Element).closest('button, a')) stopCelebrationAudio()
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'Enter' || event.key === ' ') unlockGameAudio()
        if ((event.key === 'Enter' || event.key === ' ') && (event.target as Element).closest('button, a')) stopCelebrationAudio()
      }}
    >
      {embed !== '1' ? <Link
        aria-label={getBackLabel(lang)}
        className="absolute left-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-black/65 text-xl text-white backdrop-blur transition hover:bg-white hover:text-black"
        params={{ locale: lang }}
        title={getBackLabel(lang)}
        to="/$locale/original-games"
      >
        <i className="ri-arrow-left-line" />
      </Link> : null}
      <div className="absolute right-3 top-3 z-20 rounded-xl bg-black/70 p-1 backdrop-blur">
        <HomeCoinBag
          balance={globalCoins.balance}
          lang={lang}
          onOpen={globalCoins.showBalance}
        />
      </div>

      <h1 className="sr-only sm:not-sr-only sm:absolute sm:left-16 sm:top-5 sm:text-base sm:font-bold">{title}</h1>
      {embed !== '1' ? <CoinMachineWelcome lang={lang} /> : null}
      <div className="flex min-h-screen items-center justify-center bg-black p-0 sm:min-h-0 sm:px-4 sm:pb-4 sm:pt-16">
        <div className="relative aspect-[2/3] w-full max-w-[min(750px,66.667vh)] shrink-0 select-none sm:max-w-[min(520px,calc((100dvh-188px)*0.66667))]">
        <img
          alt={title}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          draggable={false}
          src={panel === 'dots'
            ? '/lucky-grand-slam-dots-board.jpg'
            : panel === 'bamboo'
              ? '/lucky-grand-slam-bamboo-board.jpg'
              : '/lucky-grand-slam-board.jpg'}
        />
        <style>{`@keyframes lucky-grand-slam-reel {
          from { transform: translateY(0); }
          to { transform: translateY(calc(var(--reel-steps) * -100%)); }
        }`}</style>
        {listeningTiles.length === 13 ? (
          <div
            aria-label={listeningHandKind === 'grand-slam' ? '大满贯听牌区' : '普通推倒胡听牌区'}
            className={`pointer-events-none absolute left-[5.2%] top-[4.8%] z-[4] grid h-[5.4%] w-[89.6%] grid-cols-13 gap-[.42%] rounded-[4%] p-[.2%] ${listeningHandKind === 'grand-slam' ? 'bg-yellow-300/35 shadow-[0_0_12px_#fde047]' : ''}`}
          >
            {listeningTiles.map((tile, index) => (
              <img alt="" className="h-full w-full rounded-[7%] object-contain" draggable={false} key={`${tile}-${index}`} src={`/lucky-grand-slam-tiles/${tile}.png`} />
            ))}
          </div>
        ) : null}
        {diceValue !== null ? (
          <div
            aria-label={`奖励骰子 ${diceValue} 点`}
            className="pointer-events-none absolute left-[46.25%] top-[29.75%] z-[5] grid h-[5.6%] w-[7.5%] place-items-center rounded-[16%] border-[3px] border-slate-700 bg-white text-[clamp(20px,5vw,42px)] leading-none text-black shadow-[0_3px_0_#263238]"
          >
            {'⚀⚁⚂⚃⚄⚅'[diceValue - 1]}
          </div>
        ) : null}
        <div
          aria-label="三个麻将牌滚轮"
          className="pointer-events-none absolute left-[24.7%] top-[36%] z-[4] grid h-[12.25%] w-[50.6%] grid-cols-3 gap-[4.5%]"
        >
          {reelTiles.map((reelTile, reelIndex) => {
            const reelRun = reelRuns[reelIndex]
            const isWinningTile = winningReelIndexes.includes(reelIndex)
            return <div className={`relative h-full overflow-hidden rounded-[10%] ${isWinningTile ? 'z-[2] animate-[pulse_.18s_linear_infinite] ring-[5px] ring-yellow-200 shadow-[0_0_28px_8px_#facc15]' : ''}`} key={reelIndex}>
              {reelRun ? (
                <div
                  className="absolute inset-0 flex flex-col"
                  key={reelRun.id}
                  style={{
                    '--reel-steps': reelRun.tiles.length - 1,
                    animation: `lucky-grand-slam-reel ${reelRun.durationMs}ms cubic-bezier(.12,.68,.16,1) forwards`,
                  } as CSSProperties}
                >
                  {reelRun.tiles.map((tile, index) => (
                    <div className="flex h-full shrink-0 items-center justify-center" key={`${tile}-${index}`}>
                      <img alt="" className="h-[92%] w-[92%] object-contain" draggable={false} src={`/lucky-grand-slam-tiles/${tile}.png`} />
                    </div>
                  ))}
                </div>
              ) : (
                <img alt="" className="h-full w-full object-contain" draggable={false} src={`/lucky-grand-slam-tiles/${reelTile}.png`} />
              )}
              {isWinningTile ? <span className="pointer-events-none absolute inset-0 animate-[pulse_.12s_linear_infinite] bg-yellow-200/55 mix-blend-screen" /> : null}
            </div>
          })}
        </div>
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
          className="absolute left-[25.5%] top-[53.95%] h-[4.25%] w-[20%] cursor-pointer rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={isSpinning || isWithdrawing || compareMode || Boolean(poolTransferDisplay) || collectibleWin < 1}
          onClick={handleCollectPrize}
          title={copy.collectPrize}
          type="button"
        >
          <span className="absolute inset-0 scale-75">
            <SevenSegmentNumber
              digits={4}
              value={creditTransferDisplay?.pool ?? poolTransferDisplay?.pool ?? Math.min(9999, machine.bonusWin + collectibleWin)}
            />
          </span>
        </button>

        <button
          aria-label={copy.insertCredit}
          className="absolute left-[57.35%] top-[53.95%] h-[4.25%] w-[22.25%] cursor-pointer rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300"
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
          <span className="absolute inset-0 scale-75">
            <SevenSegmentNumber
              digits={4}
              value={creditTransferDisplay?.credits ?? machine.credits}
            />
          </span>
        </button>

        <button
          aria-label={copy.withdraw}
          className="absolute left-[4.3%] top-[92.3%] z-10 h-[6.5%] w-[13%] cursor-pointer rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={isSpinning || compareMode || isWithdrawing || Boolean(poolTransferDisplay) || Boolean(creditTransferDisplay) || machine.credits + machine.bonusWin + collectibleWin < 1}
          onClick={handleWithdraw}
          type="button"
        />
        <button
          aria-label={copy.big}
          className="absolute left-[24.5%] top-[92.5%] z-10 h-[6%] w-[8%] cursor-pointer rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={!compareMode || isSpinning}
          onClick={() => handleCompareChoice('big')}
          type="button"
        />
        <button
          aria-label={copy.small}
          className="absolute left-[71.5%] top-[92.5%] z-10 h-[6%] w-[7.5%] cursor-pointer rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={!compareMode || isSpinning}
          onClick={() => handleCompareChoice('small')}
          type="button"
        />
        <button
          aria-label={collectibleWin > 0 ? copy.compare : copy.resetBet}
          className="absolute left-[83.5%] top-[92.3%] z-10 h-[6.5%] w-[13.7%] cursor-pointer rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed"
          disabled={isSpinning || isWithdrawing || compareMode || Boolean(poolTransferDisplay) || Boolean(creditTransferDisplay) || (collectibleWin < 1 && (gameMode !== 'normal' || !machine.bets.some((value) => value > 0)))}
          onClick={handleCompareOrReset}
          title={collectibleWin > 0 ? copy.compare : copy.resetBet}
          type="button"
        />

        {TRACK_LIGHTS.map((light, index) => (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute z-[3] block aspect-square w-[1.9%] -translate-x-1/2 -translate-y-1/2 rounded-[18%] transition-[background-color,box-shadow,transform] duration-75 ${
              winningLight === index
                ? 'animate-[pulse_0.18s_linear_infinite] scale-125 bg-yellow-200 shadow-[0_0_16px_6px_rgba(255,230,50,1)]'
                : activeLight === index || luckyLitLights.includes(index)
                  ? 'scale-110 bg-red-500 shadow-[0_0_10px_3px_rgba(255,20,20,0.95)]'
                : 'bg-transparent shadow-none'
            }`}
            key={`${light.x}-${light.y}`}
            style={{
              left: `${light.x}%`,
              top: `${light.y}%`,
            } as CSSProperties}
          />
        ))}

        <div className="absolute left-[4.8%] right-[4.8%] top-[78.25%] grid h-[12.2%] origin-center scale-x-[.99] grid-cols-9 gap-[1.05%]">
          {BOTTOM_OPTION_ORDER.map((optionIndex) => (
            <button
              aria-label={copy.addBet(optionIndex + 1)}
              className="group relative min-w-0 cursor-pointer rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300"
              disabled={gameMode !== 'normal' || isSpinning || compareMode || Boolean(poolTransferDisplay) || Boolean(creditTransferDisplay)}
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
                className="absolute inset-x-0 top-[-22.77%] h-[34%] scale-75 transition group-active:brightness-150"
              >
                <SevenSegmentNumber compact digits={1} value={machine.bets[optionIndex]} />
              </span>
            </button>
          ))}
        </div>

        <button
          aria-label={copy.start}
          className="absolute left-[33.75%] top-[92%] z-10 h-[7%] w-[32.8%] cursor-pointer rounded-[28%] bg-transparent text-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:cursor-not-allowed disabled:grayscale"
          disabled={isSpinning || compareMode || Boolean(poolTransferDisplay) || Boolean(creditTransferDisplay)}
          onClick={handleStart}
          type="button"
        >
          <span className="sr-only">{isSpinning ? copy.running : copy.start}</span>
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

function readRtpLedger(): CoinChallengeRtpLedger {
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

function saveRtpLedger(ledger: CoinChallengeRtpLedger) {
  try {
    window.localStorage.setItem(COIN_CHALLENGE_RTP_STORAGE_KEY, JSON.stringify(ledger))
  } catch {
    // The current round remains playable when storage is unavailable.
  }
}

function readCoinChallengeState(): CoinChallengeState {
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

function saveCoinChallengeState(state: CoinChallengeState) {
  try {
    const exitState = readCoinChallengeExitState()
    window.localStorage.setItem(
      COIN_CHALLENGE_STORAGE_KEY,
      JSON.stringify({ ...state, ...exitState }),
    )
  } catch {
    // The machine remains usable for the current page when storage is unavailable.
  }
}

function readCoinChallengeExitState(): CoinChallengeExitState {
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

function saveCoinChallengeExitState(exitState: CoinChallengeExitState) {
  try {
    const machine = readCoinChallengeState()
    window.localStorage.setItem(
      COIN_CHALLENGE_STORAGE_KEY,
      JSON.stringify({ ...machine, ...exitState }),
    )
  } catch {
    // The current game remains playable when storage is unavailable.
  }
}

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

function createTrackLights() {
  const lights: Array<{
    multiplier: number
    option: number | null
    x: number
    y: number
  }> = []
  const outcomes: Array<{ multiplier?: number; option: number | null }> = [
    { option: null },
    { multiplier: 6, option: 5 },
    { multiplier: 4, option: 3 },
    { multiplier: 1, option: 0 },
    { option: null },
    { multiplier: 9, option: 8 },
    { multiplier: 2, option: 1 },
    { multiplier: 3, option: 2 },
    { option: null },
    { multiplier: 5, option: 4 },
    { multiplier: 1, option: 0 },
    { option: null },
    { multiplier: 7, option: 6 },
    { multiplier: 3, option: 2 },
    { option: null },
    { multiplier: 4, option: 3 },
    { multiplier: 2, option: 1 },
    { multiplier: 1, option: 0 },
    { option: null },
    { multiplier: 6, option: 5 },
    { multiplier: 3, option: 2 },
    { multiplier: 5, option: 4 },
    { option: null },
    { multiplier: 4, option: 3 },
    { multiplier: 1, option: 0 },
    { option: null },
    { multiplier: 8, option: 7 },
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
  // Centers detected directly from the 1200 × 1857 board artwork.
  const horizontal = [15.92, 20.09, 30.02, 39.94, 49.88, 59.81, 69.75, 79.66, 83.44]
  const vertical = [23.33, 26.72, 35.12, 43.52, 51.93, 60.33, 63.6]

  horizontal.forEach((x) => addLight(x, vertical[0]))
  vertical.slice(1, -1).forEach((y) => addLight(horizontal[8], y))
  horizontal.slice().reverse().forEach((x) => addLight(x, vertical[6]))
  vertical.slice(1, -1).reverse().forEach((y) => addLight(horizontal[0], y))

  return lights
}

function getNextPanel(
  panel: LuckyGrandSlamPanel,
  lightIndex: number,
): LuckyGrandSlamPanel {
  if (lightIndex === 11) {
    if (panel === 'wan') return 'dots'
    if (panel === 'dots') return 'bamboo'
    return 'wan'
  }
  if (lightIndex === 25) {
    if (panel === 'wan') return 'bamboo'
    if (panel === 'bamboo') return 'dots'
    return 'wan'
  }
  return panel
}

function chooseStandardTarget(bets: ReadonlyArray<number>, random = Math.random) {
  void bets
  const targets = LANDING_GROUPS.flatMap((group) =>
    group.cells.map((cell) => ({
      cell,
      weight: group.weight / group.cells.length,
    })),
  )
  let roll = random() * targets.reduce((sum, target) => sum + target.weight, 0)
  for (const target of targets) {
    if (roll < target.weight) return target.cell
    roll -= target.weight
  }
  return targets.at(-1)?.cell ?? BAR_100_LIGHT_INDEX
}

function getCoinChallengeTitle(locale: Locale) {
  if (locale === 'zh-TW') return '幸運大滿貫'
  if (locale === 'en') return 'Lucky Grand Slam'
  if (locale === 'ja') return 'ラッキーグランドスラム'
  return '幸运大满贯'
}

function getCoinChallengeDescription(locale: Locale) {
  if (locale === 'zh-TW') return '遊戲幣娛樂遊戲獨立遊戲介面。'
  if (locale === 'en') return 'The dedicated Coin Entertainment Game screen.'
  if (locale === 'ja') return 'コインエンターテインメントゲームの専用画面です。'
  return '幸运大满贯独立游戏界面。'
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

