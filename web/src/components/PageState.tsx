import { useCopy } from '../lib/locale.tsx'
import { ErrorState } from '../ui/ErrorState'
import { Skeleton } from '../ui/Skeleton'

export function PageLoading() {
  const copy = useCopy()
  return (
    <div className="flex flex-col gap-3 p-5" aria-busy="true">
      <p className="m-0 text-sm text-muted">{copy.pageLoading}</p>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  )
}

export function PageError({ onRetry, detail }: { onRetry?: () => void; detail?: string }) {
  return <ErrorState onRetry={onRetry} detail={detail} />
}
