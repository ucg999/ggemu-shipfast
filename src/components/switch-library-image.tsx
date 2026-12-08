import { useEffect, useRef, useState } from 'react'
import { getLibraryImage } from '#/lib/library-image'

type SwitchLibraryImageProps = {
  alt: string
  className?: string
  eager?: boolean
  src: string
  transparent?: boolean
  clickable?: boolean
}

export function SwitchLibraryImage({ alt, className = '', eager = false, src, transparent = false, clickable = false }: SwitchLibraryImageProps) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const imageRef = useRef<HTMLImageElement>(null)
  const imageSrc = getLibraryImage(src)

  useEffect(() => {
    setLoaded(false)
    setFailed(false)
    const image = imageRef.current
    if (!image?.complete) return
    if (image.naturalWidth > 0) setLoaded(true)
    else setFailed(true)
  }, [imageSrc])

  if (!src) return <span className={`grid place-items-center bg-base-300 text-xs text-base-content/60 ${className}`}>封面待补充</span>

  return (
    <span
      className={`relative block ${clickable ? 'cursor-pointer' : 'cursor-default'} select-none overflow-hidden ${transparent ? 'bg-transparent' : 'bg-base-300'} ${className}`}
      style={{ WebkitTouchCallout: 'none' }}
      onClick={clickable ? undefined : (event) => { event.preventDefault(); event.stopPropagation() }}
      onAuxClick={clickable ? undefined : (event) => { event.preventDefault(); event.stopPropagation() }}
      onContextMenu={(event) => event.preventDefault()}
      onDragStart={(event) => event.preventDefault()}
    >
      {!loaded ? (
        <span className="absolute inset-0 z-[1] grid place-items-center bg-base-300" aria-live="polite">
          {failed
            ? <span className="text-xs text-base-content/45">图片加载失败</span>
            : <span className="loading loading-spinner loading-sm text-base-content/45" aria-label="图片加载中" />}
        </span>
      ) : null}
      <img
        alt={alt}
        className={`h-full w-full object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        decoding="async"
        draggable={false}
        fetchPriority={eager ? 'high' : 'auto'}
        loading={eager ? 'eager' : 'lazy'}
        referrerPolicy={imageSrc.startsWith('https://img.odbgo.com/') ? 'no-referrer' : undefined}
        onError={() => setFailed(true)}
        onLoad={() => setLoaded(true)}
        ref={imageRef}
        src={imageSrc}
      />
    </span>
  )
}
