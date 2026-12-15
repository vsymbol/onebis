export function isPaletteToggle(e: { key: string; metaKey: boolean; ctrlKey: boolean }): boolean {
  return (e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)
}

export function paletteQueryHit(label: string, hint: string | undefined, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return `${label} ${hint ?? ''}`.toLowerCase().includes(needle)
}
