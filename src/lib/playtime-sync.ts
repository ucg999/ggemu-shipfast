export async function refreshPlaytime() {
  const url = '/shared/playtime-sync.js?v=hourly-1'
  const module = await import(/* @vite-ignore */ url)
  await module.requestPlaytimeSync()
}
