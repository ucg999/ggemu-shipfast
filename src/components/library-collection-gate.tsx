import type { Locale } from '#/lib/ggemu'
import { siteConfig } from '#/lib/site-config'

export function libraryCollectionGateUrl(locale: Locale, refcode: string, gameSlug: string) {
  const url = new URL(`https://ggemu.com/${locale}/download/${encodeURIComponent(gameSlug)}`)
  url.searchParams.set('r', refcode)
  url.searchParams.set('embed', '1')
  return url.toString()
}

export function GameDownloadGate({ locale, gameSlug, authorizedUrl, continueLabel, onClose, onContinue }: {
  locale: Locale
  gameSlug: string
  authorizedUrl?: string
  continueLabel?: string
  onClose: () => void
  onContinue: () => void
}) {
  const english = locale === 'en'
  return <div className="fixed inset-0 z-[300] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={english ? 'Download page' : '下载页面'}>
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
      <span className="text-sm font-semibold">{english ? 'Download page' : '下载页面'}</span>
      <button className="rounded-lg border border-white/30 px-3 py-1 text-sm" type="button" onClick={onClose}>{english ? 'Close' : '关闭'}</button>
    </div>
    <iframe className="min-h-0 w-full flex-1 border-0 bg-white" src={authorizedUrl ?? libraryCollectionGateUrl(locale, siteConfig.GGEMU_REFCODE, gameSlug)} title={english ? 'GGemu download page' : 'GGemu 下载页面'} allow="autoplay; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
    <div className="flex justify-center border-t border-white/20 bg-black px-4 py-3">
      <button className="btn btn-warning min-w-40" type="button" onClick={onContinue}>{continueLabel ?? (english ? 'Continue download' : '继续下载')}</button>
    </div>
  </div>
}
