type HourlyData = { clear(): void; enqueue(kind: 'psp' | 'arcade', game: string): void; flush(): Promise<void>; pending(kind: string, game: string): number; confirmed(kind: string, game: string): number; restore?(): void }
export function hourlyData() { return (window as Window & { UcgHourlyData?: HourlyData }).UcgHourlyData }
export async function refreshHourlyData() {
  await hourlyData()?.flush()
  hourlyData()?.clear()
  window.dispatchEvent(new Event('ucg-hourly-data-refresh'))
}
