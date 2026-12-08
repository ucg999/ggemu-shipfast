import {AutomaticGameRefundRecovery} from '#/components/automatic-game-refund-recovery'
import { GAME_RANKINGS_ENABLED } from '#/lib/game-rankings'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from '@tanstack/react-router'

import { ThirdPartyScripts } from '#/components/third-party-scripts'
import { WantedPlaytimeTracker } from '#/components/wanted-playtime-tracker'
import { MemberPlaytimeTracker } from '#/components/member-playtime-tracker'
import { MemberWeeklyRewards } from '#/components/member-weekly-rewards'
import { getDocumentLang, getSeoOrigin } from '#/lib/seo'
import { serializeSiteConfig, siteConfig } from '#/lib/site-config'
import { getSiteThemeInitScript } from '#/lib/site-themes'
import appCss from '../styles.css?url'

const defaultSocialImagePath = '/og.png'
const secretGameUrl = 'https://clever-spider-5915.puter.site/'

function getDefaultSocialImage(origin?: string) {
  return origin ? `${origin}${defaultSocialImagePath}` : defaultSocialImagePath
}

function getPwaInstallInitScript() {
  return `
    window.__GGEMU_INSTALL_PROMPT__=null;
    window.addEventListener('beforeinstallprompt',function(event){
      event.preventDefault();
      window.__GGEMU_INSTALL_PROMPT__=event;
      window.dispatchEvent(new Event('ggemu:installprompt'));
    });
    if('serviceWorker' in navigator){
      navigator.serviceWorker.register('/sw.js').catch(function(){});
    }
  `
}

export const Route = createRootRoute({
  loader: () => getSeoOrigin(),
  head: ({ loaderData }) => {
    const defaultSocialImage = getDefaultSocialImage(loaderData)

    return {
      meta: [
        {
          charSet: 'utf-8',
        },
        {
          name: 'viewport',
          content:
            'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
        },
        {
          name: 'mobile-web-app-capable',
          content: 'yes',
        },
        {
          name: 'apple-mobile-web-app-capable',
          content: 'yes',
        },
        {
          name: 'apple-mobile-web-app-status-bar-style',
          content: 'black-translucent',
        },
        {
          title: 'Retro Game Hall | Play Classic Games Online',
        },
        {
          name: 'description',
          content:
            'Play classic retro games from GBA, NES, SNES, PS1, N64, Sega Genesis, Arcade and more directly in your browser. No downloads required.',
        },
        {
          name: 'keywords',
          content:
            'retro games online, play GBA games online, NES games online, SNES games online, PS1 games online, N64 games online, Sega Genesis games, arcade games online, browser emulator games, no download games',
        },
        {
          property: 'og:title',
          content: 'Retro Game Hall | Play Classic Games Online',
        },
        {
          property: 'og:site_name',
          content: 'Retro Game Hall',
        },
        {
          property: 'og:description',
          content:
            'Play GBA, NES, SNES, PS1, N64, Sega Genesis, Arcade and more directly in your browser. No downloads required.',
        },
        {
          property: 'og:type',
          content: 'website',
        },
        {
          property: 'og:image',
          content: defaultSocialImage,
        },
        {
          property: 'og:image:type',
          content: 'image/png',
        },
        {
          property: 'og:image:width',
          content: '1731',
        },
        {
          property: 'og:image:height',
          content: '909',
        },
        {
          property: 'og:image:alt',
          content: 'Retro Game Hall | Play Classic Games Online',
        },
        {
          name: 'twitter:card',
          content: 'summary_large_image',
        },
        {
          name: 'twitter:title',
          content: 'Retro Game Hall | Play Classic Games Online',
        },
        {
          name: 'twitter:description',
          content:
            'Classic retro games playable in your browser across GBA, NES, SNES, PS1, N64, Sega Genesis, Arcade and more.',
        },
        {
          name: 'twitter:image',
          content: defaultSocialImage,
        },
        {
          name: 'twitter:image:alt',
          content: 'Retro Game Hall',
        },
      ],
      links: [
        { rel: 'preconnect', href: 'https://ggemu.com', crossOrigin: 'anonymous' },
        { rel: 'preconnect', href: 'https://storage.ggemu.com', crossOrigin: 'anonymous' },
        { rel: 'dns-prefetch', href: 'https://ggemu.com' },
        { rel: 'dns-prefetch', href: 'https://storage.ggemu.com' },
        {
          rel: 'stylesheet',
          href: appCss,
        },
        {
          rel: 'icon',
          href: '/favicon.ico?v=20261122',
          type: 'image/x-icon',
        },
        {
          rel: 'icon',
          href: '/favicon-32.png?v=20261122',
          type: 'image/png',
          sizes: '32x32',
        },
        {
          rel: 'apple-touch-icon',
          href: '/logo.png',
        },
        {
          rel: 'manifest',
          href: '/manifest.webmanifest',
        },
      ],
    }
  },
  component: RootComponent,
  errorComponent: MaintenanceErrorComponent,
  shellComponent: RootDocument,
})

