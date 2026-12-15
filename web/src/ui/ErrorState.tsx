import { useCopy } from '../lib/locale.tsx'
import { Button } from './Button'

export function ErrorState({ onRetry, detail }: { onRetry?: () => void; detail?: string }) {
  const copy = useCopy()
  return (
    <div role="alert" className="flex flex-col items-start gap-3 p-6">
      <p className="m-0 text-base text-ink">{copy.pageUnavailable}</p>
      {detail ? <p className="m-0 max-w-prose text-sm text-muted">{detail}</p> : null}
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          {copy.retry}
        </Button>
      ) : null}
    </div>
  )
}
