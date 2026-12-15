export function nowDay(now: Date): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function publishedAtForStatus(
  status: string,
  current: string | null | undefined,
  today: string,
): string | null {
  if (status !== 'published') return null
  const existing = current?.trim() ?? ''
  return existing || today
}
