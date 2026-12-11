import { Link, createFileRoute, notFound, redirect, useRouterState } from '@tanstack/react-router'
import { SiteLayout } from '#/components/site-layout'
import { PspDiscCollectionButton } from '#/components/psp-disc-collection-button'
import { SwitchLibraryImage } from '#/components/switch-library-image'
import { normalizeLocale } from '#/lib/i18n'
import { SWITCH_LIBRARY_GAMES, type SwitchLibraryGame } from '#/lib/switch-library'
import { getLocalizedSeoLinks } from '#/lib/seo'
import { SITE_ORIGIN } from '#/lib/site-url'

export const Route = createFileRoute('/$locale/platform/switch/$gameId')({
  loader: ({ params }) => {
    if (params.gameId === "switch-catalog-79485") {
      throw redirect({ to: "/$locale/platform/switch/$gameId", params: { ...params, gameId: "tmnt-splintered-fate" }, statusCode: 301 })
    }
    const game = SWITCH_LIBRARY_GAMES.find((item) => item.id === params.gameId)
    if (!game) throw notFound()
    return game
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return {}
    const locale = normalizeLocale(params.locale)
    const english = locale === 'en'
    const title = english ? `${loaderData.title} | Switch Game Information | Retro Game Hall` : `${loaderData.title}｜Switch游戏资料与截图｜怀旧游戏厅`
    const description = english
      ? `View ${loaderData.title} for Nintendo Switch, including screenshots, publisher, release date, language and version information.`
      : `查看《${loaderData.title}》Switch游戏资料，包括游戏截图、厂商、发行日期、语言、系统要求与版本信息。`
    const canonicalUrl = `${SITE_ORIGIN}/${locale}/platform/switch/${encodeURIComponent(params.gameId)}`
    if (!loaderData.cover) return { meta: [{ title: loaderData.title + '｜Switch游戏库' }, { name: 'robots', content: 'noindex,follow' }] }
    const coverUrl = new URL(loaderData.cover, SITE_ORIGIN).toString()
    return {
      links: getLocalizedSeoLinks({ locale, origin: SITE_ORIGIN, path: `/platform/switch/${params.gameId}` }),
      meta: [{ title }, { name: 'description', content: description }, { name: 'robots', content: 'index,follow,max-image-preview:large' }, { property: 'og:title', content: title }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, { property: 'og:url', content: canonicalUrl }, { property: 'og:image', content: coverUrl }, { name: 'twitter:card', content: 'summary_large_image' }],
      scripts: [{
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'VideoGame',
              '@id': `${canonicalUrl}#game`,
              name: loaderData.title,
              alternateName: loaderData.foreignTitle || undefined,
              description,
              url: canonicalUrl,
              image: [coverUrl, ...loaderData.screenshots.map(src => new URL(src, SITE_ORIGIN).toString())],
              gamePlatform: 'Nintendo Switch',
              genre: loaderData.genre,
              publisher: { '@type': 'Organization', name: loaderData.publisher },
              datePublished: loaderData.releaseDate,
              inLanguage: locale,
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: '首页', item: `${SITE_ORIGIN}/${locale}` },
                { '@type': 'ListItem', position: 2, name: 'Switch游戏库', item: `${SITE_ORIGIN}/${locale}/platform/switch` },
                { '@type': 'ListItem', position: 3, name: loaderData.title, item: canonicalUrl },
              ],
            },
          ],
        }).replace(/</g, '\\u003c'),
      }],
    }
  },
  component: SwitchGameDetailPage,
})

function SwitchGameDetailPage() {
  return <SwitchGameDetail game={Route.useLoaderData()} lang={normalizeLocale(Route.useParams().locale)} platform="switch" />
}

