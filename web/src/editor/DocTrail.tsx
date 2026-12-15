import { ArtifactPanel } from './ArtifactPanel.tsx'
import { ActivityLog } from './ActivityLog.tsx'
import { useActivity } from '../lib/events.tsx'
import { useCopy } from '../lib/locale.tsx'
import type { ArtifactInfo } from '../lib/http.ts'

/** 工件和运行记录排在稿件末尾。两边都空时合成一行，不再各占一段空状态。 */
export function DocTrail({
  api,
  id,
  channel,
  artifacts,
}: {
  api: string
  id: string
  channel: string
  artifacts: ArtifactInfo[]
}) {
  const copy = useCopy()
  const activity = useActivity(channel, id)
  if (artifacts.length === 0 && !activity.ready) return null
  if (artifacts.length === 0 && activity.rows.length === 0 && !activity.error) {
    return <p className="doc-trail muted">{copy.artifacts.bothEmpty}</p>
  }
  return (
    <div className="doc-trail">
      {artifacts.length > 0 ? <ArtifactPanel api={api} id={id} artifacts={artifacts} /> : null}
      {activity.rows.length > 0 || activity.error ? <ActivityLog key={`${channel}:${id}`} activity={activity} /> : null}
    </div>
  )
}
