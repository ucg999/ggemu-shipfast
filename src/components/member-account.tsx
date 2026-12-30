import { MemberEmailLogin } from './member-email-login'
import { MemberAvatarUpload } from './member-avatar-upload'
import { FramedAvatarImage, PlayerName } from './player-avatar'
import { depositToMember, MEMBER_DEPOSIT_KEY, transferMemberCoinsToBrowser, MEMBER_WITHDRAWAL_KEY } from '#/lib/member-browser-transfer'
import { useCallback, useEffect, useState } from 'react'

import { coinPlaytimeDayKey } from '#/lib/coin-playtime-rankings'
import { formatPlaytime, getMemberLevel, getNextMemberLevel, MEMBER_LEVELS } from '#/lib/member-level'
import { MAX_BROWSER_COIN_TRANSFER, VIP_COIN_BALANCE, VIP_DAILY_REWARD } from '#/lib/member-coin-limits'
import type { Locale } from '#/lib/ggemu'
import { readCoinBalance, browserCoinCapacity, COIN_BALANCE_EVENT } from '#/lib/coin-wallet'
import {
  getMemberSession,
  memberServerTime,
  syncMemberPlaytime,
  logoutMember,
  MEMBER_LOGIN_REQUEST_EVENT,
  submitMemberCredentials,
  updateMemberNickname,
  useMemberSession,
} from '#/lib/member-client'