const DOWNLOAD_QR_LAYOUTS: Record<string, { width: number; height: number; x: number[]; y: number[]; size?: number[] }> = {
  'dynasty-warriors-3-remastered': { width: 913, height: 270, x: [58, 373, 685], y: [58, 61, 61], size: [132, 126, 126] },
  'hinokami-chronicles-2': { width: 925, height: 267, x: [69, 384, 696], y: [63, 66, 66], size: [132, 126, 126] },
  'modern-warfare-4': { width: 910, height: 265, x: [72, 387, 699], y: [60, 63, 63], size: [132, 126, 126] },
  'borderlands-4': { width: 932, height: 272, x: [79, 394, 706], y: [64, 67, 67], size: [132, 126, 126] },
  'onimusha-way-of-the-sword': { width: 916, height: 269, x: [71, 386, 698], y: [60, 63, 63], size: [132, 126, 126] },
  'grand-theft-auto-vi': { width: 922, height: 278, x: [85, 399, 711], y: [69, 71, 71], size: [118, 114, 114] },
  'switch2-125365': { width: 922, height: 274, x: [76, 391, 703], y: [68, 71, 71], size: [121, 115, 115] },
  'switch2-125363': { width: 940, height: 268, x: [91, 406, 718], y: [70, 73, 73], size: [121, 115, 115] },
  'switch2-125359': { width: 934, height: 265, x: [86, 401, 713], y: [64, 67, 67], size: [121, 115, 115] },
  'switch2-125367': { width: 937, height: 271, x: [83, 398, 710], y: [66, 69, 69], size: [121, 115, 115] },
  'switch2-125551': { width: 937, height: 275, x: [88, 403, 715], y: [64, 67, 67], size: [121, 115, 115] },
  'switch2-125553': { width: 897, height: 266, x: [69, 384, 696], y: [66, 69, 69], size: [121, 115, 115] },
  'switch2-125543': { width: 921, height: 265, x: [79, 394, 706], y: [64, 68, 68], size: [121, 115, 115] },
  'switch2-125596': { width: 924, height: 268, x: [88, 404, 716], y: [65, 68, 68], size: [121, 115, 115] },
  'switch2-125613': { width: 900, height: 262, x: [80, 396, 708], y: [66, 69, 69], size: [121, 115, 115] },
  'switch2-125599': { width: 899, height: 263, x: [72, 388, 700], y: [63, 66, 66], size: [121, 115, 115] },
  'switch2-125357': { width: 928, height: 269, x: [80, 396, 708], y: [63, 65, 65], size: [121, 115, 115] },
  'switch2-125353': { width: 933, height: 281, x: [81, 393, 705], y: [67, 67, 67] },
  'switch2-125549': { width: 927, height: 275, x: [72, 388, 700], y: [63, 66, 66], size: [121, 115, 115] },
  'switch2-125547': { width: 929, height: 278, x: [83, 398, 710], y: [65, 68, 68], size: [121, 115, 115] },
  'switch2-125544': { width: 935, height: 264, x: [89, 404, 716], y: [69, 72, 72], size: [121, 115, 115] },
  'switch2-125361': { width: 944, height: 271, x: [89, 404, 716], y: [68, 71, 71], size: [121, 115, 115] },
  'switch2-125505': { width: 940, height: 271, x: [85, 400, 712], y: [67, 70, 70], size: [121, 115, 115] },
  'switch2-125375': { width: 929, height: 255, x: [76, 390, 702], y: [61, 64, 64], size: [121, 115, 115] },
  'switch2-125373': { width: 930, height: 266, x: [87, 402, 714], y: [68, 71, 71], size: [121, 115, 115] },
  'switch2-125371': { width: 942, height: 276, x: [89, 404, 716], y: [71, 74, 74], size: [121, 115, 115] },
  'switch2-125377': { width: 944, height: 279, x: [103, 418, 730], y: [77, 79, 79], size: [121, 115, 115] },
  'switch2-125369': { width: 940, height: 284, x: [83, 398, 710], y: [66, 69, 69], size: [121, 115, 115] },
  'switch2-125351': { width: 918, height: 279, x: [70, 383, 695], y: [63, 63, 63] },
}

