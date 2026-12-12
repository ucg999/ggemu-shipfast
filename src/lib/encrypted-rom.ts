// Only server routes import this module. The deployment key never enters client code.
export async function decryptRom(payload: string, encodedKey: string | undefined, game = 'xydn') {
  if (!encodedKey || !payload.startsWith('v1:')) throw Error('游戏资源密钥未配置')
  const decode = (value: string) => Uint8Array.from(atob(value.trim()), c => c.charCodeAt(0))
  const rawKey = decode(encodedKey), bytes = decode(payload.slice(3))
  if (rawKey.length !== 32 || bytes.length < 29) throw Error('游戏资源加密格式无效')
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt'])
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: new TextEncoder().encode('ggemu:'+game+':v1') }, key, bytes.slice(12)))
}
