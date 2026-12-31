import { accessSync, constants, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/server'
import { channelItemsDir, CONTENT_ROOT } from '../paths.ts'
import { PACKAGE_VERSION } from '../config.ts'
import { isArtifactFormat, isArtifactKind, readArtifact, writeArtifact, type ArtifactFile, type ArtifactKind } from '../core/artifacts.ts'
import { emitItemWrite, emitStageChange, emitStudioEvent, markRevisionEmitted, type EventOrigin } from '../core/events.ts'
import { changedFields } from '../core/patchFields.ts'
import { skillsHintFor } from '../core/skills.ts'
import { nextDocumentTitle } from '../core/documentTitle.ts'
import { clearGenerated, readItemMetaFile } from '../core/itemStore.ts'
import { blockedExport } from '../core/exportGate.ts'
import { allowsStage, STAGE_LABEL, STAGE_TRANSITIONS, STAGES, type Stage } from '../core/status.ts'
import { ChannelFailure, serviceError, type ServiceError, type ServiceResult } from './errors.ts'
import { getAdapter, listAdapters } from './registry.ts'
import type { ChannelCapability, ExportBundle, ExportPreview, ItemDetail, ItemSummary } from './types.ts'
import { CHANNEL_CAPABILITIES, CHANNEL_STAGES } from './view.ts'
import type { ActiveClient } from '../mcpClients.ts'
import type { AiDraftFinishStatus } from '../core/aiDraft.ts'
import { isLockBusy, withFileLock } from '../core/fileLock.ts'

const queues = new Map<string, Promise<void>>()

function withLock<T>(key: string, fn: () => T): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve()
  const run = prev.then(async () => {
    try {
      return await withFileLock(key, fn)
    } catch (error) {
      if (isLockBusy(error)) {
        throw new ChannelFailure({
          code: 'write_denied',
          message: '另一处写入仍在进行，请稍后重试',
          nextAction: '等待当前保存完成后再重试，不要沿用旧修订号覆盖',
        })
      }
      throw error
    }
  })
  queues.set(key, run.then(() => undefined, () => undefined))
  return run
}

function run<T>(fn: () => T): ServiceResult<T> {
  try {
    return { ok: true, data: fn() }
  } catch (err) {
    if (err instanceof ChannelFailure) return { ok: false, error: err.failure }
    throw err
  }
}

function adapterOf(channel: string) {
  const adapter = getAdapter(channel)
  if (!adapter) {
    return serviceError({
      code: 'unknown_channel',
      message: `未找到平台 ${channel}`,
      field: 'channel',
      nextAction: '先调用 list_channels，使用返回的 id',
    })
  }
  return adapter
}

function capabilityOf(adapter: NonNullable<ReturnType<typeof getAdapter>>): ChannelCapability {
  return {
    id: adapter.id,
    label: adapter.label,
    contentKind: adapter.contentKind,
    contentType: adapter.contentType,
    outlets: [...adapter.outlets],
    capabilities: [...CHANNEL_CAPABILITIES],
    fieldSpecs: [...adapter.fieldSpecs],
    requirements: adapter.requirements,
    exportFormats: [...adapter.exportFormats],
    limits: adapter.limits,
    contentTypes: [...adapter.contentTypes],
    stages: [...CHANNEL_STAGES],
  }
}

function rejectFields(adapter: NonNullable<ReturnType<typeof getAdapter>>, patch: Record<string, unknown>): ServiceError | null {
  if ('status' in patch || 'stage' in patch) {
    return {
      code: 'invalid_patch',
      message: '不能通过 patch 修改阶段',
      field: 'stage' in patch ? 'stage' : 'status',
      nextAction: '要切换阶段，请调用 set_stage',
    }
  }
  const allowed = new Set(adapter.fieldSpecs.map((spec) => spec.name))
  for (const key of Object.keys(patch)) {
    if (!allowed.has(key)) {
      return {
        code: 'invalid_patch',
        message: `字段 ${key} 不能写入。当前平台的可写字段为：${[...allowed].join('、')}。`,
        field: key,
        nextAction: '请按 list_channels 返回的 fieldSpecs 修改 patch',
      }
    }
  }
  return null
}

