import { isExclusiveGame } from './exclusive-games'
import { hasExclusiveAccess } from './exclusive-games.server'
import { getMemberIdentityFromRequest } from '#/lib/member-auth.server'
import { siteConfig } from '#/lib/site-config'

export async function authorizeGgemuDownload(request: Request) {
    const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }
    const cookieName = new URL(request.url).protocol === 'https:' ? '__Host-ucg999_member' : 'ucg999_member'
    if (!request.headers.get('cookie')?.split(';').some(c => c.trim().startsWith(cookieName + '=') && c.trim().length > cookieName.length + 1) || !await getMemberIdentityFromRequest(request))
      return Response.json({ error: 'login_required' }, { status: 401, headers })
    const params = new URL(request.url).searchParams
    const slug = params.get('game') ?? ''
    const locale = params.get('locale') ?? ''
    if (!slug || slug.length > 512 || /[/\\?#]/.test(slug) || /^\.{1,2}$/.test(slug) || !['zh-CN', 'zh-TW', 'en', 'ja'].includes(locale))
      return Response.json({ error: 'invalid_game' }, { status: 400, headers })
    if (isExclusiveGame(slug) && !await hasExclusiveAccess(request))
      return Response.json({ error: 'vip_required' }, { status: 403, headers })
    const url = new URL('https://ggemu.com/' + locale + '/download/' + encodeURIComponent(slug))
    url.searchParams.set('r', siteConfig.GGEMU_REFCODE)
    url.searchParams.set('embed', '1')
    return Response.json({ url: url.href }, { headers })
}
