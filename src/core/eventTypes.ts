import type { Stage } from './status.ts'
import type { AiDraftRemoteSession } from './aiDraft.ts'

export type EventOrigin = 'desk' | 'mcp' | 'fs'

export type StudioEvent =
  | { type: 'item.created'; channel: string; id: string; revision: string; source: EventOrigin; clientId?: string }
  | { type: 'item.updated'; channel: string; id: string; revision: string; source: EventOrigin; clientId?: string; changed?: string[] }
  | { type: 'item.deleted'; channel: string; id: string; source: EventOrigin; clientId?: string }
  | { type: 'stage.changed'; channel: string; id: string; from: Stage; to: Stage; source: EventOrigin; clientId?: string }
  | { type: 'readiness.changed'; channel: string; id: string; from: boolean; to: boolean; source: EventOrigin; clientId?: string }
  | { type: 'artifact.saved'; channel: string; id: string; kind: 'note' | 'review'; name: string; source: EventOrigin; clientId?: string }
  | { type: 'copied'; channel: string; id: string; source: EventOrigin; clientId?: string }
  | { type: 'progress'; channel: string; id: string; stage: Stage; step: string; message: string; source: EventOrigin; clientId?: string; aiDraft?: true }
  | { type: 'ai-draft'; channel: string; id: string; source: EventOrigin; aiRevision: number; session: AiDraftRemoteSession | null }

export type StoredEvent = StudioEvent & { seq: number; at: string; activityId: string }