function conflict(current: string): ServiceError {
  return {
    code: 'conflict',
    message: 'expectedRevision 与当前 revision 不一致',
    field: 'expectedRevision',
    revision: current,
    nextAction: `请重新调用 get_item，确认最新内容和 revision 后重试；当前 revision 为 ${current}`,
  }
}

function emitWrite(
  detail: ItemDetail,
  source: EventOrigin,
  clientId: string | undefined,
  created: boolean,
  beforeReady: boolean | null | undefined,
  changed: string[] = [],
): void {
  emitItemWrite({
    channel: detail.channel,
    id: detail.id,
    revision: detail.revision,
    source,
    clientId,
    changed,
    created,
    beforeReady,
    afterReady: detail.readiness.exportReady,
  })
}

export function listChannels(): ServiceResult<ChannelCapability[]> {
  return { ok: true, data: listAdapters().map(capabilityOf) }
}

export function getPipeline(channel: string, contentType?: string): ServiceResult<Record<string, unknown>> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return adapter
  const spec = adapter.contentTypes.find((item) => item.id === (contentType ?? adapter.contentType)) ?? adapter.contentTypes[0]
  if (!spec || (contentType && spec.id !== contentType)) {
    return serviceError({ code: 'invalid_patch', message: `未找到稿件类型 ${contentType ?? ''}，请调用 get_pipeline 查看支持的 contentType`, field: 'contentType' })
  }
  return {
    ok: true,
    data: {
      channel: adapter.id,
      contentType: spec.id,
      stages: STAGES.map((id) => ({ id, label: STAGE_LABEL[id] })),
      transitions: STAGE_TRANSITIONS,
      fieldSpecs: [...spec.fieldSpecs],
      exportFormats: spec.exportFormats,
      outlets: [...adapter.outlets],
      artifacts: ['note', 'review'],
      skills: skillsHintFor(`${adapter.id}/items`),
    },
  }
}

export function listItems(
  channel: string,
  filter: { stage?: Stage; query?: string; limit?: number },
): ServiceResult<{ items: ItemSummary[]; truncated: boolean; readErrors: string[] }> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return adapter
  const { rows, readErrors } = adapter.list({ stage: filter.stage, query: filter.query })
  const limit = filter.limit == null ? 50 : Math.min(Math.max(filter.limit, 0), 200)
  return { ok: true, data: { items: rows.slice(0, limit), truncated: rows.length > limit, readErrors } }
}

function visibleDetail(detail: ItemDetail): ItemDetail {
  const allowed = new Set(detail.fieldSpecs.map((field) => field.name))
  for (const key of ['sourceArticle', 'ship']) allowed.add(key)
  return {
    ...detail,
    content: Object.fromEntries(Object.entries(detail.content).filter(([key]) => allowed.has(key))),
  }
}

export function getItem(channel: string, id: string): ServiceResult<ItemDetail> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return adapter
  return run(() => {
    const detail = adapter.get(id)
    if (!detail) {
      throw new ChannelFailure({ code: 'not_found', message: `未找到稿件 ${id}`, nextAction: '先调用 list_items 确认稿件 ID' })
    }
    return visibleDetail(detail)
  })
}

export function createItem(
  channel: string,
  title: string,
  fields?: Record<string, unknown>,
  contentType?: string,
  source: EventOrigin = 'mcp',
  clientId?: string,
): Promise<ServiceResult<ItemDetail>> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return Promise.resolve(adapter)
  const bad = fields ? rejectFields(adapter, fields) : null
  if (bad) return Promise.resolve(serviceError(bad))
  return withLock(`${channel}:create`, () =>
    run(() => {
      const detail = adapter.create(title, fields, contentType)
      emitWrite(detail, source, clientId, true, undefined)
      return visibleDetail(detail)
    }),
  )
}

