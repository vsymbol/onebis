import { Moon, Sun } from 'lucide-react'
import { toggleColorScheme } from '../lib/colorScheme.ts'
import { useCopy } from '../lib/locale.tsx'

export function SchemeChip() {
  const copy = useCopy()
  return (
    <button type="button" className="desk-side-chip scheme-chip" onClick={toggleColorScheme}>
      <span className="if-light">
        <span className="desk-rail-slot" title={copy.switchToDark}>
          <Sun className="size-4" aria-hidden />
        </span>
        <span className="sr-only">{copy.switchToDark}</span>
      </span>
      <span className="if-dark">
        <span className="desk-rail-slot" title={copy.switchToLight}>
          <Moon className="size-4" aria-hidden />
        </span>
        <span className="sr-only">{copy.switchToLight}</span>
      </span>
    </button>
  )
}