export function MemberAccountButton({ locale }: { locale: Locale }) {
  const sessionMember = useMemberSession()
  const [registrationPreview, setRegistrationPreview] = useState(false)
  const member = registrationPreview ? null : sessionMember
  const level = getMemberLevel(member?.playtimeMs)
  const avatarSrc = member ? '/api/member-avatar?' + new URLSearchParams({ member: member.id, v: member.avatarRevision ?? '', level: level.id, vip: member.isVip ? '1' : '0' }) : ''
  const [legacyLogin, setLegacyLogin] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [bindingPromptFor, setBindingPromptFor] = useState('')
  const [bindingConfirmed, setBindingConfirmed] = useState(false)
  const [mode, setMode] = useState<'login' | 'reset-password'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [showResetFields, setShowResetFields] = useState(false)
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState('')
  const [nickname, setNickname] = useState('')
  const [nicknameSetup, setNicknameSetup] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [transferAmount, setTransferAmount] = useState('')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [remainingToday, setRemainingToday] = useState(MAX_BROWSER_COIN_TRANSFER)
  const [nextTransferAt, setNextTransferAt] = useState(0)
  const copy = getMemberCopy(locale)
  const [browserCoins, setBrowserCoins] = useState(0)
  useEffect(() => {
    if (!isOpen) return
    const update = () => setBrowserCoins(readCoinBalance())
    update()
    window.addEventListener(COIN_BALANCE_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(COIN_BALANCE_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [isOpen])
  const dailyGift = VIP_DAILY_REWARD.toLocaleString('en-US')
  const depositMax = member?.isVip ? Math.max(0, Math.min(browserCoins, VIP_COIN_BALANCE - member.coinBalance)) : Math.min(remainingToday, MAX_BROWSER_COIN_TRANSFER)
  const fieldClass = 'mt-1 h-11 w-full rounded-xl border border-black/20 px-3 outline-none focus:border-black'
  const showNicknameForm = Boolean(nicknameSetup || member?.needsNickname || member?.nicknameConflict)
  const showBindingPrompt = Boolean(member && member.id === bindingPromptFor && !showNicknameForm)
  const english = locale === 'en'
  const panelTitle = showBindingPrompt ? (english ? 'Link your email' : '绑定登录邮箱') : member ? copy.account : mode === 'reset-password' ? copy.resetPassword : legacyLogin ? (english ? 'Password sign-in' : '旧账号登录') : (english ? 'Sign in with email' : '邮箱登录')

  useEffect(() => {
    if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
      && window.location.hash === '#register-preview') {
      setRegistrationPreview(true)
      setMode('login')
      setIsOpen(true)
    }
  }, [])

  useEffect(() => {
    if (!nextTransferAt) return
    const timer = window.setTimeout(() => {
      setNextTransferAt(0)
      setRemainingToday(MAX_BROWSER_COIN_TRANSFER)
    }, Math.max(0, nextTransferAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [nextTransferAt])

  const refreshAccount = useCallback(async (force = false) => {
    try {
      const account = await getMemberSession({ force })
      setRemainingToday(account.remainingToday)
      setNextTransferAt(account.nextTransferAt)
    } catch {
      // A temporary network failure must not sign the player out locally.
    }
  }, [])

  useEffect(() => {
    let active = true
    void getMemberSession({ reuseRecent: true }).then((account) => {
      if (!active) return
      setRemainingToday(account.remainingToday)
      setNextTransferAt(account.nextTransferAt)
    }).catch(() => {
      // Keep the last known account visible while the service reconnects.
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const openLogin = () => {
      if (window.location.pathname.endsWith('/online-games')) setRegistrationPreview(true)
      selectAuthMode('login')
      setIsOpen(true)
    }
    const openEmailReset = () => {
      const fragment = new URLSearchParams(window.location.hash.slice(1))
      const account = fragment.get('resetAccount')
      const code = fragment.get('resetCode')
      if (!account || !code || !/^RESET-[A-F0-9]{32}$/.test(code)) return
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
      setRegistrationPreview(true)
      setUsername(account)
      setRecoveryCode(code)
      setShowResetFields(true)
      setMode('reset-password')
      setIsOpen(true)
    }
    window.addEventListener(MEMBER_LOGIN_REQUEST_EVENT, openLogin)
    window.addEventListener('hashchange', openEmailReset)
    openEmailReset()
    const params = new URLSearchParams(window.location.search)
    if (params.get('login') === '1') openLogin()
    return () => {
      window.removeEventListener(MEMBER_LOGIN_REQUEST_EVENT, openLogin)
      window.removeEventListener('hashchange', openEmailReset)
    }
  }, [])

  useEffect(() => {
    if (!member || !isOpen) return
    void refreshAccount(true)
    const controller = new AbortController()
    let reading = false
    let rewardDay = coinPlaytimeDayKey(memberServerTime())
    const refreshTime = async () => {
      if (reading || document.hidden) return
      reading = true
      const today = coinPlaytimeDayKey(memberServerTime())
      if (member.isVip && rewardDay !== today) {
        rewardDay = today
        void refreshAccount(true)
      }
      try {
        const response = await fetch('/api/member-playtime', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
        if (response.ok) {
          const result = await response.json()
          if (result.memberId === member.id) syncMemberPlaytime(member.id, result.playtimeMs)
        }
      } catch { /* Keep the last confirmed total until the next read. */ }
      finally { reading = false }
    }
    void refreshTime()
    const timer = window.setInterval(refreshTime, 10_000)
    document.addEventListener('visibilitychange', refreshTime)
    return () => { clearInterval(timer); controller.abort(); document.removeEventListener('visibilitychange', refreshTime) }
  }, [isOpen, member?.id, member?.isVip, refreshAccount])

  useEffect(() => {
    if (!member?.needsNickname && !member?.nicknameConflict) return
    setNicknameSetup(true)
    setIsOpen(true)
  }, [member?.id, member?.needsNickname, member?.nicknameConflict])

  function closePanel() {
    setBindingPromptFor('')
    setBindingConfirmed(false)
    setCurrentPassword('')
    setRecoveryEmail('')
    setEmailCode('')
    setIsOpen(false)
    const url = new URL(window.location.href)
    if (url.searchParams.get('login') === '1') {
      url.searchParams.delete('login')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
  }

  function selectAuthMode(next: typeof mode) {
    setLegacyLogin(false)
    setMode(next)
    setShowResetFields(false)
    setPassword('')
    setRecoveryCode('')
    setEmailCode('')
    setError('')
    setNotice('')
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const session = await submitMemberCredentials(mode, username, password, recoveryCode)
      void refreshAccount()
      setRegistrationPreview(false)
      setPassword('')
      const needsNickname = Boolean(session.needsNickname || session.member.needsNickname || session.member.nicknameConflict)
      setNicknameSetup(needsNickname)
      if (session.recoveryCode) setIssuedRecoveryCode(session.recoveryCode)
      else {
        setBindingPromptFor(session.suggestEmailBinding ? session.member.id : '')
        setBindingConfirmed(false)
        setNotice('')
        setIsOpen(needsNickname || session.suggestEmailBinding)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.failed)
    } finally {
      setBusy(false)
    }
  }

  async function handleNickname(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await updateMemberNickname(nickname)
      setNickname('')
      setNicknameSetup(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.failed)
    } finally {
      setBusy(false)
    }
  }

  async function handleRecoveryEmail(action: 'email-reset-send' | 'email-bind-send' | 'email-bind-confirm') {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const fields = action === 'email-reset-send' ? { username } : { currentPassword, email: recoveryEmail, code: emailCode }
      const response = await fetch('/api/member', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...fields }),
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error || copy.failed)
      setNotice(result.message)
      if (action === 'email-bind-confirm') {
        setBindingConfirmed(true)
        setEmailCode('')
        setRecoveryEmail('')
        setCurrentPassword('')
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : copy.failed)
    } finally {
      setBusy(false)
    }
  }

  function emailBindingFields() {
    return <div className="space-y-2">
      <label className="block text-sm">{english ? 'Email' : '登录邮箱'}<input className={fieldClass} type="email" autoComplete="email" maxLength={254} value={recoveryEmail} onChange={event => { setRecoveryEmail(event.target.value); setEmailCode('') }} /></label>
      <button type="button" className="min-h-10 text-sm underline disabled:opacity-40" disabled={busy || !currentPassword || !recoveryEmail} onClick={() => void handleRecoveryEmail('email-bind-send')}>{english ? 'Send verification code' : '发送绑定验证码'}</button>
      <label className="block text-sm">{copy.emailCode}<input className={fieldClass} autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={emailCode} onChange={event => setEmailCode(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
      <button type="button" className="h-10 w-full rounded-full bg-amber-400 text-sm font-semibold disabled:opacity-40" disabled={busy || !currentPassword || !recoveryEmail || emailCode.length !== 6} onClick={() => void handleRecoveryEmail('email-bind-confirm')}>{english ? 'Verify and link email' : '验证并绑定邮箱'}</button>
    </div>
  }

  async function handleTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!member || busy) return
    const amount = Number(transferAmount)
    const browserBalance = readCoinBalance()
    if (!Number.isSafeInteger(amount) || amount < 1) return setError(copy.invalidAmount)
    if (amount > browserBalance) return setError(copy.browserInsufficient)
    if (member.isVip && amount > depositMax) return setError(english ? 'Member wallet is full' : '会员币余额空间不足')
    if (!member.isVip && amount > remainingToday) return setError(copy.dailyLimit.replace('{count}', String(MAX_BROWSER_COIN_TRANSFER)))
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await depositToMember(member.id, amount)
      if (!result) return
      setRemainingToday(result.remainingToday)
      setNextTransferAt(result.nextTransferAt)
      setTransferAmount('')
      setNotice(result.availableTomorrow ? copy.availableTomorrow : (english ? 'Member coins credited' : '会员币已即时到账') + ' +' + result.transferred)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.failed)
    } finally {
      setBusy(false)
    }
  }

  async function handleWithdraw(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();if(!member)return
    setBusy(true);setError('');setNotice('')
    try{const amount=await transferMemberCoinsToBrowser(member.id,Number(withdrawAmount));setWithdrawAmount('');setNotice('已转出 '+amount+' 会员币，浏览币已到账')}
    catch(error){setError(error instanceof Error?error.message:copy.failed)}finally{setBusy(false)}
  }
  useEffect(()=>{
    if(!isOpen||!member?.id||(!localStorage.getItem(MEMBER_WITHDRAWAL_KEY) && !localStorage.getItem(MEMBER_DEPOSIT_KEY)))return
    setBusy(true)
    void depositToMember(member.id).then(result => {
      if (result) {
        setNotice(result.availableTomorrow ? copy.availableTomorrow : '上次转入已到账 +' + result.transferred)
        setRemainingToday(result.remainingToday)
        setNextTransferAt(result.nextTransferAt)
      }
      return transferMemberCoinsToBrowser(member.id)
    }).then(amount=>{if(amount)setNotice('上次转出的 '+amount+' 浏览币已恢复到账')}).catch(error=>setError(error.message)).finally(()=>setBusy(false))
  },[isOpen,member?.id])
  async function handleLogout() {
    setBusy(true)
    try {
      await logoutMember()
      setIsOpen(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        aria-label={member ? `${copy.member}: ${member.displayName}` : copy.login}
        className={`grid shrink-0 place-items-center rounded-full text-sm text-current transition ${member ? 'size-12 max-[360px]:size-10 lg:h-[52px] lg:w-[52px]' : 'h-7 w-7 lg:h-9 border border-black/25 hover:border-black lg:w-auto lg:grid-flow-col lg:gap-1.5 lg:px-3'}`}
        onClick={() => { if (!member) selectAuthMode('login'); setIsOpen(true) }}
        title={member ? member.displayName || copy.setNickname : copy.login}
        type="button"
      >
        {member ? <FramedAvatarImage src={avatarSrc} className="block h-full w-full" /> : <i className="ri-user-line" />}
        {!member && <span className="hidden text-xs font-semibold lg:block">{copy.login}</span>}
      </button>

      {isOpen ? (
        <div className="fixed inset-0 z-[180] grid place-items-center bg-black/55 p-4" onClick={() => { if (!member?.needsNickname) closePanel() }} role="presentation">
          <section aria-label={panelTitle} aria-modal="true" className="max-h-[calc(100vh-2rem)] w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-6 text-black shadow-2xl" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold">{panelTitle}</h2>
              </div>
              {!member?.needsNickname ? <button aria-label={copy.close} className="grid h-8 w-8 place-items-center rounded-full hover:bg-black/5" onClick={closePanel} type="button">✕</button> : null}
            </div>

            {showBindingPrompt ? (
              <div className="mt-4 space-y-3">
                {!bindingConfirmed && <>
                  <p className="text-sm text-black/70">{english ? 'Link your email to sign in with a code next time.' : '绑定后，下次可用邮箱验证码登录。'}</p>
                  <label className="block text-sm">{copy.currentPassword}<PasswordInput className={fieldClass + ' pr-10'} autoComplete="current-password" value={currentPassword} onChange={setCurrentPassword} /></label>
                  {emailBindingFields()}
                </>}
                {notice && <p role="status" className="text-sm text-black/70">{notice}</p>}
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                <button className="min-h-10 w-full text-sm underline" type="button" disabled={busy} onClick={closePanel}>{bindingConfirmed ? (english ? 'Done' : '完成') : (english ? 'Maybe later' : '稍后再说')}</button>
              </div>
            ) : member ? (
              <div className="mt-3">
                <div className="rounded-2xl bg-amber-50 p-4">
                  <div className="mt-1 flex items-center gap-3">
                    <MemberAvatarUpload key={member.id} memberId={member.id} src={avatarSrc} english={english} />
                    <div className="min-w-0 flex-1">
                      <strong className="flex items-center text-base sm:text-xl" title={member.displayName || undefined}>
                        <span className="truncate"><PlayerName isVip={member.isVip} surface="light">{member.displayName || copy.nicknameRequired}</PlayerName></span>
                      </strong>
                      <p className="mt-1 text-xs text-black/55">ID {String(member.playerNumber).padStart(5, '0')} · {english ? level.id : level.name}</p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <p>{english ? copy.browserCoins : '浏览币'}：<b>{browserCoins}</b></p>
                    <p>{english ? copy.memberCoins : '会员币'}：<b>{member.coinBalance}</b></p>
                  </div>
                  {member.isVip && (
                    <div className="mt-2 text-xs leading-5 text-amber-900">
                      <p className="font-semibold">{english ? 'VIP · ' + dailyGift + ' member coins automatically credited daily' : 'VIP · 每天自动赠送 ' + dailyGift + ' 会员币'}</p>
                      <p className="tabular-nums">
                        {member.vipUntilMs == null ? (english ? 'VIP · No expiration' : 'VIP 长期有效') : (
                          <>
                            {english ? 'VIP expires ' : 'VIP 到期时间：'}
                            <time dateTime={new Date(member.vipUntilMs).toISOString()}>
                              {new Date(member.vipUntilMs).toLocaleString(locale, {
                                timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23',
                              })}
                            </time>
                            {english ? ' (Beijing time)' : '（北京时间）'}
                          </>
                        )}
                      </p>
                      <p>{english ? 'Each wallet holds up to 9,999,999 coins' : '浏览币和会员币上限各为 9,999,999'}</p>
                    </div>
                  )}
                  <p className="mt-2 text-xs tabular-nums text-black/65">{english ? 'Playtime' : '累计时长'}：{formatPlaytime(member.playtimeMs ?? 0, english)}{Math.floor((member.playtimeMs ?? 0) / 1000) % 60}{english ? 's' : '秒'}</p>
                  <details className="mt-2 text-xs text-black/60">
                    <summary className="cursor-pointer">{english ? 'Account details' : '账号详情'}</summary>
                    <p className="mt-2">{copy.loginAccount}：{member.username}</p>
                  <p className="mt-1 text-xs text-black/50">{getNextMemberLevel(member.playtimeMs) ? (english ? 'Next level in ' : '距离下一级还差 ') + formatPlaytime(getNextMemberLevel(member.playtimeMs)!.hours * 3_600_000 - (member.playtimeMs ?? 0), english) : (english ? 'Highest level reached' : '已达最高等级')}</p>
                  <details className="mt-2 text-xs text-black/60"><summary className="cursor-pointer">{locale === 'en' ? 'Level requirements' : '等级规则'}</summary><div className="mt-2 grid grid-cols-3 gap-2">{MEMBER_LEVELS.map(level => <span key={level.id}>{level.name} · {level.hours}{locale === 'en' ? 'h' : '小时'}</span>)}</div></details>
                  <button className="mt-2 rounded-full border border-black/15 px-3 py-1 text-xs hover:bg-black/5" onClick={() => void import('#/lib/playtime-sync').then(async ({ refreshPlaytime }) => { await refreshPlaytime(); await refreshAccount(true) })} type="button">手动刷新</button>
                  </details>
                </div>
                <div className={`mt-4 overflow-hidden rounded-2xl border ${member.needsNickname || member.nicknameConflict ? 'border-amber-400 bg-amber-50' : 'border-black/10'}`}>
                  <button aria-expanded={showNicknameForm} className="flex h-12 w-full items-center justify-between px-3 text-sm font-semibold hover:bg-black/[0.03]" disabled={member.needsNickname || member.nicknameConflict} onClick={() => setNicknameSetup(current => !current)} type="button">
                    <span>{member.needsNickname ? copy.setNickname : copy.changeNickname}</span>
                    <i className={`ri-arrow-down-s-line text-lg transition-transform ${showNicknameForm ? 'rotate-180' : ''}`} />
                  </button>
                  {showNicknameForm ? <form className="border-t border-black/10 p-3" onSubmit={handleNickname}>
                    <p className={`text-xs ${member.nicknameConflict ? 'font-semibold text-amber-900' : 'text-black/50'}`}>
                      {member.nicknameConflict ? (locale === 'en' ? 'Another player used this nickname before you. Please choose a new one.' : '已有玩家比你更早使用这个昵称，请换一个昵称。') : copy.nicknameHint}
                    </p>
                    <div className="mt-2 flex gap-2">
                      <input aria-label={copy.nickname} className="h-10 min-w-0 flex-1 rounded-xl border border-black/20 px-3 outline-none focus:border-black" maxLength={12} onChange={event => setNickname(event.target.value)} placeholder={copy.nickname} required value={nickname} />
                      <button className="h-10 shrink-0 rounded-xl bg-amber-400 px-4 text-sm font-semibold disabled:opacity-40" disabled={busy || !nickname.trim()} type="submit">{copy.saveNickname}</button>
                    </div>
                  </form> : null}
                </div>
                {!member.needsNickname && <details className="mt-2 rounded-2xl border border-black/10 px-3 text-sm">
                  <summary className="cursor-pointer py-3 font-semibold">{english ? 'Transfer coins' : '游戏币转入 / 转出'}</summary>
                  <form className="border-t border-black/10 py-3" onSubmit={handleWithdraw}>
                  <label className="text-sm font-semibold" htmlFor="member-browser-withdraw">会员币转出为浏览币</label>
                  <p className="mt-1 text-xs text-black/50">1:1 兑换，即时到账。</p>
                  <div className="mt-2 flex gap-2"><input id="member-browser-withdraw" aria-label="转出数量" className="h-11 min-w-0 flex-1 rounded-xl border border-black/20 px-3" type="number" min="1" max={Math.min(member.coinBalance,browserCoinCapacity())} step="1" required placeholder="转出数量" value={withdrawAmount} onChange={event=>setWithdrawAmount(event.target.value)}/><button type="submit" className="h-11 shrink-0 rounded-xl bg-amber-400 px-4 font-semibold disabled:opacity-50" disabled={busy||member.coinBalance<1||!browserCoinCapacity()}>转出到浏览币</button></div>
                  </form>
                  <form className="border-t border-black/10 py-3" onSubmit={handleTransfer}>
                  <label className="mb-2 block text-sm font-semibold" htmlFor="member-deposit">{english ? 'Browser coins to member coins' : '浏览币转入会员币'}</label>
                  <div className="flex gap-2">
                    <input id="member-deposit" required step="1" aria-label={copy.transferAmount} className="h-11 min-w-0 flex-1 rounded-xl border border-black/20 px-3 outline-none focus:border-black" max={depositMax} min="1" onChange={(event) => setTransferAmount(event.target.value)} placeholder={copy.transferAmount} type="number" value={transferAmount} />
                    <button className="h-11 shrink-0 rounded-xl bg-amber-400 px-4 font-semibold disabled:opacity-50" disabled={busy || depositMax <= 0} type="submit">{copy.transfer}</button>
                  </div>
                  <p className="mt-2 text-xs text-black/50">{member.isVip ? (english ? 'VIP · Unlimited transfers, instant 1:1 credit' : 'VIP · 1:1 即时到账，转入不限次数和单笔额度') : copy.remainingToday.replace('{count}', String(remainingToday)).replace('{limit}', String(MAX_BROWSER_COIN_TRANSFER))}</p>
                  {!member.isVip && nextTransferAt > 0 ? <p className="mt-1 text-xs text-black/60">{copy.nextTransfer}：{new Date(nextTransferAt).toLocaleString(locale, { timeZone: 'Asia/Shanghai', hour12: false })}</p> : null}
                  </form>
                  <CoinEarningGuide locale={locale} />
                </details>}
                {member.playerNumber === 1 && <OwnerSiteStatsSection english={english} />}
                {notice && <p role="status" className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{notice}</p>}
                {error && <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                {issuedRecoveryCode ? <RecoveryCodeNotice code={issuedRecoveryCode} copy={copy} onDone={() => setIssuedRecoveryCode('')} /> : null}
                <button className="mt-2 h-10 w-full text-sm text-black/60 hover:underline" disabled={busy} onClick={handleLogout} type="button">{copy.logout}</button>
              </div>
            ) : mode !== 'reset-password' && !legacyLogin ? (
              <MemberEmailLogin locale={locale} onDone={() => { setRegistrationPreview(false); closePanel() }}
                onLegacy={() => { selectAuthMode('login'); setLegacyLogin(true) }} />
            ) : (
              <>
                <form className="mt-5 space-y-3" onSubmit={event => {
                  if (mode === 'reset-password' && !showResetFields) {
                    event.preventDefault()
                    void handleRecoveryEmail('email-reset-send')
                    return
                  }
                  void handleSubmit(event)
                }}>
                  <label className="block text-sm font-medium">
                    {copy.username}
                    <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
                      className={fieldClass} required maxLength={20}
                      value={username} onChange={event => setUsername(event.target.value)} />
                  </label>
                  {mode === 'reset-password' && showResetFields && <label className="block text-sm font-medium">
                    {copy.recoveryCode}
                    <input name="recoveryCode" className={fieldClass} required value={recoveryCode} onChange={event => setRecoveryCode(event.target.value)} />
                  </label>}
                  {(mode !== 'reset-password' || showResetFields) && <div>
                    <label className="block text-sm font-medium">
                      {mode === 'reset-password' ? copy.newPassword : copy.password}
                      <PasswordInput name="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        className={fieldClass + ' pr-10'} minLength={8} maxLength={mode === 'login' ? 72 : 12}
                        required value={password} onChange={setPassword} />
                    </label>
                  </div>}
                  {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                  {notice && <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm">{notice}</p>}
                  <button className="h-11 w-full rounded-full bg-amber-400 font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
                    disabled={busy} type="submit">{busy ? copy.wait : mode === 'reset-password' && !showResetFields ? copy.resetEmail : panelTitle}</button>
                  {issuedRecoveryCode && <RecoveryCodeNotice code={issuedRecoveryCode} copy={copy} onDone={() => { setIssuedRecoveryCode(''); setIsOpen(false) }} />}
                </form>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 text-sm">
                  {mode !== 'login' && <button className="min-h-10 text-black/65 hover:underline" disabled={busy} type="button"
                    onClick={() => selectAuthMode('login')}>{copy.backToLogin}</button>}
                  {mode === 'login' && <>
                    <button className="min-h-10 font-medium hover:underline" disabled={busy} type="button"
                      onClick={() => selectAuthMode('login')}>{locale === 'en' ? 'Email sign-in' : '邮箱验证码登录'}</button>
                    <button className="min-h-10 text-black/65 hover:underline" disabled={busy} type="button"
                      onClick={() => selectAuthMode('reset-password')}>{copy.forgot}</button>
                  </>}
                  {mode === 'reset-password' && !showResetFields && <button className="min-h-10 text-black/65 hover:underline" disabled={busy}
                    type="button" onClick={() => { setShowResetFields(true); setError(''); setNotice('') }}>{copy.haveCode}</button>}
                </div>
              </>
            )}
          </section>
        </div>
      ) : null}
    </>
  )
}

function OwnerSiteStatsSection({ english }: { english: boolean }) {
  const [open, setOpen] = useState(false)
  return <details className="mt-2 rounded-2xl border border-black/10 px-3 text-sm" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-semibold">{english ? 'Site visits' : '网站访问统计'}</summary>
    {open && <OwnerSiteStatsPanel />}
  </details>
}

function OwnerSiteStatsPanel() {
  type Stats = { online: number; today: number; month: number; revision: string; updatedAt: number }
  const [stats, setStats] = useState<Stats | null>(null)
  const [failed, setFailed] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let timer: number | undefined
    let active: AbortController | undefined
    let revision = ''

    async function refresh() {
      const controller = new AbortController()
      active = controller
      let delay = 1000
      try {
        const path = '/api/owner-site-stats' + (revision ? '?since=' + encodeURIComponent(revision) : '')
        const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
        if (controller.signal.aborted) return
        if (response.status === 401 || response.status === 403) {
          setStats(null)
          setFailed(true)
          return
        }
        if (!response.ok) throw new Error('owner_stats_failed')
        const next: Stats = await response.json()
        if (controller.signal.aborted) return
        revision = next.revision
        setStats(next)
        setFailed(false)
      } catch {
        if (controller.signal.aborted) return
        setFailed(true)
        revision = ''
        delay = 5000
      }
      timer = window.setTimeout(refresh, delay)
    }

    function stop() {
      active?.abort()
      window.clearTimeout(timer)
    }
    function onVisibility() {
      stop()
      revision = ''
      if (document.visibilityState === 'visible') void refresh()
    }
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refreshKey])

  return <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4">
    <div className="mb-3 flex items-center justify-between gap-2">
      <button className="text-[11px] text-blue-900/70 hover:underline" onClick={() => setRefreshKey(key => key + 1)} type="button">立即刷新</button>
    </div>
    <div className="grid grid-cols-3 gap-2 text-center">
      <OwnerSiteStat label="最近10分钟活跃" value={stats?.online} />
      <OwnerSiteStat label="本日进站" value={stats?.today} />
      <OwnerSiteStat label="本月进站" value={stats?.month} />
    </div>
    {stats && <p className="mt-2 text-right text-[11px] text-blue-900/70">实时更新 · {new Date(stats.updatedAt).toLocaleTimeString()}</p>}
    {failed ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-center text-xs text-red-700">统计暂时加载失败，请稍后再试</p> : null}
  </div>
}

function OwnerSiteStat({ label, value }: { label: string; value?: number }) {
  return <div className="rounded-xl bg-white px-2 py-3 shadow-sm">
    <b className="block text-xl tabular-nums text-blue-950">{value === undefined ? '—' : value.toLocaleString()}</b>
    <span className="mt-1 block text-[11px] text-black/50">{label}</span>
  </div>
}

function CoinEarningGuide({ locale }: { locale: Locale }) {
  const isEnglish = locale === 'en'
  return (
    <details className="mt-4 overflow-hidden rounded-2xl border border-amber-300 bg-amber-50/70">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-sm font-semibold text-amber-950">
        <span className="flex items-center gap-2"><i className="ri-coin-line text-amber-600" />{isEnglish ? 'How to earn game coins' : '游戏币如何获得？'}</span>
        <i className="ri-arrow-down-s-line text-lg" />
      </summary>
      <div className="border-t border-amber-200 px-4 py-3 text-xs leading-5 text-black/70">
        {isEnglish ? (
          <><ul className="list-disc space-y-1.5 pl-4">
            <li><b>Play games:</b> rewards settle after each complete 5-minute period. Incomplete periods do not award coins, and ordinary sessions are capped at 50 coins.</li>
            <li><b>Console Mode:</b> game rewards use a 2× bonus and are capped at 100 coins per session.</li>
            <li><b>Daily check-in:</b> consecutive check-ins increase the check-in multiplier. Watching others awards exactly 1 coin per complete minute, without any multiplier.</li>
            <li><b>Share the website:</b> after completing and confirming a share, receive 100 coins once per account or IP each day.</li>
            <li><b>Page coins:</b> collect coins appearing on the home page or inner pages. These fixed/random pickups do not use multipliers.</li>
            <li><b>Member bonuses:</b> rank and check-in multipliers are added together for eligible member game rewards. Guests do not receive check-in bonuses. Live viewing always awards 1 coin per complete minute.</li>
            <li><b>Saving coins:</b> browser coins and player coins are separate. After signing in, you can save up to 999 browser coins each day; saved coins become available the next day (Beijing time).</li>
          </ul>
          <div className="mt-3 rounded-xl border border-amber-300 bg-white/80 p-3">
            <strong className="flex items-center gap-1.5 text-sm text-amber-800"><i className="ri-trophy-line" />Weekly grand prizes</strong>
            <ul className="mt-2 list-disc space-y-1.5 pl-4">
              <li><b>Weekly Wanted:</b> ranked by real elapsed seconds with no member, rank, or check-in multiplier. First place receives 5,000 coins, second 2,000, and third 1,000. Guests may participate and claim rewards into the current browser.</li>
              <li><b>Coin Entertainment weekly:</b> the highest single bonus-pool cash-out of the week wins 2,000 coins. It is not based on accumulated cash-outs.</li>
              <li><b>Red–Blue Arena weekly:</b> if the total Arrest value exceeds the total Bounty value, the top Arrest player receives the difference between the two totals.</li>
              <li><b>Settlement and claim:</b> weekly boards settle every Monday at 03:00 China time. Members see the claim prompt after signing in. Guests can claim on the corresponding page. These rewards must be claimed within 24 hours.</li>
            </ul>
          </div></>
        ) : (
          <><ul className="list-disc space-y-1.5 pl-4">
            <li><b>游玩游戏：</b>每完整游玩5分钟结算一次，不足5分钟不发币；普通游戏单局最多获得50币。</li>
            <li><b>主机模式：</b>游玩结算享受双倍游戏币，单局最高100币。</li>
            <li><b>每日签到、看别人玩：</b>签到仅限登录账号，同一账号所有设备每天共用一次记录；连续签到会提高签到倍数；看直播每完整观看1分钟固定获得1币，不参与任何倍数。</li>
            <li><b>分享网站：</b>好友从另一台设备打开你的专属分享链接后获得100币；自己打开、只点按钮或取消分享不计奖励，同一账号或IP每天限领一次。</li>
            <li><b>页面捡游戏币：</b>首页和内页会出现可收集游戏币；这类固定或随机游戏币不参与倍数。</li>
            <li><b>玩家倍数：</b>等级按账号累计有效游戏时间永久提升，与游戏币余额无关。会员游玩奖励将等级倍数与连续签到倍数相加；游客不能签到，游玩奖励不叠加签到或会员等级倍数。观看直播不参与倍数，也不增加等级时长。</li>
            <li><b>保存游戏币：</b>浏览器游戏币与玩家游戏币相互独立；登录后每天最多可主动存入999个，按北京时间次日统一更新为可用玩家游戏币。</li>
          </ul>
          <div className="mt-3 rounded-xl border border-amber-300 bg-white/80 p-3">
            <strong className="flex items-center gap-1.5 text-sm text-amber-800"><i className="ri-trophy-line" />各种周榜大奖</strong>
            <ul className="mt-2 list-disc space-y-1.5 pl-4">
              <li><b>悬赏令周榜：</b>按真实在线秒数排名，账号和游客都不使用等级、签到或其他倍数；第一名奖5000币、第二名奖2000币、第三名奖1000币。游客也可参赛，获奖后领到当前浏览器。</li>
              <li><b>游戏币娱乐周榜：</b>按本周“单次奖池退币”的最高纪录排名，不累计；冠军奖2000币。</li>
              <li><b>幽灵捕手周榜：</b>按本周最高连续过关数排名；冠军奖1000币，游客可玩但不参与排名。</li>
              <li><b>红蓝竞技周榜：</b>逮捕令全榜总和高于悬赏令全榜总和时，逮捕令第一名获得“两榜总和的差额”游戏币。</li>
              <li><b>结算与领奖：</b>以上周榜均在北京时间每周一03:00结算。会员登录网站后会弹窗提示领取，游客在对应页面领取。这些奖励须在24小时内领取。</li>
            </ul>
          </div></>
        )}
      </div>
    </details>
  )
}

function PasswordInput({ className, onChange, ...props }: {
  className: string
  onChange: (value: string) => void
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className' | 'onChange' | 'type'>) {
  const [visible, setVisible] = useState(false)
  return (
    <span className="relative block">
      <input {...props} className={className} onChange={event => onChange(event.target.value)} type={visible ? 'text' : 'password'} />
      <button
        aria-label={visible ? '隐藏密码' : '显示密码'}
        className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-base text-black/55 hover:bg-black/5 hover:text-black"
        onClick={() => setVisible(value => !value)}
        tabIndex={-1}
        title={visible ? '隐藏密码' : '显示密码'}
        type="button"
      ><i aria-hidden="true" className={visible ? 'ri-eye-off-line' : 'ri-eye-line'} /></button>
    </span>
  )
}

function getMemberCopy(locale: Locale) {
  if (locale === 'en') return {
    email: 'Email', emailCode: 'Email code', sendCode: 'Send code', passwordHint: '8–12 characters', backToLogin: 'Back to sign in', resetEmail: 'Send reset email', haveCode: 'Use a recovery code',
    account: 'Member account', availableTomorrow: 'Saved successfully. These coins will become available tomorrow (Beijing time).', browserCoins: 'Browser coins', browserInsufficient: 'Not enough browser coins', changeNickname: 'Change nickname', close: 'Close', create: 'Create account', currentPassword: 'Current password', dailyLimit: 'Please wait 12 hours between transfers. Each transfer is limited to {count} coins', nextTransfer: 'Next transfer (Beijing time)', description: 'Player accounts are only used to save coins and access some special games. Most games can be played without registering.', failed: 'Something went wrong', forgot: 'Forgot password?', invalidAmount: 'Enter a valid coin amount', invitationCode: 'Invitation code', invitationHint: 'Invitation codes are issued manually. Contact the site owner to get one.', login: 'Sign in', loginAccount: 'Login username', logout: 'Sign out', member: 'Member', memberCoins: 'Member coins', newPassword: 'New password (8–12 characters)', newRecoveryCode: 'New recovery code', nickname: 'Display nickname', nicknameHint: 'Chinese, English letters and numbers only; up to 12 characters total and no more than 6 Chinese characters. It can be changed once every 30 days.', nicknameRequired: 'Nickname required', password: 'Password', recoveryCode: 'Recovery code', recoveryWarning: 'Save this code now. It is shown only once and can be used to reset your password.', register: 'Register', remainingToday: 'Once every 12 hours, up to {limit} coins per transfer · available tomorrow', resetPassword: 'Reset password', saveNickname: 'Save', security: 'Account security', separateHint: 'A leaderboard nickname will be generated automatically and can be changed later. Your browser coins stay on this device.', setNickname: 'Set your nickname', signedInAs: 'Signed in as', transfer: 'Save', transferAmount: 'Coin amount', username: 'Username', usernameHint: '6–20 letters, numbers or underscores', wait: 'Please wait…',
  }
  return {
    email: '找回邮箱', emailCode: '邮箱验证码', sendCode: '发送验证码', passwordHint: '8–12 位', backToLogin: '返回登录', resetEmail: '发送重置邮件', haveCode: '使用恢复码或重置码',
    account: '玩家账号', availableTomorrow: '已存入待到账，按北京时间次日统一更新为可用玩家游戏币。', browserCoins: '浏览器游戏币', browserInsufficient: '浏览器游戏币不足', changeNickname: '修改昵称', close: '关闭', create: '创建玩家账号', currentPassword: '当前密码', dailyLimit: '每12小时可转入一次，每次最多 {count} 个游戏币', nextTransfer: '下次可转入（北京时间）', description: '玩家账号只存放游戏币和玩一些特殊游戏，不用注册也可以玩大部分游戏。', failed: '操作失败，请稍后重试', forgot: '忘记密码', invalidAmount: '请输入正确的游戏币数量', invitationCode: '邀请码', invitationHint: '邀请码可向站长索取。', login: '登录', loginAccount: '登录账号', logout: '退出登录', member: '玩家', memberCoins: '玩家游戏币', newPassword: '新密码（8–12位）', newRecoveryCode: '生成恢复码', nickname: '展示昵称', nicknameHint: '只能使用中文、英文字母和数字；总长1–12个字符，其中中文最多6个字；修改后需等待30天才能再次修改。', nicknameRequired: '请先设置昵称', password: '密码', recoveryCode: '恢复码或一次性重置码', recoveryWarning: '请立即保存恢复码。它只显示一次，可用于自助重置密码。', register: '注册', remainingToday: '每12小时可转入一次，每次最多 {limit} 币 · 次日到账', resetPassword: '重置密码', saveNickname: '保存', security: '账号安全', separateHint: '系统会自动生成排行榜昵称，注册后可自行修改；浏览器游戏币仍保留在当前设备。', setNickname: '设置昵称', signedInAs: '当前玩家', transfer: '转入会员币', transferAmount: '转入数量', username: '用户名', usernameHint: '6–20 位字母、数字或下划线', wait: '请稍候…',
  }
}

function RecoveryCodeNotice({ code, copy, onDone }: { code: string; copy: ReturnType<typeof getMemberCopy>; onDone: () => void }) {
  return <div className="mt-3 rounded-2xl bg-amber-100 p-3 text-center"><p className="text-xs text-black/65">{copy.recoveryWarning}</p><strong className="mt-2 block select-all font-mono text-lg tracking-wider">{code}</strong><button className="mt-2 text-xs underline" onClick={onDone} type="button">{copy.close}</button></div>
}