/** 稿单里点新建：在创建锁里扫描现有标题，再写入不冲突的默认标题。 */
export function createDefaultItem(
  channel: string,
  base: string,
  source: EventOrigin = 'desk',
  clientId?: string,
): Promise<ServiceResult<ItemDetail>> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return Promise.resolve(adapter)
  const titleBase = base.trim()
  if (!titleBase) {
    return Promise.resolve(serviceError({ code: 'invalid_patch', message: '未填写标题，请填写后重试', field: 'title' }))
  }
  return withLock(`${channel}:create`, () =>
    run(() => {
      const dir = channelItemsDir(channel)
      const titles = existsSync(dir)
        ? readdirSync(dir, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => {
              try {
                return readItemMetaFile(path.join(dir, entry.name, 'item.json'))?.title ?? ''
              } catch {
                return ''
              }
            })
            .filter(Boolean)
        : []
      const title = nextDocumentTitle(titles, titleBase)
      const detail = adapter.create(title, undefined, undefined)
      emitWrite(detail, source, clientId, true, undefined)
      return detail
    }),
  )
}

export function saveItem(
  channel: string,
  id: string,
  patch: Record<string, unknown>,
  expectedRevision?: string,
  source: EventOrigin = 'mcp',
  clientId?: string,
): Promise<ServiceResult<ItemDetail>> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return Promise.resolve(adapter)
  const bad = rejectFields(adapter, patch)
  if (bad) return Promise.resolve(serviceError(bad))
  return withLock(`${channel}/${id}`, () =>
    run(() => {
      const current = adapter.get(id)
      if (!current) {
        throw new ChannelFailure({ code: 'not_found', message: `未找到稿件 ${id}`, nextAction: '先调用 list_items 确认稿件 ID' })
      }
      if (expectedRevision == null || expectedRevision === '') {
        throw new ChannelFailure({ code: 'invalid_patch', message: '保存时缺少 expectedRevision，请先调用 get_item 获取当前 revision', field: 'expectedRevision' })
      }
      if (expectedRevision !== current.revision) throw new ChannelFailure(conflict(current.revision))
      const beforeReady = current.readiness.exportReady
      const detail = adapter.save(id, patch, expectedRevision)
      if (source === 'mcp') clearGenerated(channel, id)
      emitWrite(detail, source, clientId, false, beforeReady, changedFields(patch))
      return visibleDetail(detail)
    }),
  )
}

export function checkItem(channel: string, id: string): ServiceResult<ItemDetail['readiness']> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return adapter
  return run(() => adapter.check(id))
}

export function setItemStage(
  channel: string,
  id: string,
  stage: Stage,
  expectedRevision?: string,
  source: EventOrigin = 'mcp',
  clientId?: string,
): Promise<ServiceResult<ItemDetail>> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return Promise.resolve(adapter)
  return withLock(`${channel}/${id}`, () =>
    run(() => {
      const current = adapter.get(id)
      if (!current) {
        throw new ChannelFailure({ code: 'not_found', message: `未找到稿件 ${id}`, nextAction: '先调用 list_items 确认稿件 ID' })
      }
      if (expectedRevision == null || expectedRevision === '') {
        throw new ChannelFailure({ code: 'invalid_patch', message: '切换阶段时缺少 expectedRevision，请先调用 get_item 获取当前 revision', field: 'expectedRevision' })
      }
      if (expectedRevision !== current.revision) throw new ChannelFailure(conflict(current.revision))
      if (!allowsStage(current.stage, stage)) {
        throw new ChannelFailure({
          code: 'invalid_transition',
          message: '当前阶段不允许切换到目标阶段',
          field: 'stage',
          nextAction: `当前是${STAGE_LABEL[current.stage]}，可以改到${STAGE_TRANSITIONS[current.stage].map((item) => STAGE_LABEL[item]).join('、') || '当前阶段'}`,
        })
      }
      const beforeReady = current.readiness.exportReady
      const detail = adapter.setStage(id, stage)
      emitStageChange({
        channel,
        id,
        revision: detail.revision,
        from: current.stage,
        to: stage,
        source,
        clientId,
        beforeReady,
        afterReady: detail.readiness.exportReady,
      })
      return visibleDetail(detail)
    }),
  )
}

