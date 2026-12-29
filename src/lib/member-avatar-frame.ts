import bronze from '../assets/member-avatar-frames/青铜.webp?inline'
import silver from '../assets/member-avatar-frames/白银.webp?inline'
import gold from '../assets/member-avatar-frames/黄金.webp?inline'
import platinum from '../assets/member-avatar-frames/铂金.webp?inline'
import diamond from '../assets/member-avatar-frames/钻石.webp?inline'
import master from '../assets/member-avatar-frames/大师.webp?inline'
import king from '../assets/member-avatar-frames/王者.webp?inline'
import legend from '../assets/member-avatar-frames/传奇.webp?inline'
import type { MEMBER_LEVELS } from './member-level'

type Level = typeof MEMBER_LEVELS[number]
type Frame = {
  // Visible width in the 64-unit avatar slot, and the opaque horizontal bounds in the original 128-unit artwork.
  width: number
  sourceBounds: [left: number, right: number]
  art: string
  rim: [shadow: string, gold: string, glint: string]
  winged?: boolean
  crownWidth?: number
  gem?: 'octagon' | 'diamond' | 'hexagon'
}

const frames: Record<Exclude<Level['id'], 'newbie'>, Frame> = {
  bronze: { art: bronze, width: 42, sourceBounds: [14, 112], rim: ['#673725', '#ce8463', '#ffe0bc'] },
  silver: { art: silver, width: 45, sourceBounds: [15, 112], rim: ['#3c425a', '#adb2c9', '#fafaff'] },
  gold: { art: gold, width: 48, sourceBounds: [15, 113], rim: ['#97541d', '#edb257', '#fff0b6'] },
  platinum: { art: platinum, width: 51, sourceBounds: [8, 120], rim: ['#614467', '#c3a3c2', '#ffebdb'], winged: true, gem: 'diamond' },
  diamond: { art: diamond, width: 54, sourceBounds: [16, 112], rim: ['#813045', '#d87978', '#ffddb6'], winged: true, crownWidth: 23, gem: 'diamond' },
  master: { art: master, width: 57, sourceBounds: [14, 112], rim: ['#354a72', '#83a4cc', '#e9f6ff'], winged: true, crownWidth: 25, gem: 'octagon' },
  king: { art: king, width: 60, sourceBounds: [10, 117], rim: ['#9b5826', '#f0bc66', '#fff5dc'], winged: true, crownWidth: 27 },
  legend: { art: legend, width: 63, sourceBounds: [8, 120], rim: ['#76386b', '#d796b6', '#ffe6d9'], winged: true, crownWidth: 29, gem: 'hexagon' },
}

const claspCuts = {
  star: 'M64 36l6.9 14.2 15.7 2.3-11.4 11.1 2.7 15.7L64 72l-13.9 7.3 2.7-15.7-11.4-11.1 15.7-2.3z',
  diamond: 'M64 29l21 28-21 28-21-28z',
  octagon: 'M64 33l14 8 8 17-22 27-22-27 8-17z',
  hexagon: 'M64 31l22 13v27L64 84 42 71V44z',
}

function wingGlints(animate: boolean, left: number, right: number) {
  return `<defs><path id="glint" d="M0-4.3.8-.85 3.5 0 .8.85 0 4.3-.8.85-3.5 0-.8-.85Z" fill="#fffbe9" stroke="#fff" stroke-width=".3"/></defs>
    ${animate ? '<style>@keyframes twinkle{0%,34%,78%,100%{opacity:.18}55%{opacity:.98}}.wing-glint{animation:twinkle 4.6s ease-in-out infinite}.wing-glint.right{animation-delay:-2.1s}</style>' : '<style>.wing-glint{opacity:.65}</style>'}
    <g transform="translate(${left + 7} 33) scale(1.65)"><use class="wing-glint" href="#glint"/></g>
    <g transform="translate(${right - 6} 46) scale(1.25)"><use class="wing-glint right" href="#glint"/></g>`
}

