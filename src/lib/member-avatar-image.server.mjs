import pngjs from 'pngjs'
import { AVATAR_SIZE, AVATAR_UPLOAD_BYTES } from './member-avatar.ts'

// The server accepts only a fixed-size RGBA raster, never an original image file.
export async function readAvatarPng(request) {
  const length = request.headers.get('content-length')
  if (!request.body || (length !== null && Number(length) !== AVATAR_UPLOAD_BYTES)) return null
  const reader = request.body.getReader()
  const pixels = Buffer.alloc(AVATAR_UPLOAD_BYTES)
  let offset = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (offset + value.length > pixels.length) {
        await reader.cancel()
        return null
      }
      pixels.set(value, offset)
      offset += value.length
    }
  } finally {
    reader.releaseLock()
  }
  if (offset !== pixels.length) return null
  return pngjs.PNG.sync.write({ width: AVATAR_SIZE, height: AVATAR_SIZE, data: pixels })
}
