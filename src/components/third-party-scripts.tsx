import { siteConfig } from '#/lib/site-config'

export function ThirdPartyScripts({ pathname }: Readonly<{ pathname: string }>) {
  return (
    <>
      <GoogleAnalytics />
      <GoogleAdsense disabled={isGamePlayPath(pathname)} />
    </>
  )
}

export function isGamePlayPath(pathname: string) {
  return /^\/(?:[^/]+\/)?games\/[^/]+\/play\/?$/.test(pathname)
}

function GoogleAnalytics() {
  const analyticsId = siteConfig.GOOGLE_ANALYTICS_ID.trim()

  if (!analyticsId) {
    return null
  }

  return <script async src="/shared/google-analytics.js" data-measurement-id={analyticsId} />
}

function GoogleAdsense({ disabled }: Readonly<{ disabled: boolean }>) {
  const client = siteConfig.GOOGLE_ADSENSE_CLIENT.trim()

  if (disabled || !client) {
    return null
  }

  return (
    <script
      async
      crossOrigin="anonymous"
      src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
        client,
      )}`}
    />
  )
}