export function frameMemberAvatar(portrait: string, level: Level, animate = true, isVip = false) {
  const faceClip = '<clipPath id="face"><circle cx="32" cy="32" r="32"/></clipPath>'
  if (level.id === 'newbie') {
    return `<title>新手</title><defs>${faceClip}</defs><g transform="translate(12 12) scale(.625)"><g clip-path="url(#face)">${portrait}</g></g>${isVip ? vipAvatarRim(32, 20, 1.5, animate) : ''}`
  }
  const frame = frames[level.id]
  const [shade, metal, light] = frame.rim
  const [left, right] = frame.sourceBounds
  const scaleX = frame.width / (right - left)
  const crownInset = frame.crownWidth ? 10 : 0
  const scaleY = (frame.width - crownInset) / 110
  const top = (64 - frame.width) / 2
  const crownTop = Math.max(.3, top - 4)
  const bottom = 64 - top
  const x = 32 - (left + right) / 2 * scaleX
  const y = top + crownInset - 4 * scaleY
  const centerY = y + (frame.winged ? 61 : 55) * scaleY
  const radius = 16.8 + (frame.width - 42) * .09
  const rimWidth = 1 + (frame.width - 42) * .055
  const clasp = claspCuts[frame.gem ?? 'star']
  const crownCut = level.id === 'king' || level.id === 'legend'
    ? 'M46 14L55 17 64 3 74 17 83 13 82 21 78 23 77 31Q64 27 51 31L50 23 46 20Z'
    : 'M46 12L56 16 64 4 74 16 82 12 80 19 77 24 76 30Q64 26 52 30L51 25Z'
  return `<title>${level.name}</title><defs>
    <linearGradient id="rim" x1="0" y1="0" x2=".65" y2="1"><stop stop-color="${light}"/><stop offset=".24" stop-color="${metal}"/><stop offset=".5" stop-color="${shade}"/><stop offset=".74" stop-color="${light}"/><stop offset="1" stop-color="${metal}"/></linearGradient>
    ${faceClip}
    <svg id="insignia" viewBox="0 0 128 128" preserveAspectRatio="none"><image href="${frame.art}" width="128" height="128"/></svg>
    <clipPath id="outline"><path d="M0 0H64V${bottom}H43L32 ${bottom - 4} 21 ${bottom}H0Z"/></clipPath>
    <clipPath id="clasp"><path d="${clasp}"/></clipPath>
    ${frame.crownWidth ? `<clipPath id="crown"><path d="${crownCut}"/></clipPath>` : ''}</defs>
    <g clip-path="url(#outline)"><use href="#insignia" x="${x}" y="${y}" width="${128 * scaleX}" height="${128 * scaleY}"/></g>
    <circle cx="32" cy="${centerY}" r="${radius + rimWidth}" fill="${shade}"/>
    <circle cx="32" cy="${centerY}" r="${radius + rimWidth / 2}" fill="none" stroke="url(#rim)" stroke-width="${rimWidth * .85}"/>
    <g transform="translate(${32 - radius} ${centerY - radius}) scale(${radius / 32})"><g clip-path="url(#face)">${portrait}</g></g>
    ${isVip ? vipAvatarRim(centerY, radius, rimWidth, animate) : ''}
    <g transform="translate(32 ${centerY + radius + 1}) scale(${frame.gem ? .26 : .22}) translate(-64 -58)">
      <path d="${clasp}" fill="url(#rim)" stroke="${shade}" stroke-width="5" stroke-linejoin="round"/>
      <g clip-path="url(#clasp)"><use href="#insignia" width="128" height="128"/></g>
    </g>
    ${frame.crownWidth ? `<g transform="translate(32 ${crownTop}) scale(${frame.crownWidth / 37}) translate(-64 -3)"><g clip-path="url(#crown)"><use href="#insignia" width="128" height="128"/></g></g>` : ''}
    ${frame.winged ? `<g transform="translate(${x} ${y}) scale(${scaleX} ${scaleY})">${wingGlints(animate, left, right)}</g>` : ''}`
}

// Align the light with the portrait rim, including the lower center of crowned frames.
function vipAvatarRim(centerY: number, radius: number, rimWidth: number, animate: boolean) {
  const width = Math.min(1.65, rimWidth)
  const r = radius + width / 2
  return `<g transform="translate(32 ${centerY})" fill="none">
    <circle r="${r}" stroke="#ffb526" stroke-width="${width}" />
    <g class="vip-shine" stroke-linecap="round">
      ${animate ? '<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="3.8s" repeatCount="indefinite"/>' : ''}
      <circle r="${r}" pathLength="100" stroke="#ffe78a" stroke-width="${width}" stroke-dasharray="16 34"/>
      <circle r="${r}" pathLength="100" stroke="#fffde7" stroke-width="${width + .45}" stroke-dasharray="7 43" stroke-dashoffset="-8"/>
      <path transform="rotate(54) translate(${r} 0)" d="M-2.6 0Q0-.35 0-3Q.35 0 2.6 0Q0 .35 0 3Q-.35 0-2.6 0" fill="white" stroke="#ffdc65" stroke-width=".35"/>
    </g>
  </g>`
}