export function SwitchGameDetail({ game, lang, platform }: { game: SwitchLibraryGame; lang: ReturnType<typeof normalizeLocale>; platform: 'switch' | 'switch2' | 'pc' }) {
  const platformName = platform === 'pc' ? 'PC' : platform === 'switch2' ? 'Switch 2' : 'Switch'
  const qrLayout = DOWNLOAD_QR_LAYOUTS[game.id]
  const copy = getCopy(lang)
  const isProStandalone = useRouterState({ select: state => state.location.hash === 'PRO' || state.location.hash === '#PRO' })
  return <SiteLayout locale={lang} hideFooter>
      <main className="min-h-screen bg-base-200 px-3 py-5 sm:px-6 lg:px-8">
        <article className="mx-auto max-w-6xl">
          {!isProStandalone ? <Link className="mb-4 inline-flex items-center gap-1 text-sm text-base-content/65" params={{ locale: lang, platformId: platform }} hash={platform === 'pc' ? undefined : 'switch-card-' + game.id} to="/$locale/platform/$platformId">← {copy.back.replace('Switch', platformName)}</Link> : null}
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <section className={platform === 'pc' ? 'min-w-0 [container-type:inline-size]' : 'min-w-0'}>
              <header className="mb-7 w-full max-w-2xl text-center">
                <h1 className="border-b border-dashed border-base-content/20 pb-4 text-4xl font-bold tracking-tight sm:text-5xl">{game.title}</h1>
                {platform === 'pc' && game.shareVersion && <p className="mt-3 text-sm font-semibold sm:text-base">{game.shareVersion}</p>}
                {game.foreignTitle ? <p className="mt-3 text-sm text-base-content/60">{game.foreignTitle}</p> : null}
                <SwitchLibraryImage
                  className={platform === 'pc' ? 'mt-5 aspect-[600/338] w-full rounded-lg lg:w-[min(calc(100%+3rem),100cqw)]' : 'mt-5 aspect-[600/338] w-full rounded-lg'}
                  src={game.cover}
                  alt={`${game.title} ${copy.screenshot} 1`}
                  eager
                />
              </header>
              {game.description && <section className="mb-7 max-w-3xl" aria-labelledby="switch-game-description">
                <h2 id="switch-game-description" className="mb-3 text-xl font-semibold">
                  {{ 'zh-CN': '游戏介绍', 'zh-TW': '遊戲介紹', en: 'About the game', ja: 'ゲーム紹介' }[lang]}
                </h2>
                <div className="space-y-3 text-sm leading-7 text-base-content/80 sm:text-base">
                  {(game.description ? getDescriptionSections(game, lang) : []).map((paragraph, index) => (
                    paragraph.startsWith('## ') ? (
                      <h3 className="border-b border-base-300 pb-2 pt-3 text-base font-semibold text-base-content sm:text-lg" key={index}>
                        {paragraph.slice(3)}
                      </h3>
                    ) : <p className="whitespace-pre-line" key={index}>{paragraph}</p>
                  ))}
                </div>
              </section>}
              {game.screenshots.length > 0 ? <h2 className="mb-2 text-xl font-semibold">{copy.screenshots}</h2> : null}
              <div className="grid grid-cols-2 gap-3">
                {game.screenshots.map((src, index) => (
                  <figure className="min-w-0 overflow-hidden rounded-lg bg-base-100" key={src}>
                    <SwitchLibraryImage
                      className="aspect-[600/338] w-full"
                      src={src}
                      alt={`${game.title} ${copy.screenshot} ${index + 2}`}
                    />
                  </figure>
                ))}
              </div>
            </section>
            <div className="lg:sticky lg:top-20">
            <aside className="rounded-xl bg-base-100 p-5 shadow-sm">
              <h2 className="text-xl font-semibold">{copy.information}</h2>
              <dl className="mt-4 divide-y divide-base-200 text-sm">
                <div className="flex justify-between gap-4 py-3"><dt className="text-base-content/50">{copy.gameName}</dt><dd className="text-right">{game.title}</dd></div>
                <div className="flex justify-between gap-4 py-3"><dt className="text-base-content/50">{copy.genre}</dt><dd className="text-right">{game.genre}</dd></div>
                <div className="flex justify-between gap-4 py-3"><dt className="text-base-content/50">{copy.platform}</dt><dd>{platformName}</dd></div>
                <div className="flex justify-between gap-4 py-3"><dt className="text-base-content/50">{copy.publisher}</dt><dd className="text-right">{game.publisher}</dd></div>
                {game.releaseDate && <div className="flex justify-between gap-4 py-3"><dt className="text-base-content/50">{copy.release}</dt><dd>{game.releaseDate}</dd></div>}
                <div className="flex justify-between gap-4 py-3"><dt className="text-base-content/50">{copy.requiredSystem}</dt><dd className="text-right">{game.requiredSystem}</dd></div>
                {game.language && <div className="flex justify-between gap-4 py-3"><dt className="text-base-content/50">{copy.language}</dt><dd>{game.language}</dd></div>}
              </dl>
            </aside>
            {platform !== 'pc' && <div className="mt-4 flex flex-col gap-3">
              {game.videoUrl ? <a className="btn btn-outline" href={game.videoUrl} target="_blank" rel="noopener noreferrer">{copy.videoButton}</a> : <button className="btn btn-outline" disabled type="button">{copy.videoPending}</button>}
            </div>}

          {platform === 'switch2' || platform === 'pc' ? (
            game.downloadQrImage && qrLayout ? (
              <details className="mt-4 rounded-xl bg-base-100 p-3 shadow-sm">
                <summary className="cursor-pointer text-center font-semibold">免费下载</summary>
                <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
                  {[
                    { label: '百度网盘', code: game.extractionCode ?? 'regx' },
                    { label: '夸克网盘' },
                    { label: '迅雷网盘' },
                  ].map(({ label, code }, index) => (
                    <figure className="mx-auto w-full max-w-48 rounded-md bg-white p-3 text-center text-sm text-gray-900" key={label}>
                      <figcaption className="font-semibold">{label}</figcaption>
                      <div className="relative mx-auto mt-2 overflow-hidden bg-white" style={{ width: qrLayout.size?.[index] ?? 128, height: qrLayout.size?.[index] ?? 128 }} role="img" aria-label={label + '二维码'}>
                        <img className="absolute max-w-none" style={{ width: qrLayout.width, height: qrLayout.height, left: -qrLayout.x[index], top: -qrLayout.y[index] }} src={game.downloadQrImage} alt="" />
                      </div>
                      {code && <p className="mt-2">提取码 <strong>{code}</strong></p>}
                    </figure>
                  ))}
                </div>
              </details>
            ) : game.sourceUrl && <a className="btn btn-outline mt-4 w-full" href={game.sourceUrl} target="_blank" rel="noopener noreferrer">免费下载</a>
          ) : platform === 'switch' && <section className="mt-4 rounded-xl bg-base-100 p-5 shadow-sm">
            <div className="flex flex-col gap-3">
              <div className="text-sm leading-6 text-base-content/75">
                <p>解压密码：进群可见</p>
                <p>游戏交流Q群：62119057</p>
              </div>
              <PspDiscCollectionButton gameId={game.id} locale={lang} platform="switch" />
              {game.shareQr || game.quarkQr ? (
                <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs">
                  {[['百度网盘', game.shareQr], ['夸克网盘', game.quarkQr]].map(([name, qr]) => qr ? (
                    <figure className="min-w-0" key={name}>
                      <img className="mx-auto h-auto w-full max-w-[150px]" src={qr} alt={name + '二维码'} width={150} height={150} loading="lazy" />
                      <figcaption className="mt-1">{name}</figcaption>
                    </figure>
                  ) : null)}
                </div>
              ) : null}
              {game.extractionCode || game.shareVersion ? <div className="flex flex-col gap-1 text-sm text-base-content/60">
                {game.extractionCode ? <span>{copy.extractionCode}：{game.extractionCode}</span> : null}
                {game.shareVersion ? <span>{copy.version}：{game.shareVersion}</span> : null}
              </div> : null}
            </div>
          </section>}
          {platform === 'pc' && game.id === 'dynasty-warriors-3-remastered' && (
            <section className="mt-4 rounded-xl bg-base-100 p-4 shadow-sm" lang="zh-CN">
              <h2 className="border-l-4 border-sky-500 pl-2 font-bold">系统需求</h2>
              <div className="mt-3 grid grid-cols-1 gap-3">
                {[
                  ['最低配置要求', 'Intel Core i7-8700 / AMD Ryzen 7 2700X', 'GeForce GTX 1060、Radeon RX 5600 XT 或 Intel Arc A380（均需 6 GB 显存）', '低画质，30 FPS'],
                  ['推荐配置要求', 'Intel Core i7-10700K / AMD Ryzen 7 3700X', 'GeForce RTX 3060（8 GB）或 Radeon RX 6700 XT（12 GB）', '高画质，60 FPS'],
                ].map(([title, cpu, gpu, target]) => (
                  <div key={title} className="rounded-lg border border-base-300 p-3 text-xs leading-relaxed">
                    <h3 className="mb-2 border-b border-base-300 pb-1 font-bold">{title}</h3>
                    <ul className="list-disc space-y-1 pl-4">
                      <li>系统：Windows 11，64 位处理器和操作系统</li>
                      <li>处理器：{cpu} 或以上</li><li>内存：16 GB RAM</li><li>显卡：{gpu} 或以上</li>
                      <li>DirectX 12，宽带互联网连接</li><li>存储空间：60 GB 可用空间</li>
                      <li>声卡：支持 48000 Hz / 16 bit 立体声播放</li>
                      <li>启用画质提升功能时，目标为 1920 × 1080、{target}。</li>
                    </ul>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs">配置以 Windows 11 的系统需求为准。高于 Full HD 的分辨率或超宽屏可能需要更多显存。</p>
            </section>
          )}
          {platform === 'pc' && game.id === 'modern-warfare-4' && (
            <section className="mt-4 rounded-xl bg-base-100 p-4 shadow-sm" lang="zh-CN">
              <h2 className="border-l-4 border-sky-500 pl-2 font-bold">系统需求</h2>
              <div className="mt-3 grid grid-cols-1 gap-3">
                {[
                  ['最低配置要求', 'Windows 10', 'AMD Ryzen 5 1400 / Intel Core i5-6600', '8 GB', 'AMD Radeon RX 470 / NVIDIA GeForce GTX 970 或 GTX 1060 / Intel Arc A580'],
                  ['推荐配置要求', 'Windows 11', 'AMD Ryzen 5 3600 / Intel Core i7-8700K', '16 GB', 'AMD Radeon RX 6600 XT / NVIDIA GeForce RTX 3060 / Intel Arc B580'],
                ].map(([title, os, cpu, ram, gpu]) => (
                  <div key={title} className="min-w-0 rounded-lg border border-base-300 p-3 text-xs leading-relaxed">
                    <h3 className="mb-2 border-b border-base-300 pb-1 font-bold">{title}</h3>
                    <ul className="list-disc space-y-1 pl-4">
                      <li>需要 64 位处理器和操作系统</li>
                      <li>操作系统：{os} 64 位（最新更新）</li>
                      <li>处理器：{cpu}</li><li>内存：{ram} RAM</li><li>显卡：{gpu}</li>
                      <li>网络：宽带互联网连接</li><li>存储空间：发布时需在 SSD 上预留 115 GB</li>
                      <li>声卡：兼容 DirectX</li>
                    </ul>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs leading-relaxed">Windows 试用版、Beta 版或 Insider 预览版可能不受支持。</p>
            </section>
          )}
          {platform === 'pc' && game.id === 'borderlands-4' && (
            <section className="mt-4 rounded-xl bg-base-100 p-4 shadow-sm" lang="zh-CN">
              <h2 className="border-l-4 border-sky-500 pl-2 font-bold">系统需求</h2>
              <div className="mt-3 grid grid-cols-1 gap-3">
                {[
                  ['最低配置要求', 'Intel Core i7-9700 / AMD Ryzen 7 2700X', '16 GB', 'NVIDIA GeForce RTX 2070 / AMD Radeon RX 5700 XT / Intel Arc A580', '处理器需要 8 个 CPU 核心，显卡需要 8 GB 显存。'],
                  ['推荐配置要求', 'Intel Core i7-12700 / AMD Ryzen 7 5800X', '32 GB', 'NVIDIA GeForce RTX 3080 / AMD Radeon RX 6800 XT / Intel Arc B580', ''],
                ].map(([title, cpu, ram, gpu, note]) => (
                  <div key={title} className="min-w-0 rounded-lg border border-base-300 p-3 text-xs leading-relaxed">
                    <h3 className="mb-2 border-b border-base-300 pb-1 font-bold">{title}</h3>
                    <ul className="list-disc space-y-1 pl-4">
                      <li>需要 64 位处理器和操作系统</li>
                      <li>操作系统：Windows 10 / Windows 11</li>
                      <li>处理器：{cpu}</li><li>内存：{ram} RAM</li><li>显卡：{gpu}</li>
                      <li>存储空间：需要 100 GB 可用空间，必须使用 SSD。</li>
                      {note && <li>附注：{note}</li>}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}
          {platform === 'pc' && game.id === 'onimusha-way-of-the-sword' && (
            <section className="mt-4 rounded-xl bg-base-100 p-4 shadow-sm" lang="zh-CN">
              <h2 className="border-l-4 border-sky-500 pl-2 font-bold">系统需求</h2>
              <div className="mt-3 grid grid-cols-1 gap-3">
                {[
                  ['最低配置要求', 'Intel Core i5-8400 / AMD Ryzen 3 3100', 'GeForce GTX 1660（6 GB）/ Radeon RX 5500 XT（8 GB）', '低', 30],
                  ['推荐配置要求', 'Intel Core i5-10400 / AMD Ryzen 5 3600', 'GeForce RTX 2060 Super（8 GB）/ Radeon RX 6600（8 GB）', '中', 60],
                ].map(([title, cpu, gpu, quality, fps]) => (
                  <div key={title} className="min-w-0 rounded-lg border border-base-300 p-3 text-xs leading-relaxed">
                    <h3 className="mb-2 border-b border-base-300 pb-1 font-bold">{title}</h3>
                    <ul className="list-disc space-y-1 pl-4">
                      <li>需要 64 位处理器和操作系统</li>
                      <li>操作系统：Windows 11</li><li>处理器：{cpu}</li><li>内存：16 GB RAM</li>
                      <li>显卡：{gpu}</li><li>DirectX 版本：12</li><li>存储空间：50 GB 可用空间（必须使用 SSD）</li>
                    </ul>
                    <p className="mt-2">使用超分辨率时，1080p、{quality}画质下的目标为 {fps} 帧/秒。高负载场景中帧率可能下降。</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs leading-relaxed">附注：内容及规格可能在不另行通知的情况下变更。超分辨率技术支持 NVIDIA DLSS 4.5 和 AMD FSR 3.1，以上帧率在 DLSS 4.0 / FSR 3.1 状态下测得。同时录制视频、直播或运行其他应用时，建议根据使用情况增加内存容量。</p>
            </section>
          )}
          {platform === 'pc' && game.id === 'grand-theft-auto-vi' && (
            <section className="mt-3 space-y-3 rounded-xl bg-base-100 p-4 text-xs leading-relaxed text-base-content/80" lang="zh-CN">
              <h2 className="text-sm font-bold">12 月 11 日更新（启动器整合版 v0.2.10）</h2>
              <ol className="list-decimal space-y-2 pl-4">
                <li>Darner 已更新至 12 月 10 日版，修复了 F1 菜单。启动时可选 Series X、Series S 或预编译着色器模式。进入游戏后，按 F1 可调整画面设置。</li>
                <li>LarpCity 新增独立的正式版和测试版入口。推荐使用稳定的正式版 v1.3.0。想尝试新修复的玩家可选测试版 v1.3.1-rc.4，比正式版多 167 项修复。</li>
              </ol>
              <a className="block" href="/pc-library/grand-theft-auto-vi/launcher.png" target="_blank" rel="noopener noreferrer">
                <img className="w-full rounded-lg" width="749" height="448" loading="lazy" src="/pc-library/grand-theft-auto-vi/launcher.png" alt="启动器整合版 v0.2.8 的 ReVictory 界面，点击查看原图" />
              </a>
              <p>首次进入游戏时，着色器加载约需 5 分钟。</p>
              <h2 className="border-b border-base-300 pb-2 text-sm font-bold">网盘目录说明</h2>
              <h3 className="font-semibold">GAME → 游戏本体</h3>
              <p>建议优先下载 GAME 中的游戏本体文件。解压后得到的「Grand Theft Auto VI」文件夹就是完整的游戏本体。</p>
              <h3 className="font-semibold">PLAY → Windows 移植启动器</h3>
              <p>PLAY 中收录了不同开发团队制作的 Windows 移植启动器。下载并解压后，在启动器中选择 GAME 解压得到的「Grand Theft Auto VI」目录，即可尝试启动游戏。</p>
              <h2 className="border-b border-base-300 pb-2 text-sm font-bold">如何使用移植启动器运行游戏？</h2>
              <h3 className="font-semibold">第一步：解压游戏本体和启动器</h3>
              <p>分别解压 GAME 游戏本体和 PLAY 中选择的移植启动器。</p>
              <p>解压完成后，双击对应的「移植启动器.exe」运行程序。</p>
              <h3 className="font-semibold">第二步：指定游戏本体目录</h3>
              <p>将解压得到的「Grand Theft Auto VI」文件夹拖入启动器，也可以点击程序中的「选择目录」手动指定路径。</p>
              <div className="space-y-1 border-l-2 border-success pl-3">
                <h4 className="font-semibold">目录识别注意</h4>
                <p>选择的游戏目录中应该能够直接看到 <code className="break-all">game_scarlett_master.exe</code> 文件，不要选择错误的上级目录。</p>
              </div>
              <h3 className="font-semibold">第三步：启动游戏</h3>
              <p>当启动器提示「游戏目录可用」后，点击「开始游戏」即可尝试运行。</p>
              <p>首次启动如果出现语言选择界面，可以选择「中文（简体）」。</p>
              <div className="space-y-2 border-t border-base-300 pt-3">
                <h3 className="font-semibold">最后说明</h3>
                <p>以上帧率及运行进度均来自各个开发项目公开的测试记录，不同硬件、驱动版本和运行环境可能产生不同结果。</p>
                <p>目前 GTA VI Windows 移植仍处于早期尝试阶段，部分版本能够进入序幕甚至初步探索游戏世界，但低帧率、画面异常、程序退出等问题依然存在。</p>
                <p>建议先下载 GAME 游戏本体，再根据自己的显卡型号选择 PLAY 中的启动器。后续项目更新时，只需要替换启动器即可继续测试。</p>
              </div>
            </section>
          )}
            </div>
          </div>

        </article>
      </main>
    </SiteLayout>
}

function getCopy(lang: ReturnType<typeof normalizeLocale>) {
  if (lang === 'zh-TW') return { back: '返回Switch遊戲庫', information: '遊戲資訊', gameName: '遊戲名稱', genre: '遊戲類型', platform: '平台', publisher: '遊戲廠商', language: '語言', release: '發行日期', requiredSystem: '所需系統', screenshots: '遊戲截圖', screenshot: '遊戲截圖', videoPending: '影片待更新', videoButton: '遊戲影片', downloadButton: '遊戲分享', preparing: '分享資源待添加', extractionCode: '提取碼', version: '版本號' }
  if (lang === 'en') return { back: 'Back to Switch Library', information: 'Game information', gameName: 'Game title', genre: 'Genre', platform: 'Platform', publisher: 'Publisher', language: 'Language', release: 'Release date', requiredSystem: 'Required system', screenshots: 'Screenshots', screenshot: 'screenshot', videoPending: 'Video coming soon', videoButton: 'Game video', downloadButton: 'Game share', preparing: 'Share link coming soon', extractionCode: 'Extraction code', version: 'Version' }
  if (lang === 'ja') return { back: 'Switchライブラリへ戻る', information: 'ゲーム情報', gameName: 'ゲーム名', genre: 'ジャンル', platform: '機種', publisher: 'メーカー', language: '言語', release: '発売日', requiredSystem: '必要システム', screenshots: 'スクリーンショット', screenshot: 'スクリーンショット', videoPending: '動画更新待ち', videoButton: 'ゲーム動画', downloadButton: 'ゲーム共有', preparing: '共有リンク準備中', extractionCode: '抽出コード', version: 'バージョン' }
  return { back: '返回Switch游戏库', information: '游戏信息', gameName: '游戏名称', genre: '游戏类型', platform: '平台', publisher: '游戏厂商', language: '语言', release: '发行日期', requiredSystem: '所需系统', screenshots: '游戏截图', screenshot: '游戏截图', videoPending: '视频待更新', videoButton: '游戏视频', downloadButton: '游戏分享', preparing: '分享资源待添加', extractionCode: '提取码', version: '版本号' }
}


function getDescriptionSections(game: (typeof SWITCH_LIBRARY_GAMES)[number], lang: ReturnType<typeof normalizeLocale>) {
  const paragraphs = game.description.split(/\n\s*\n/).filter(Boolean)
  if (!game.id.startsWith('switch-catalog-') && !sourceMergedGames.has(game.id)) return paragraphs

  const labels = {
    'zh-CN': ['玩法与特色', '来源版本说明'],
    'zh-TW': ['玩法與特色', '來源版本說明'],
    en: ['Gameplay and features', 'Source edition notes'],
    ja: ['ゲームの特徴', '掲載版について'],
  }[lang]
  const [intro, ...details] = paragraphs
  const sections = paragraphs.some(paragraph => paragraph.startsWith('## '))
    ? paragraphs
    : [intro, ...(details.length ? ['## ' + labels[0], ...details] : [])].filter(Boolean)
  if (game.shareVersion) sections.push('## ' + labels[1], game.shareVersion)
  return sections
}

const sourceMergedGames = new Set(["tmnt-splintered-fate","diablo-2-resurrected","tales-of-eternia-remastered"])