function RootComponent() {
  const isMiniGame = useRouterState({ select: ({ location }) =>
    (/^\/gba\/?$/.test(location.pathname) && new URLSearchParams(location.searchStr).has('cartridge')) ||
    (/\/PRO$/.test(location.pathname) && new URLSearchParams(location.searchStr).get('embed') === 'home'),
  })
  useEffect(() => {
    // The login cookie is intentionally host-only. Keep every visitor on one
    // canonical host so www and apex never appear to have different accounts.
    if (window.location.hostname === 'www.ucg999.com') {
      const canonicalUrl = new URL(window.location.href)
      canonicalUrl.hostname = 'ucg999.com'
      window.location.replace(canonicalUrl.toString())
    }
  }, [])

  useEffect(() => {
    const protectedMedia = 'img, picture, video, audio, canvas, svg'
    const isProtectedMedia = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest(protectedMedia))
    const preventMediaAction = (event: Event) => {
      if (isProtectedMedia(event.target)) event.preventDefault()
    }
    const preventSaveShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') event.preventDefault()
    }
    const protectMedia = (media: HTMLMediaElement) => {
      if (media.getAttribute('controlslist') !== 'nodownload noremoteplayback') {
        media.setAttribute('controlslist', 'nodownload noremoteplayback')
      }
      if (!media.hasAttribute('disablepictureinpicture')) media.setAttribute('disablepictureinpicture', '')
    }
    const protectPlayers = (root: ParentNode) => {
      if (root instanceof HTMLMediaElement) protectMedia(root)
      root.querySelectorAll<HTMLMediaElement>('video, audio').forEach(protectMedia)
    }

    protectPlayers(document)
    const pending = new Set<Element>()
    let mediaTimer: number | null = null
    const observer = new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(node => {
        if (node instanceof HTMLMediaElement) protectMedia(node)
        else if (node instanceof Element && node.childElementCount > 0) pending.add(node)
      }))
      if (!pending.size || mediaTimer !== null) return
      mediaTimer = window.setTimeout(() => {
        for (const root of pending) {
          let ancestor = root.parentElement
          while (ancestor && !pending.has(ancestor)) ancestor = ancestor.parentElement
          if (root.isConnected && !ancestor) protectPlayers(root)
        }
        pending.clear()
        mediaTimer = null
      }, 100)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    document.addEventListener('contextmenu', preventMediaAction, true)
    document.addEventListener('dragstart', preventMediaAction, true)
    window.addEventListener('keydown', preventSaveShortcut, true)
    return () => {
      observer.disconnect()
      if (mediaTimer !== null) window.clearTimeout(mediaTimer)
      pending.clear()
      document.removeEventListener('contextmenu', preventMediaAction, true)
      document.removeEventListener('dragstart', preventMediaAction, true)
      window.removeEventListener('keydown', preventSaveShortcut, true)
    }
  }, [])

  return <>{!isMiniGame && <><WantedPlaytimeTracker /><MemberPlaytimeTracker />{GAME_RANKINGS_ENABLED && <MemberWeeklyRewards />}</>}<Outlet /></>
}

