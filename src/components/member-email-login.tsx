import { useState } from 'react'
import type { Locale } from '#/lib/ggemu'
import { submitEmailLogin } from '#/lib/member-client'
import { InvitationCodeExchange } from './invitation-code-exchange'

export function MemberEmailLogin({ locale, onDone, onLegacy }: {
  locale: Locale; onDone: () => void; onLegacy: () => void
}) {
  const english = locale === 'en'
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [invite, setInvite] = useState('')
  const [ticket, setTicket] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const field = 'mt-1 h-11 w-full rounded-xl border border-black/20 px-3 outline-none focus:border-black'
  async function sendCode(event: React.MouseEvent<HTMLButtonElement>) {
    const address = event.currentTarget.form?.elements.namedItem('email') as HTMLInputElement | null
    if (!address?.reportValidity()) return
    setBusy(true); setNotice(''); setError('')
    try {
      const response = await fetch('/api/member', {method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'email-code-send',email})})
      const result = await response.json()
      if (!response.ok) throw Error(result.error || '验证码发送失败')
      setTicket(''); setCode(''); setNotice(english ? 'Check your email for the code.' : '验证码已发送，请查看邮箱。')
    } catch (cause) { setError(cause instanceof Error ? cause.message : '请稍后重试') }
    finally { setBusy(false) }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true); setNotice(''); setError('')
    try {
      const result = await submitEmailLogin(email, code, ticket ? invite : '')
      if (result.ticket) setTicket(result.ticket)
      else onDone()
    } catch (cause) { setError(cause instanceof Error ? cause.message : '登录失败，请重试') }
    finally { setBusy(false) }
  }
  return <>
    <form className="mt-5 space-y-3" onSubmit={submit}>
      <label className="block text-sm font-medium">{english ? 'Email' : '邮箱'}
        <input name="email" className={field} type="email" autoComplete="email" maxLength={254} required disabled={busy}
          value={email} onChange={event => { setEmail(event.target.value); setCode(''); setTicket(''); setInvite(''); setError(''); setNotice('') }} />
      </label>
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-sm font-medium">{english ? 'Email code' : '邮箱验证码'}
          <input name="emailCode" className={field} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
            maxLength={6} required disabled={busy} value={code} onChange={event => { setCode(event.target.value.replace(/\D/g,'')); setTicket(''); setError('') }} />
        </label>
        <button className="h-11 shrink-0 rounded-xl border border-black/20 px-3 text-sm disabled:opacity-40" type="button"
          disabled={busy || !email.trim()} onClick={sendCode}>{english ? 'Send code' : '发送验证码'}</button>
      </div>
      {ticket && <>
        <label className="block text-sm font-medium">{english ? 'Invitation code for first registration' : '首次注册邀请码'}
          <input name="invitationCode" className={field} placeholder="UCG-XXXXX-XXXXX" required maxLength={15}
            value={invite} onChange={event => setInvite(event.target.value.toUpperCase())} />
        </label>
        <InvitationCodeExchange locale={locale} email={email} ticket={ticket} onCode={setInvite} />
      </>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="text-sm text-black/65">{notice}</p>}
      <button className="h-11 w-full rounded-full bg-amber-400 font-semibold hover:bg-amber-300 disabled:opacity-50" type="submit" disabled={busy}>
        {busy ? (english ? 'Please wait…' : '请稍候…') : ticket ? (english ? 'Register and sign in' : '注册并登录') : (english ? 'Continue' : '继续')}
      </button>
    </form>
    <button className="mt-3 min-h-11 w-full rounded-full border border-black/20 text-sm font-medium hover:bg-black/5" type="button" disabled={busy} onClick={onLegacy}>
      {english ? 'Sign in with username and password' : '旧账号登录（用户名和密码）'}
    </button>
  </>
}
