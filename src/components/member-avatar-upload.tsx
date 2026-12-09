import { useEffect, useRef, useState } from 'react'
import { FramedAvatarImage } from './player-avatar'
import { AVATAR_FILE_LIMIT, AVATAR_SIZE } from '#/lib/member-avatar'
import { notifyMemberAvatarChanged } from '#/lib/member-client'

type Crop = { x: number; y: number; zoom: number }

function cropArea(image: HTMLImageElement, crop: Crop) {
  const size = Math.min(image.naturalWidth, image.naturalHeight) / crop.zoom
  const left = Math.max(0, Math.min(image.naturalWidth - size, crop.x - size / 2))
  const top = Math.max(0, Math.min(image.naturalHeight - size, crop.y - size / 2))
  return { left, top, size }
}

function drawCrop(canvas: HTMLCanvasElement, image: HTMLImageElement, crop: Crop) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas unavailable')
  const { left, top, size } = cropArea(image, crop)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, left, top, size, size, 0, 0, canvas.width, canvas.height)
  return ctx
}

function AvatarCropDialog({ image, english, onCancel, onSave }: {
  image: HTMLImageElement; english: boolean; onCancel(): void; onSave(pixels: Uint8Array<ArrayBuffer>): Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const [crop, setCrop] = useState<Crop>({ x: image.naturalWidth / 2, y: image.naturalHeight / 2, zoom: 1 })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  useEffect(() => {
    if (preview.current) drawCrop(preview.current, image, crop)
  }, [image, crop])

  function adjust(dx: number, dy: number, zoom?: number) {
    setCrop(current => {
      const next = { ...current, zoom: zoom ?? current.zoom }
      const size = Math.min(image.naturalWidth, image.naturalHeight) / next.zoom
      const area = cropArea(image, { ...next, x: current.x - dx * size, y: current.y - dy * size })
      return { x: area.left + size / 2, y: area.top + size / 2, zoom: next.zoom }
    })
  }

  async function save() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const output = document.createElement('canvas')
      output.width = output.height = AVATAR_SIZE
      const ctx = drawCrop(output, image, crop)
      await onSave(new Uint8Array(ctx.getImageData(0, 0, AVATAR_SIZE, AVATAR_SIZE).data))
    } catch {
      setError(english ? 'Upload failed. Try saving again.' : '上传失败，请重新保存。')
      setSaving(false)
    }
  }

  const title = english ? 'Crop avatar' : '裁剪头像'
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); if (!saving) onCancel() }}
    className="m-auto max-h-[94dvh] w-[min(90vw,360px)] overflow-y-auto rounded-2xl bg-white p-5 text-black shadow-2xl backdrop:bg-black/60">
    <h2 className="mb-3 text-lg font-bold">{title}</h2>
    <div className="relative mx-auto aspect-square w-full max-w-[48dvh] overflow-hidden rounded-xl bg-zinc-100">
      <canvas ref={preview} width={512} height={512} tabIndex={0} aria-label={english ? 'Drag or use arrow keys to position' : '拖动或用方向键调整位置'}
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={event => {
          if (saving || drag.current || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
        }}
        onLostPointerCapture={() => { drag.current = null }}
        onPointerMove={event => {
          const last = drag.current
          if (!last || last.id !== event.pointerId || saving) return
          const width = event.currentTarget.getBoundingClientRect().width
          adjust((event.clientX - last.x) / width, (event.clientY - last.y) / width)
          drag.current = { id: last.id, x: event.clientX, y: event.clientY }
        }}
        onKeyDown={event => {
          if (saving || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
          event.preventDefault()
          adjust(event.key === 'ArrowLeft' ? -0.025 : event.key === 'ArrowRight' ? 0.025 : 0,
            event.key === 'ArrowUp' ? -0.025 : event.key === 'ArrowDown' ? 0.025 : 0)
        }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full border border-white/80 shadow-[0_0_0_120px_rgba(0,0,0,0.45)]" />
    </div>
    <label className="my-4 flex items-center gap-3 text-sm">{english ? 'Zoom' : '缩放'}
      <input type="range" min="1" max="4" step="0.05" value={crop.zoom} disabled={saving} className="min-w-0 flex-1 accent-amber-700"
        onChange={event => adjust(0, 0, Number(event.target.value))} />
      <span className="w-11 text-right tabular-nums">{Math.round(crop.zoom * 100)}%</span>
    </label>
    {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
    <div className="flex justify-end gap-3">
      <button type="button" disabled={saving} className="rounded-xl px-4 py-2 text-sm" onClick={onCancel}>{english ? 'Cancel' : '取消'}</button>
      <button type="button" disabled={saving} className="rounded-xl bg-amber-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void save()}>
        {saving ? (english ? 'Saving…' : '保存中…') : (english ? 'Save' : '保存')}
      </button>
    </div>
  </dialog>
}

export function MemberAvatarUpload({ memberId, src, english }: {memberId: string; src: string; english: boolean}) {
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const label = english ? 'Change avatar' : '更换头像'
  async function upload(file: File) {
    setMessage('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > AVATAR_FILE_LIMIT) {
      setMessage(english ? 'Choose a JPG, PNG or WebP up to 8 MB.' : '请选择 8 MB 以内的 JPG、PNG 或 WebP 图片。')
      return
    }
    setBusy(true)
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      if (!img.naturalWidth || !img.naturalHeight) throw Error()
      setImage(img)
    } catch {
      setMessage(english ? 'Could not open this image.' : '无法打开这张图片。')
    } finally {
      URL.revokeObjectURL(url)
      setBusy(false)
    }
  }
  return <div className="shrink-0">
    {image && <AvatarCropDialog image={image} english={english} onCancel={() => setImage(null)} onSave={async pixels => {
      const response = await fetch('/api/member-avatar?member=' + encodeURIComponent(memberId), {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: pixels,
      })
      if (!response.ok) throw Error('Upload failed')
      notifyMemberAvatarChanged(memberId)
      setImage(null)
      setMessage(english ? 'Avatar updated' : '头像已更新')
    }} />}
    <label title={label} className="relative block size-[88px] cursor-pointer sm:size-24 rounded-full focus-within:ring-2 focus-within:ring-amber-600">
      <FramedAvatarImage src={src} className="block h-full w-full" />
      <span aria-hidden="true" className="absolute bottom-1 left-1 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-[10px] text-white"><i className={busy ? 'ri-time-line' : 'ri-camera-line'} /></span>
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={label} className="absolute inset-0 w-full cursor-pointer opacity-0" disabled={busy}
        onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void upload(file) }} />
    </label>
    {message && <p className="mt-1 max-w-24 text-xs text-black/65" role="status">{message}</p>}
  </div>
}