function MaintenanceErrorComponent({ error, reset }: { error: unknown; reset?: () => void }) {
  const [isSecretGameVisible, setIsSecretGameVisible] = useState(false)
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const locale = getDocumentLang(pathname)
  const maintenance = isMaintenanceError(error)
  const messages = maintenance ? getMaintenanceMessages(locale) : getLoadFailureMessages(locale)

  useEffect(() => {
    console.error('[page-error]', { pathname, maintenance, error })
  }, [error, maintenance, pathname])

  if (isSecretGameVisible) {
    return (
      <main className="min-h-screen bg-base-100 px-4 py-6 text-base-content sm:px-6 lg:px-8">
        <section className="mx-auto flex max-w-7xl flex-col gap-5">
          <div className="flex items-center gap-3">

            <div className="min-w-0">
              <h1 className="text-xl font-semibold leading-tight">
                {siteConfig.SITE_NAME}
              </h1>
              <p className="truncate text-sm font-medium text-primary">
                {siteConfig.SITE_SLOGAN}
              </p>
            </div>
          </div>
          <iframe
            allow="fullscreen"
            className="h-[calc(100vh-7.5rem)] min-h-[30rem] w-full rounded-box border border-base-300 bg-base-200"
            src={secretGameUrl}
            title="Secret Game"
          />
        </section>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-base-100 px-4 py-16 text-base-content sm:px-6 lg:px-8">
      <section className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center text-center">

        <h1 className="mt-5 text-3xl font-semibold leading-tight sm:text-4xl">
          {siteConfig.SITE_NAME}
        </h1>
        <p className="mt-2 max-w-full truncate text-base font-medium text-primary">
          {siteConfig.SITE_SLOGAN}
        </p>
        <h2 className="mt-8 text-2xl font-semibold leading-tight sm:text-3xl">
          {messages.title}
        </h2>
        <p className="mt-4 max-w-xl text-base leading-7 text-base-content/70">
          {messages.description}
        </p>
        <button
          className="btn btn-primary mt-8"
          onClick={() => {
            if (maintenance) setIsSecretGameVisible(true)
            else if (reset) reset()
            else window.location.reload()
          }}
          type="button"
        >
          {maintenance ? 'Play A Secret Game' : messages.retry}
        </button>
      </section>
    </main>
  )
}

function isMaintenanceError(error: unknown) {
  if (error instanceof Response) return error.status === 503
  if (!error || typeof error !== 'object') return false
  const value = error as { status?: unknown; statusCode?: unknown }
  return value.status === 503 || value.statusCode === 503
}

function getLoadFailureMessages(locale: string) {
  if (locale === 'en') return { title: 'Page temporarily failed to load', description: 'Your current page has been preserved. Please try loading it again.', retry: 'Reload' }
  if (locale === 'ja') return { title: 'ページを一時的に読み込めません', description: '現在のページ内容は保持されています。もう一度お試しください。', retry: '再読み込み' }
  if (locale === 'zh-TW') return { title: '頁面暫時載入失敗', description: '已保留當前頁面內容，請重新載入。', retry: '重新載入' }
  return { title: '页面暂时加载失败', description: '已保留当前页面内容，请重新加载。', retry: '重新加载' }
}

function getMaintenanceMessages(locale: string) {
  if (locale === 'en') {
    return {
      title: 'The server is under maintenance',
      description: 'Scheduled maintenance is in progress. We will be back online shortly.',
      retry: 'Play A Secret Game',
    }
  }

  if (locale === 'ja') {
    return {
      title: 'サーバーは現在メンテナンス中です',
      description: '予定されたメンテナンスを実施しています。まもなく再開します。',
      retry: 'Play A Secret Game',
    }
  }

  return {
    title: '当前服务器正在维护',
    description: '我们正在进行计划维护，很快就会恢复访问。',
    retry: 'Play A Secret Game',
  }
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })

  return (
    // The pre-paint theme script owns data-theme and reads browser-only storage.
    // Keep that early theme to avoid flashing; only this root attribute may differ.
    <html lang={getDocumentLang(pathname)} suppressHydrationWarning>
      <head>
        <script src="/shared/hourly-data.js?v=3" />
        <script
          dangerouslySetInnerHTML={{
            __html: getSiteThemeInitScript(),
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: getPwaInstallInitScript(),
          }}
        />
        <HeadContent />
        <script
          dangerouslySetInnerHTML={{
            __html: `window.__SITE_CONFIG__=${serializeSiteConfig()}`,
          }}
        />
        <ThirdPartyScripts pathname={pathname} />
      </head>
      <body>
        {children}
        <AutomaticGameRefundRecovery />
        <Scripts />
      </body>
    </html>
  )
}
