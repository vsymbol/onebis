import { Languages } from 'lucide-react'
import { useCopy, useLocale, type LocalePreference } from '../lib/locale.tsx'
import { SelectMenu } from '../ui/Select'

export function LocaleChip({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const copy = useCopy()
  const { preference, setPreference } = useLocale()
  return (
    <SelectMenu
      label={copy.language}
      value={preference}
      onOpenChange={onOpenChange}
      onValueChange={(next) => setPreference(next as LocalePreference)}
      side="right"
      align="end"
      className="desk-side-chip locale-chip"
      leading={
        <span className="desk-rail-slot">
          <Languages className="size-4" aria-hidden />
        </span>
      }
      options={[
        { value: 'system', label: copy.followSystem },
        { value: 'zh', label: copy.zhName },
        { value: 'en', label: copy.enName },
      ]}
      title={copy.language}
    />
  )
}