export function putArtifact(
  channel: string,
  id: string,
  kind: string,
  name: string,
  format: string,
  content: string,
  expectedRevision?: string,
  source: EventOrigin = 'mcp',
  clientId?: string,
): Promise<ServiceResult<ArtifactFile>> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return Promise.resolve(adapter)
  if (!isArtifactKind(kind) || !isArtifactFormat(format)) {
    return Promise.resolve(serviceError({ code: 'artifact_rejected', message: '附件参数无效，请检查 kind 是否为 note 或 review、format 是否为 md 或 json' }))
  }
  return withLock(`${channel}/${id}`, () =>
    run(() => {
      const current = adapter.get(id)
      if (!current) throw new ChannelFailure({ code: 'not_found', message: `未找到稿件 ${id}，请先调用 list_items 确认稿件 ID` })
      if (expectedRevision == null || expectedRevision === '') {
        throw new ChannelFailure({ code: 'invalid_patch', message: '写入附件时缺少 expectedRevision，请先调用 get_item 获取当前 revision', field: 'expectedRevision' })
      }
      if (expectedRevision !== current.revision) throw new ChannelFailure(conflict(current.revision))
      let saved: ArtifactFile
      try {
        saved = writeArtifact({ channel, id, kind, name, format, content })
      } catch (err) {
        throw new ChannelFailure({ code: 'artifact_rejected', message: err instanceof Error ? err.message : '附件保存失败，请检查文件名、格式和内容后重试' })
      }
      emitStudioEvent({ type: 'artifact.saved', channel, id, kind, name, source, clientId })
      markRevisionEmitted(channel, id, current.revision)
      return saved
    }),
  )
}

export function getArtifact(channel: string, id: string, kind: string, name: string): ServiceResult<ArtifactFile> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return adapter
  if (!isArtifactKind(kind)) return serviceError({ code: 'artifact_rejected', message: '附件 kind 只能是 note 或 review，请修改后重试' })
  return run(() => {
    if (!adapter.get(id)) throw new ChannelFailure({ code: 'not_found', message: `未找到稿件 ${id}，请先调用 list_items 确认稿件 ID` })
    const file = readArtifact(channel, id, kind as ArtifactKind, name)
    if (!file) throw new ChannelFailure({ code: 'not_found', message: `未找到附件 ${name}，请用 get_item 返回的 artifacts 列表核对 kind 和 name` })
    return file
  })
}

function notifyCompanion(event: Record<string, unknown>): void {
  // 桌面端把 MCP 作为伴生子进程运行，瞬时进度和生命周期没有落盘文件可监听，经 IPC 交给工作台进程广播 SSE。
  if (process.env.ONEBIS_MCP_IPC !== '1' || typeof process.send !== 'function' || process.connected === false) return
  try {
    process.send({ onebisEvent: event })
  } catch {
    /* 工作台已经退出时事件随之丢弃即可。 */
  }
}

/** 外部 AI 首次调用稿件工具时通知工作台，等待会话立即进入运行态。 */
export function notifyAiDraftCall(channel: string, id: string): void {
  notifyCompanion({ type: 'ai-draft-call', channel, id })
}

function notifyAiDraftLifecycle(
  channel: string,
  id: string,
  payload: { action: 'start'; message: string } | { action: 'finish'; status: AiDraftFinishStatus; message: string },
): ServiceResult<{ ok: true }> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return adapter
  return run(() => {
    const current = adapter.get(id)
    if (!current) throw new ChannelFailure({ code: 'not_found', message: `未找到稿件 ${id}，请先调用 list_items 确认稿件 ID` })
    notifyCompanion({ type: 'ai-draft-lifecycle', channel, id, ...payload })
    return { ok: true as const }
  })
}

