import { useState, type CSSProperties, type ImgHTMLAttributes } from 'react'

export function FramedAvatarImage({ src, className, style, ...imageProps }: {
  src: string; className: string; style?: CSSProperties
} & Pick<ImgHTMLAttributes<HTMLImageElement>, 'onError' | 'loading' | 'decoding'>) {
  return <picture className={className} style={style}>
    <source media="(prefers-reduced-motion: reduce)" srcSet={src + '&motion=still'} />
    <img {...imageProps} src={src} alt="" className="block h-full w-full object-contain" />
  </picture>
}

export function PlayerAvatar({ playerNumber, size = '2.25rem' }: { playerNumber?: number | null; size?: string }) {
  const [failed, setFailed] = useState<number | null>(null)
  const style = { width: size, height: size }
  if (!playerNumber || failed === playerNumber) {
    return <svg aria-hidden="true" viewBox="0 0 64 64" style={style} className="inline-block shrink-0 rounded-full align-middle">
      <rect width="64" height="64" fill="#e3e4e6" />
      <g fill="#616773"><circle cx="32" cy="24" r="10" /><path d="M12 56a20 20 0 0 1 40 0z" /></g>
    </svg>
  }
  return <FramedAvatarImage loading="lazy" decoding="async" src={'/api/member-avatar?player=' + playerNumber}
    style={style} className="inline-block shrink-0 align-middle" onError={() => setFailed(playerNumber)} />
}
