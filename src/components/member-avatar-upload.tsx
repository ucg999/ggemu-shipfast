import { useState } from 'react'
import { FramedAvatarImage } from './player-avatar'
import { AVATAR_FILE_LIMIT, AVATAR_SIZE } from '#/lib/member-avatar'
import { notifyMemberAvatarChanged } from '#/lib/member-client'

export function MemberAvatarUpload({ memberId, src, english }: {memberId: string; src: string; english: boolean}) {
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
      const crop = Math.min(img.naturalWidth, img.naturalHeight)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = AVATAR_SIZE
      const ctx = canvas.getContext('2d')
      if (!ctx || !crop) throw Error()
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, (img.naturalWidth - crop) / 2, (img.naturalHeight - crop) / 2, crop, crop, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
      const response = await fetch('/api/member-avatar?member=' + encodeURIComponent(memberId), {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(ctx.getImageData(0, 0, AVATAR_SIZE, AVATAR_SIZE).data),
      })
      if (!response.ok) throw Error()
      notifyMemberAvatarChanged(memberId)
      setMessage(english ? 'Avatar updated' : '头像已更新')
    } catch {
      setMessage(english ? 'Could not update avatar. Please try again.' : '头像更新失败，请重试。')
    } finally {
      URL.revokeObjectURL(url)
      setBusy(false)
    }
  }
  return <div className="shrink-0">
    <label title={label} className="relative block size-[88px] cursor-pointer sm:size-24 rounded-full focus-within:ring-2 focus-within:ring-amber-600">
      <FramedAvatarImage src={src} className="block h-full w-full" />
      <span aria-hidden="true" className="absolute bottom-1 left-1 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-[10px] text-white"><i className={busy ? 'ri-time-line' : 'ri-camera-line'} /></span>
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={label} className="absolute inset-0 w-full cursor-pointer opacity-0" disabled={busy}
        onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void upload(file) }} />
    </label>
    {message && <p className="mt-1 max-w-24 text-xs text-black/65" role="status">{message}</p>}
  </div>
}