export function notifyAiDraftStart(channel: string, id: string, message = ''): ServiceResult<{ ok: true }> {
  return notifyAiDraftLifecycle(channel, id, { action: 'start', message })
}

export function notifyAiDraftFinish(
  channel: string,
  id: string,
  status: AiDraftFinishStatus,
  message = '',
): ServiceResult<{ ok: true }> {
  return notifyAiDraftLifecycle(channel, id, { action: 'finish', status, message })
}

export function reportProgress(
  channel: string,
  id: string,
  step: string,
  message: string,
  source: EventOrigin = 'mcp',
  clientId?: string,
): ServiceResult<{ ok: true }> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return adapter
  return run(() => {
    const current = adapter.get(id)
    if (!current) throw new ChannelFailure({ code: 'not_found', message: `未找到稿件 ${id}，请先调用 list_items 确认稿件 ID` })
    const event = { type: 'progress' as const, channel, id, stage: current.stage, step, message, source, clientId }
    emitStudioEvent(event)
    notifyCompanion(event)
    return { ok: true as const }
  })
}

export function exportItem(
  channel: string,
  id: string,
  outlet?: string,
  format?: string,
): ServiceResult<ExportBundle | ExportPreview> {
  const adapter = adapterOf(channel)
  if ('ok' in adapter) return adapter
  const current = adapter.get(id)
  if (!current) {
    return serviceError({ code: 'not_found', message: `未找到稿件 ${id}`, nextAction: '先调用 list_items 确认稿件 ID' })
  }
  if (current.stage === 'draft') return { ok: true, data: { preview: true, channel, id } }
  const chosenOutlet = outlet ?? channel
  if (!adapter.outlets.includes(chosenOutlet)) {
    return serviceError({
      code: 'invalid_patch',
      message: `出口 ${chosenOutlet} 不属于平台 ${channel}`,
      field: 'outlet',
      nextAction: `请改用该平台支持的出口：${adapter.outlets.join('、')}`,
    })
  }
  const chosenFormat = format ?? adapter.exportFormats[0] ?? 'text'
  if (!adapter.exportFormats.includes(chosenFormat)) {
    return serviceError({
      code: 'invalid_patch',
      message: `当前平台不支持导出 ${chosenFormat} 格式`,
      field: 'format',
      nextAction: `请改用支持的格式：${adapter.exportFormats.join('、')}`,
    })
  }
  if (!current.readiness.exportReady) {
    return serviceError({
      code: 'export_blocked',
      message: blockedExport(current.readiness),
    })
  }
  return run(() => adapter.export(id, chosenOutlet, chosenFormat))
}

export type HealthReport = {
  server: string
  pid: number
  version: string
  protocolVersions: string[]
  contentRoot: string
  contentRootExists: boolean
  writable: boolean
  channelCount: number
  port: number
  startedAt: string
  warnings: string[]
  node: string
  clients: ActiveClient[]
}

let listeningPort = 0
let startedAt = ''

export function rememberListener(port: number, at: string): void {
  listeningPort = port
  startedAt = at
}

export function healthReport(input: { clients?: ActiveClient[] } = {}): HealthReport {
  const contentRootExists = existsSync(CONTENT_ROOT)
  let writable = false
  if (contentRootExists) {
    try {
      accessSync(CONTENT_ROOT, constants.W_OK)
      writable = true
    } catch {
      writable = false
    }
  }
  const warnings: string[] = []
  if (!contentRootExists) warnings.push('内容根不存在，请在设置里检查稿件目录')
  else if (!writable) warnings.push('内容根不可写，请检查目录权限后再保存稿件')
  return {
    server: 'onebis',
    pid: process.pid,
    version: PACKAGE_VERSION || '0.0.0',
    protocolVersions: ['2026-07-28', ...SUPPORTED_PROTOCOL_VERSIONS],
    contentRoot: CONTENT_ROOT,
    contentRootExists,
    writable,
    channelCount: listAdapters().length,
    port: listeningPort,
    startedAt,
    warnings,
    node: process.version,
    clients: input.clients ?? [],
  }
}
