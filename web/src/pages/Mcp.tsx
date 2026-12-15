import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { CapabilityRail, type CapabilityRailItem } from '../components/CapabilityRail.tsx'
import { ListGrip } from '../components/ListGrip.tsx'
import { mcpToolGroup, MCP_TOOL_GROUPS, type McpToolGroup } from '../lib/capabilityFilters.ts'
import { getJson, loadMcpToolCatalog, postJson, type McpToolCatalogEntry } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { copyText } from '../lib/shipPng.ts'
import { runCopyTask } from '../lib/copyFeedback.ts'
import { Button } from '../ui/Button'
import { Copy, Play, RotateCw, ShieldCheck, Square } from 'lucide-react'
import { SegmentedControl } from '../ui/SegmentedControl'
import { cn } from '../ui/cn'
import { MCP_HOSTS, type McpHostId } from '../../../src/mcpHosts.ts'
import type { ActiveClient } from '../../../src/mcpClients.ts'

type HostId = McpHostId
type InspectorTab = 'overview' | 'config' | 'tools'
type ProbeBar = { kind: 'ok' | 'down' | 'off'; height: number }
type DoctorCheck = { name: string; ok: boolean; detail: string }

type McpHealth = {
  version?: string
  port?: number
  contentRoot?: string
  channelCount?: number
  protocolVersions?: string[]
  warnings?: string[]
  startedAt?: string
  clients?: ActiveClient[]
}

function portOf(endpoint: string | undefined): number | null {
  if (!endpoint) return null
  try {
    const port = Number(new URL(endpoint).port)
    return Number.isInteger(port) && port > 0 ? port : null
  } catch {
    return null
  }
}

function hostOf(endpoint: string | undefined): string {
  if (!endpoint) return ''
  try {
    return new URL(endpoint).host
  } catch {
    return ''
  }
}

type McpState = {
  state: 'stopped' | 'starting' | 'ready' | 'error'
  error: string
  pid: number | null
  endpoint?: string
  latencyMs?: number | null
  health: McpHealth | null
}

const CAPABILITY_GROUPS = MCP_TOOL_GROUPS.filter(
  (group): group is Exclude<McpToolGroup, 'other'> => group !== 'other',
)
const CHECK_NAMES = ['health', 'dist', 'http', 'bridge'] as const

type FlowWire = { height: number; rowYs: number[]; hubY: number }
type FlowWires = { cap: FlowWire; host: FlowWire }

function sameFlowWires(a: FlowWires | null, b: FlowWires): boolean {
  return a !== null && JSON.stringify(a) === JSON.stringify(b)
}

/** 连线只读浏览器实际排版，避免 CSS 行高和 TS 常量各维护一份。 */
function useFlowWires() {
  const capListRef = useRef<HTMLUListElement>(null)
  const hubRef = useRef<HTMLDivElement>(null)
  const hostListRef = useRef<HTMLUListElement>(null)
  const [flowMounted, setFlowMounted] = useState(false)
  const [wires, setWires] = useState<FlowWires | null>(null)
  const flowRef = useCallback((node: HTMLElement | null) => setFlowMounted(Boolean(node)), [])

  useLayoutEffect(() => {
    if (!flowMounted) return
    const capList = capListRef.current
    const hub = hubRef.current
    const hostList = hostListRef.current
    if (!capList || !hub || !hostList) return

    const centers = (list: HTMLElement, selector: string, originTop: number) =>
      [...list.querySelectorAll<HTMLElement>(selector)].map((row) => {
        const rect = row.getBoundingClientRect()
        return rect.top - originTop + rect.height / 2
      })

    const measure = () => {
      const capRect = capList.getBoundingClientRect()
      const hubRect = hub.getBoundingClientRect()
      const hostRect = hostList.getBoundingClientRect()
      const next: FlowWires = {
        cap: {
          height: capRect.height,
          rowYs: centers(capList, '.mcp-flow-cap-row', capRect.top),
          hubY: hubRect.top - capRect.top + hubRect.height / 2,
        },
        host: {
          height: hostRect.height,
          rowYs: centers(hostList, '.mcp-host-row', hostRect.top),
          hubY: hubRect.top - hostRect.top + hubRect.height / 2,
        },
      }
      setWires((prev) => (sameFlowWires(prev, next) ? prev : next))
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(capList)
    observer.observe(hub)
    observer.observe(hostList)
    return () => observer.disconnect()
  }, [flowMounted])

  return { flowRef, capListRef, hubRef, hostListRef, wires }
}

const mcpQuery = {
  queryKey: ['mcp'],
  queryFn: () => getJson<McpState>('/api/mcp'),
  refetchInterval: 2000,
}

function nonNullAlternatives(schema: unknown): unknown[] {
  if (!schema || typeof schema !== 'object') return []
  const anyOf = (schema as { anyOf?: unknown[] }).anyOf
  if (!Array.isArray(anyOf)) return []
  return anyOf.filter((candidate) => {
    const type = (candidate as { type?: unknown })?.type
    return type !== 'null' && !(Array.isArray(type) && type.includes('null'))
  })
}

function schemaType(schema: unknown): string {
  if (!schema || typeof schema !== 'object') return 'unknown'
  const row = schema as { type?: unknown; enum?: unknown[]; anyOf?: unknown[] }
  if (Array.isArray(row.enum)) return row.enum.map((value) => String(value)).join(' | ')
  if (row.type === 'array') {
    const items = (schema as { items?: unknown }).items
    return `array<${schemaType(items)}>`
  }
  if (typeof row.type === 'string') return row.type
  const alternatives = nonNullAlternatives(schema)
  if (alternatives.length > 0) return alternatives.map(schemaType).join(' | ')
  if (Array.isArray(row.anyOf)) return row.anyOf.map(schemaType).join(' | ')
  return 'object'
}

function schemaExample(schema: unknown): unknown {
  if (!schema || typeof schema !== 'object') return '<unknown>'
  const row = schema as { type?: unknown; enum?: unknown[]; anyOf?: unknown[] }
  if (Array.isArray(row.enum)) return row.enum[0] ?? '<enum>'
  if (Array.isArray(row.anyOf)) {
    const alternatives = nonNullAlternatives(schema)
    return schemaExample(alternatives[0] ?? row.anyOf[0])
  }
  if (row.type === 'number' || row.type === 'integer') return 0
  if (row.type === 'boolean') return false
  if (row.type === 'array') return []
  if (row.type === 'object') return {}
  return `<${typeof row.type === 'string' ? row.type : 'unknown'}>`
}

function toolFields(tool: McpToolCatalogEntry | undefined) {
  const properties = tool?.inputSchema?.properties ?? {}
  const required = new Set(tool?.inputSchema?.required ?? [])
  return Object.entries(properties).map(([name, schema]) => ({
    name,
    type: schemaType(schema),
    required: required.has(name),
    schemaDescription:
      schema && typeof schema === 'object' && typeof (schema as { description?: unknown }).description === 'string'
        ? ((schema as { description: string }).description)
        : '',
    example: schemaExample(schema),
  }))
}

function toolParameters(
  tool: McpToolCatalogEntry | undefined,
  localizeDescription: (name: string, schemaDescription: string) => string,
) {
  return toolFields(tool).map((field) => ({
    ...field,
    description: localizeDescription(field.name, field.schemaDescription),
  }))
}

function toolArguments(tool: McpToolCatalogEntry | undefined): Record<string, unknown> {
  const example: Record<string, unknown> = {}
  for (const field of toolFields(tool)) {
    if (field.required) example[field.name] = field.example
  }
  return example
}

function clockNow(): string {
  const now = new Date()
  return [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
}

function barHeightForLatency(ms: number | null | undefined): number {
  if (ms == null) return 88
  return Math.max(58, Math.min(96, 96 - Math.round(ms * 0.6)))
}

function StatusInline({
  state,
  copy,
}: {
  state: McpState['state']
  copy: ReturnType<typeof useCopy>['mcp']
}) {
  if (state === 'ready') {
    return (
      <span className="mcp-status-inline is-ok">
        <span className="mcp-status-dot" aria-hidden />
        {copy.ready}
      </span>
    )
  }
  if (state === 'starting') {
    return (
      <span className="mcp-status-inline is-starting">
        <span className="mcp-status-dot" aria-hidden />
        {copy.starting}
      </span>
    )
  }
  if (state === 'error') {
    return (
      <span className="mcp-status-inline is-danger">
        <span className="mcp-status-dot" aria-hidden />
        {copy.error}
      </span>
    )
  }
  return (
    <span className="mcp-status-inline is-idle">
      <span className="mcp-status-dot" aria-hidden />
      {copy.stopped}
    </span>
  )
}

export function McpPage() {
  const copy = useCopy().mcp
  const toolLabels = copy.tools as Record<string, { label: string; desc: string }>
  const queryClient = useQueryClient()
  const mcp = useQuery(mcpQuery)
  const serviceState = mcp.data?.state

  const [tab, setTab] = useState<InspectorTab>('config')
  const [selectedTool, setSelectedTool] = useState('')
  const [toolGroup, setToolGroup] = useState<McpToolGroup | 'all'>('all')
  const [host, setHost] = useState<HostId>('cursor')
  const [transport, setTransport] = useState<'http' | 'stdio'>('http')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [checks, setChecks] = useState<DoctorCheck[] | null>(null)
  const [actionError, setActionError] = useState('')
  const [probeTime, setProbeTime] = useState(clockNow)
  const [bars, setBars] = useState<ProbeBar[]>(() =>
    Array.from({ length: 20 }, () => ({ kind: 'off', height: 26 })),
  )
  const barsSeeded = useRef(false)
  const { flowRef, capListRef, hubRef, hostListRef, wires } = useFlowWires()

  const snippetQuery = useQuery({
    queryKey: ['mcp-config', host, transport],
    queryFn: () => getJson<{ text: string }>(`/api/mcp/config?host=${host}&transport=${transport}`),
    staleTime: 60_000,
  })

  const catalogQuery = useQuery({
    queryKey: ['mcp-tools'],
    queryFn: loadMcpToolCatalog,
    staleTime: 60_000,
  })

  useEffect(() => {
    if (!mcp.data) return
    setProbeTime(clockNow())
    const nextKind: ProbeBar['kind'] =
      mcp.data.state === 'ready' ? 'ok' : mcp.data.state === 'error' ? 'down' : 'off'
    const nextHeight =
      nextKind === 'ok' ? barHeightForLatency(mcp.data.latencyMs) : nextKind === 'down' ? 36 : 26
    if (!barsSeeded.current) {
      barsSeeded.current = true
      setBars(Array.from({ length: 20 }, () => ({ kind: nextKind, height: nextHeight })))
      return
    }
    setBars((prev) => [...prev.slice(1), { kind: nextKind, height: nextHeight }])
  }, [mcp.dataUpdatedAt, mcp.data])

  useEffect(() => {
    if (serviceState && serviceState !== 'ready') setChecks(null)
  }, [serviceState])

  const catalogTools = catalogQuery.data?.tools ?? []
  const currentToolName = catalogTools.some((tool) => tool.name === selectedTool)
    ? selectedTool
    : catalogTools[0]?.name ?? ''

  async function runServiceAction(path: '/api/mcp/start' | '/api/mcp/stop' | '/api/mcp/restart') {
    setBusy(true)
    setActionError('')
    try {
      await postJson<McpState>(path, {})
      await queryClient.invalidateQueries({ queryKey: mcpQuery.queryKey })
    } catch (err) {
      setActionError(err instanceof Error ? err.message : copy.error)
    } finally {
      setBusy(false)
    }
  }

  async function runDoctorCheck(showOverview = false) {
    setChecking(true)
    setActionError('')
    try {
      const report = await postJson<{ ok: boolean; checks: DoctorCheck[] }>('/api/mcp/doctor', {})
      setChecks(report.checks)
      if (showOverview) setTab('overview')
      await queryClient.invalidateQueries({ queryKey: mcpQuery.queryKey })
    } catch (err) {
      setActionError(err instanceof Error ? err.message : copy.error)
    } finally {
      setChecking(false)
    }
  }

  async function copyHostSnippet(targetHost: HostId, mode: 'http' | 'stdio' = 'http') {
    let payload: { text: string }
    try {
      payload =
        targetHost === host && mode === transport && snippetQuery.data?.text
          ? snippetQuery.data
          : await getJson<{ text: string }>(`/api/mcp/config?host=${targetHost}&transport=${mode}`)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : copy.error)
      return
    }
    await runCopyTask(() => copyText(payload.text)).catch(() => undefined)
  }

  async function copyToolExample() {
    await runCopyTask(() => copyText(selectedExample)).catch(() => undefined)
  }

  if (mcp.isError) {
    return (
      <div className="desk-page mcp-page">
        <PageError onRetry={() => void mcp.refetch()} />
      </div>
    )
  }
  if (!mcp.data) {
    return (
      <div className="desk-page mcp-page">
        <PageLoading />
      </div>
    )
  }

  const data = mcp.data
  const health = data.health
  const isUp = data.state === 'ready'
  const isStarting = data.state === 'starting'
  const isErr = data.state === 'error'
  const endpoint = data.endpoint ?? ''
  const port = portOf(endpoint)
  const channelCount = health?.channelCount ?? null
  const failedChecks = checks ? checks.filter((item) => !item.ok).length : 0
  const healthWarnings = health?.warnings ?? []

  // 最近上报过 clientInfo 的客户端来自 /health；这不是实时连接列表。
  // 服务端把未识别的客户端归为 other，前端统一落到 generic 这一行展示。
  const activeClients = health?.clients ?? []
  const activeHosts = new Set<HostId>()
  for (const client of activeClients) {
    activeHosts.add(client.host === 'other' ? 'generic' : client.host)
  }
  const tools = catalogTools.length
  const writeTools = catalogTools.filter((tool) => tool.annotations?.readOnlyHint === false).length
  const readTools = tools - writeTools
  const railItems: CapabilityRailItem<McpToolGroup | 'all'>[] = catalogTools.map((tool) => {
    const label = toolLabels[tool.name]?.label ?? tool.title ?? tool.name
    const readOnly = tool.annotations?.readOnlyHint !== false
    return {
      id: tool.name,
      name: label,
      description: toolLabels[tool.name]?.desc ?? tool.description ?? '',
      tag: tool.name,
      meta: readOnly ? copy.toolReadShort : copy.toolWriteShort,
      group: mcpToolGroup(tool.name),
      searchText: tool.title,
    }
  })
  const toolFilters = [
    { id: 'all' as const, label: copy.filters.all, count: railItems.length },
    ...MCP_TOOL_GROUPS.flatMap((group) => {
      const count = railItems.filter((item) => item.group === group).length
      if (group === 'other' && count === 0) return []
      return [{ id: group, label: copy.filters[group], count }]
    }),
  ]

  const attentionItems: string[] = []
  if (data.error) attentionItems.push(data.error)
  if (actionError) attentionItems.push(actionError)
  for (const warning of healthWarnings) {
    if (!attentionItems.includes(warning)) attentionItems.push(warning)
  }
  if (failedChecks > 0 && checks) {
    for (const failed of checks.filter((item) => !item.ok)) {
      if (!attentionItems.includes(failed.detail)) attentionItems.push(failed.detail)
    }
  }

  const attentionCount = attentionItems.length
  const cockpitTone = isErr
    ? 'danger'
    : attentionCount > 0 || isStarting
      ? 'warn'
      : isUp
        ? 'ok'
        : 'idle'

  let summaryLine = copy.summaryReady(MCP_HOSTS.length)
  if (isStarting) summaryLine = copy.summaryStarting(MCP_HOSTS.length)
  else if (data.state === 'stopped') summaryLine = copy.summaryStopped
  else if (isErr) summaryLine = copy.summaryError(MCP_HOSTS.length)
  else if (attentionCount > 0) summaryLine = copy.summaryIssues(MCP_HOSTS.length, attentionCount)

  const protocolsText = health?.protocolVersions?.slice(0, 2).join(' / ') ?? ''
  const protocolTags = health?.protocolVersions?.slice(0, 2) ?? []
  const hostCopy = copy.hosts[host]
  const listenHost = hostOf(endpoint)
  const selectedCatalogTool = catalogTools.find((tool) => tool.name === currentToolName)
  const selectedToolCopy = currentToolName ? toolLabels[currentToolName] : undefined
  const selectedParameters = toolParameters(selectedCatalogTool, (name, description) =>
    copy.toolParameterHelp(currentToolName, name, description),
  )
  const selectedExample = JSON.stringify(
    { name: currentToolName, arguments: toolArguments(selectedCatalogTool) },
    null,
    2,
  )
  const selectedToolWrite = selectedCatalogTool?.annotations?.readOnlyHint === false

  const capabilityGroups = CAPABILITY_GROUPS.map((group) => ({
    id: group,
    count: railItems.filter((item) => item.group === group).length,
  }))
  const inspectedToolLabel = selectedToolCopy?.label ?? currentToolName
  const flowInspectLabel =
    tab === 'config'
      ? copy.flowInspectClient(hostCopy.name)
      : tab === 'tools'
        ? copy.flowInspectTools(inspectedToolLabel || copy.tabTools(tools))
        : copy.flowInspectService
  const flowStatus = isUp
    ? copy.flowStatusUp(MCP_HOSTS.length)
    : isErr
      ? copy.flowStatusError
      : isStarting
        ? copy.flowStatusStarting
        : copy.flowStatusStopped
  const flowGuideNote = isUp
    ? copy.flowGuideUp
    : isErr
      ? copy.flowGuideError
      : isStarting
        ? copy.flowGuideStarting
        : copy.flowGuideStopped

  function openCapability(group: Exclude<McpToolGroup, 'other'>) {
    setToolGroup(group)
    setTab('tools')
    const first = railItems.find((item) => item.group === group)
    if (first) setSelectedTool(first.id)
  }

  const doctorChecks = (
    <>
      <h3 className="mcp-insp-section-title">{copy.tabOverview}</h3>
      <div className="mcp-check-list">
        {CHECK_NAMES.map((name) => {
          const item = checks?.find((entry) => entry.name === name)
          return (
            <div key={name} className="mcp-check-item">
              <div className="min-w-0">
                <div className="font-semibold text-ink">{copy.checkLabels[name]}</div>
                {item ? <div className="mcp-check-detail break-all">{item.detail}</div> : null}
              </div>
              <span
                className={cn(
                  'mcp-check-status shrink-0 font-semibold',
                  item ? (item.ok ? 'text-published-ink' : 'text-danger') : 'text-muted',
                )}
              >
                {item ? (item.ok ? copy.checkPass : copy.checkFail) : copy.checkPending}
              </span>
            </div>
          )
        })}
      </div>
      <div>
        <Button
          variant="secondary"
          size="sm"
          disabled={busy || isStarting || checking}
          onClick={() => void runDoctorCheck()}
        >
          {checking ? copy.checking : checks ? copy.recheck : copy.runDoctorNow}
        </Button>
      </div>
    </>
  )

  return (
    <div className="desk-col mcp-page">
      <div className="mcp-layout">
        <CapabilityRail
          title={copy.railTitle}
          ariaLabel={copy.tabTools(tools)}
          items={railItems}
          filters={toolFilters}
          allFilter="all"
          filter={toolGroup}
          onFilterChange={setToolGroup}
          selectedId={tab === 'tools' ? currentToolName : null}
          filterLabel={copy.filterRail}
          filterPlaceholder={copy.filterRailPlaceholder}
          searchLabel={copy.searchRail}
          noResultsLabel={copy.filterNoResults}
          clearLabel={copy.clearFilter}
          clearSearchLabel={copy.clearSearch}
          resultsLabel={copy.searchResults}
          emptyLabel={
            catalogQuery.isPending ? copy.toolCatalogLoading
              : catalogQuery.isError ? (
                <span className="capability-filter-error">
                  <span>{copy.toolCatalogError}</span>
                  <Button variant="ghost" size="sm" onClick={() => void catalogQuery.refetch()}>
                    {copy.retry}
                  </Button>
                </span>
              )
              : copy.filterRailEmpty
          }
          onSelect={(id) => {
            setSelectedTool(id)
            setTab('tools')
          }}
        />
        <ListGrip />

        <main className="mcp-content">
          <header className="mcp-topbar">
            <div className="mcp-topbar-lead">
              <h1>{copy.title}</h1>
              <span className="mcp-tag">{isUp && listenHost ? copy.listening(listenHost) : copy.notReady}</span>
            </div>
            <span className="mcp-topbar-poll">{copy.autoPoll}</span>
          </header>

          <section className="mcp-cockpit" data-tone={cockpitTone} aria-label={copy.title}>
            <div className="mcp-cockpit-top">
              <div>
                <div className="mcp-cockpit-meta">
                  <StatusInline state={data.state} copy={copy} />
                  {protocolsText ? (
                    <>
                      <span aria-hidden>·</span>
                      <span>
                        {copy.protocol} {protocolsText}
                      </span>
                    </>
                  ) : null}
                  <span aria-hidden>·</span>
                  <span className="mcp-last-probe">{copy.lastProbe(probeTime)}</span>
                </div>
                <p className="mcp-cockpit-summary">{summaryLine}</p>
                <p className="mcp-cockpit-sub">{copy.subLine(endpoint, tools)}</p>
              </div>

              <div className="mcp-cockpit-actions">
                {isUp ? (
                  <>
                    <Button
                      variant="danger"
                      className="border-line-strong bg-surface"
                      disabled={busy || checking}
                      onClick={() => void runServiceAction('/api/mcp/stop')}
                    >
                      <Square className="size-3.5" />
                      {copy.stop}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy || checking}
                      onClick={() => void runServiceAction('/api/mcp/restart')}
                    >
                      <RotateCw className="size-3.5" />
                      {copy.restart}
                    </Button>
                    <Button
                      variant="primary"
                      disabled={busy}
                      onClick={() => void copyHostSnippet(host, transport)}
                    >
                      <Copy className="size-3.5" />
                      {copy.copyConfig}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      disabled={busy || isStarting || checking}
                      onClick={() => void runServiceAction('/api/mcp/start')}
                    >
                      <Play className="size-3.5" />
                      {isStarting ? copy.startingBtn : isErr ? copy.retryStart : copy.start}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void copyHostSnippet(host, transport)}
                    >
                      <Copy className="size-3.5" />
                      {copy.preCopyConfig}
                    </Button>
                  </>
                )}
                <Button
                  variant="ghost"
                  disabled={busy || isStarting || checking}
                  onClick={() => void runDoctorCheck(true)}
                >
                  <ShieldCheck className="size-3.5" />
                  {checking ? copy.checking : copy.doctor}
                </Button>
              </div>
            </div>

            <div className="mcp-kpis">
              <div className="mcp-kpi">
                <div className="mcp-kpi-head">
                  <span>{copy.kpiService}</span>
                  <span className="mcp-tag">{copy.kpiSingleton}</span>
                </div>
                <div className="mcp-kpi-row">
                  <span className="mcp-kpi-num">
                    1<span className="mcp-kpi-denom">{copy.unitService}</span>
                  </span>
                </div>
                <p className="mcp-kpi-foot">{copy.kpiServiceFoot(port)}</p>
              </div>

              <div className="mcp-kpi">
                <div className="mcp-kpi-head">
                  <span>{copy.kpiRunning}</span>
                  <span>{copy.kpiProbes}</span>
                </div>
                <div className="mcp-kpi-row">
                  <span className={cn('mcp-kpi-num', isUp && 'is-ok', isErr && 'is-danger')}>
                    {isUp ? 1 : 0}
                    <span className="mcp-kpi-denom">/ 1</span>
                  </span>
                  <div className="mcp-pulse" aria-hidden>
                    {bars.map((bar, index) => (
                      <i
                        key={index}
                        className={cn(bar.kind === 'off' && 'is-off', bar.kind === 'down' && 'is-down')}
                        style={{ height: `${bar.height}%` }}
                      />
                    ))}
                  </div>
                </div>
                <p className="mcp-kpi-foot">
                  {isUp && data.latencyMs != null ? copy.kpiLatency(data.latencyMs) : copy.kpiIdle}
                </p>
              </div>

              <div className="mcp-kpi">
                <div className="mcp-kpi-head">
                  <span>{copy.kpiHosts}</span>
                  <span className="mcp-tag">{copy.kpiToolsTag(tools)}</span>
                </div>
                <div className="mcp-kpi-row">
                  <span className={cn('mcp-kpi-num', isUp && activeHosts.size > 0 && 'is-ok')}>
                    {isUp ? activeHosts.size : 0}
                    <span className="mcp-kpi-denom">
                      / {MCP_HOSTS.length} {copy.unitHosts}
                    </span>
                  </span>
                </div>
                <p className="mcp-kpi-foot">{copy.kpiHostsFoot(activeClients.length)}</p>
              </div>

              <div className="mcp-kpi">
                <div className="mcp-kpi-head">
                  <span>{copy.kpiAttention}</span>
                  <span>{copy.kpiGate}</span>
                </div>
                <div className="mcp-kpi-row">
                  <span
                    className={cn(
                      'mcp-kpi-num',
                      isErr ? 'is-danger' : attentionCount > 0 ? 'is-warn' : undefined,
                    )}
                  >
                    {attentionCount}
                    <span className="mcp-kpi-denom">{copy.unitItems}</span>
                  </span>
                </div>
                <p className="mcp-kpi-foot">{attentionCount === 0 ? copy.kpiHealthy : copy.kpiFixHint}</p>
              </div>
            </div>

            {attentionItems.length > 0 ? (
              <p className={cn('mcp-banner', isErr && 'is-danger')} role="status">
                {attentionItems.join(' ')}
              </p>
            ) : null}
          </section>

          {tab === 'tools' ? (
          <section className="mcp-card mcp-tool-workspace" aria-label={copy.toolParameters}>
            <div className="mcp-card-head">
              <div>
                <h2 className="mcp-tool-workspace__title">{selectedToolCopy?.label ?? currentToolName}</h2>
                <p>{selectedToolCopy?.desc ?? selectedCatalogTool?.description}</p>
              </div>
              <span className={cn('skills-tag', selectedToolWrite ? 'is-ai' : 'is-ok')}>
                {selectedToolWrite ? copy.toolWrite : copy.toolRead}
              </span>
            </div>
            <div className="mcp-tool-workspace__body">
              <div className="mcp-tool-parameters">
                <div className="mcp-section-heading">
                  <div>
                    <h3>{copy.toolParameters}</h3>
                    <p>{copy.toolParametersHint}</p>
                  </div>
                  <span className="mcp-tag">{selectedParameters.length}</span>
                </div>
                {catalogQuery.isPending ? <p className="mcp-insp-note is-muted">{copy.toolCatalogLoading}</p> : null}
                {catalogQuery.isError ? (
                  <div className="mcp-tool-catalog-error" role="alert">
                    <p>{copy.toolCatalogError}</p>
                    <Button variant="secondary" size="sm" onClick={() => void catalogQuery.refetch()}>
                      {copy.retry}
                    </Button>
                  </div>
                ) : null}
                {catalogQuery.data && selectedParameters.length === 0 ? (
                  <p className="mcp-insp-note is-muted">{copy.toolNoParameters}</p>
                ) : null}
                {selectedParameters.length > 0 ? (
                  <div className="mcp-parameter-table-wrap">
                    <table className="mcp-parameter-table">
                      <thead>
                        <tr>
                          <th>{copy.toolParameterName}</th>
                          <th>{copy.toolParameterType}</th>
                          <th>{copy.toolParameterDescription}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedParameters.map((parameter) => (
                          <tr key={parameter.name}>
                            <td>
                              <code>{parameter.name}</code>
                              <span className={cn('mcp-parameter-required', parameter.required && 'is-required')}>
                                {parameter.required ? copy.toolRequired : copy.toolOptional}
                              </span>
                            </td>
                            <td><code>{parameter.type}</code></td>
                            <td>{parameter.description || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>

              <div className="mcp-tool-example">
                <div className="mcp-section-heading">
                  <div>
                    <h3>{copy.toolExample}</h3>
                    <p>{copy.toolExampleHint}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!catalogQuery.data}
                    onClick={() => void copyToolExample()}
                  >
                    <Copy className="size-3.5" />
                    {copy.copyToolExample}
                  </Button>
                </div>
                <pre className="mcp-code">{selectedExample}</pre>
              </div>
            </div>
          </section>
          ) : null}

          <section ref={flowRef} className="mcp-card mcp-flow" aria-label={copy.topoTitle}>
            <div className="mcp-card-head">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-ink">{copy.topoTitle}</span>
                <span className="mcp-tag">{isUp ? copy.topoReadyTag(MCP_HOSTS.length, port) : copy.topoWaitTag}</span>
              </div>
              <span className="mcp-flow-direction">{copy.topoDirection}</span>
            </div>
            <p className="mcp-flow-hint">{copy.topoHint}</p>

            <div className="mcp-flow-col-head" aria-hidden>
              <div>
                <span className="mcp-flow-step">01</span>
                <span>{copy.topoCapabilities}</span>
                <em>{copy.topoGroupsTag(capabilityGroups.length, tools)}</em>
              </div>
              <div className="mcp-flow-arrow">→</div>
              <div>
                <span className="mcp-flow-step">02</span>
                <span>{copy.topoService}</span>
                <em>{copy.topoLoopback}</em>
              </div>
              <div className="mcp-flow-arrow">→</div>
              <div>
                <span className="mcp-flow-step">03</span>
                <span>{copy.topoClients}</span>
                <em>{copy.topoClientsTag(MCP_HOSTS.length)}</em>
              </div>
            </div>

            <div className="mcp-flow-canvas">
              <ul ref={capListRef} className="mcp-flow-cap-stack" aria-label={copy.topoCapabilities} data-label={copy.topoCapabilities}>
                {capabilityGroups.map((group) => {
                  const selected = tab === 'tools' && toolGroup === group.id
                  const meta =
                    group.id === 'platforms' && channelCount != null
                      ? `${copy.capabilityMeta[group.id]} · ${copy.capabilityChannels(channelCount)}`
                      : copy.capabilityMeta[group.id]
                  return (
                    <li key={group.id}>
                      <button
                        type="button"
                        data-capability={group.id}
                        aria-pressed={selected}
                        className={cn('mcp-flow-cap-row', selected && 'is-selected')}
                        onClick={() => openCapability(group.id)}
                      >
                        <span className="mcp-flow-mark" aria-hidden>{copy.capabilityMarks[group.id]}</span>
                        <span className="min-w-0">
                          <span className="mcp-flow-cap-name">{copy.filters[group.id]}</span>
                          <span className="mcp-flow-cap-meta" title={meta}>{meta}</span>
                        </span>
                        <span className="mcp-flow-cap-count">{copy.capabilityCount(group.count)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>

              <div className="mcp-wire-bridge mcp-flow-wire" aria-hidden>
                {wires ? (
                  <svg
                    className="mcp-wire-svg"
                    viewBox={`0 0 86 ${wires.cap.height}`}
                    preserveAspectRatio="none"
                    style={{ height: wires.cap.height }}
                  >
                    {capabilityGroups.map((group, index) => {
                      const y = wires.cap.rowYs[index]
                      if (y == null) return null
                      const d = `M 0,${y} C 40,${y} 46,${wires.cap.hubY} 86,${wires.cap.hubY}`
                      const selected = tab === 'tools' && toolGroup === group.id
                      return (
                        <g key={group.id}>
                          <path className={cn('mcp-wire-base', isUp ? 'is-live' : 'is-idle')} d={d} />
                          {isUp ? (
                            <path
                              className="mcp-wire-pulse"
                              d={d}
                              style={{ animationDelay: `${index * 90}ms` }}
                            />
                          ) : null}
                          {selected ? <path className="mcp-wire-selected" d={d} /> : null}
                        </g>
                      )
                    })}
                  </svg>
                ) : null}
              </div>

              <div
                ref={hubRef}
                className={cn(
                  'mcp-hub',
                  isUp && 'is-live',
                  isErr && 'is-danger',
                  tab === 'overview' && 'is-focused',
                )}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <button
                    type="button"
                    aria-pressed={tab === 'overview'}
                    className="mcp-hub-select min-w-0 text-left"
                    onClick={() => setTab('overview')}
                  >
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-base font-bold text-ink">{copy.hubName}</span>
                      <span className="mcp-tag is-proc">{copy.hubBadge}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isUp}
                    aria-label={isUp ? copy.switchStop : copy.switchStart}
                    title={isUp ? copy.switchStop : copy.switchStart}
                    disabled={busy || isStarting || checking}
                    className="mcp-switch"
                    onClick={() => void runServiceAction(isUp ? '/api/mcp/stop' : '/api/mcp/start')}
                  >
                    <span className="mcp-switch-thumb" />
                  </button>
                </div>

                <span className="block truncate font-mono text-2xs text-muted">{endpoint}</span>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <StatusInline state={data.state} copy={copy} />
                  <span className="mcp-hub-pid font-mono text-xs text-muted">
                    {data.pid ? `PID ${data.pid}` : copy.pidNone}
                  </span>
                </div>

                <div className="mcp-flow-hub-stats">
                  <div className="mcp-flow-hub-stat">
                    <b>{tools}</b>
                    <span>{copy.hubStatTools}</span>
                  </div>
                  <div className="mcp-flow-hub-stat">
                    <b>{capabilityGroups.length}</b>
                    <span>{copy.hubStatGroups}</span>
                  </div>
                  <div className="mcp-flow-hub-stat">
                    <b>{MCP_HOSTS.length}</b>
                    <span>{copy.hubStatClients}</span>
                  </div>
                  <div className="mcp-flow-hub-stat">
                    <b>{protocolTags.length}</b>
                    <span>{copy.hubStatProtocols}</span>
                  </div>
                </div>

                {protocolTags.length > 0 ? (
                  <div className="mcp-flow-hub-protocols">
                    {protocolTags.map((protocol) => (
                      <span key={protocol} className="mcp-tag is-mono">{protocol}</span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="mcp-wire-bridge mcp-flow-wire" aria-hidden>
                {wires ? (
                  <svg
                    className="mcp-wire-svg"
                    viewBox={`0 0 86 ${wires.host.height}`}
                    preserveAspectRatio="none"
                    style={{ height: wires.host.height }}
                  >
                    {MCP_HOSTS.map((item, index) => {
                      const y = wires.host.rowYs[index]
                      if (y == null) return null
                      const d = `M 0,${wires.host.hubY} C 40,${wires.host.hubY} 46,${y} 86,${y}`
                      const selected = tab === 'config' && host === item.id
                      return (
                        <g key={item.id}>
                          <path className={cn('mcp-wire-base', isUp ? 'is-live' : 'is-idle')} d={d} />
                          {isUp ? (
                            <path
                              className="mcp-wire-pulse"
                              d={d}
                              style={{ animationDelay: `${index * 90 + 45}ms` }}
                            />
                          ) : null}
                          {selected ? <path className="mcp-wire-selected" d={d} /> : null}
                        </g>
                      )
                    })}
                  </svg>
                ) : null}
              </div>

              <ul
                ref={hostListRef}
                className="mcp-host-stack mcp-flow-client-stack"
                aria-label={copy.topoClients}
                data-label={copy.topoClients}
              >
                {MCP_HOSTS.map((item) => {
                  const selected = tab === 'config' && host === item.id
                  const meta = copy.hosts[item.id]
                  const connected = isUp && activeHosts.has(item.id)
                  return (
                    <li
                      key={item.id}
                      className={cn('mcp-host-row', selected && 'is-selected')}
                    >
                      <button
                        type="button"
                        aria-pressed={selected}
                        className="mcp-host-select"
                        onClick={() => {
                          setHost(item.id)
                          setTab('config')
                        }}
                      >
                        <span className="mcp-host-mark" aria-hidden>
                          <img className="mcp-host-icon" src={item.icon} alt="" draggable={false} />
                        </span>
                        <span className="min-w-0 text-left">
                          <span className="mcp-host-name block">{meta.name}</span>
                          <span className="mcp-host-sub block">{meta.transport}</span>
                        </span>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn('mcp-status-dot', connected && 'is-ok', isErr && 'is-down')}
                          title={
                            connected
                              ? copy.hostConnected
                              : isUp
                                ? copy.hostDisconnected
                                : isErr
                                  ? copy.hostBlocked
                                  : copy.hostWaiting
                          }
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          className="px-1.5"
                          aria-label={`${copy.copyShort} ${meta.name}`}
                          title={`${copy.copyShort} ${meta.name}`}
                          onClick={() => void copyHostSnippet(item.id, 'http')}
                        >
                          <Copy className="size-3.5" />
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>

            <div className="mcp-flow-strip">
              <span>{flowInspectLabel}</span>
              <span className="mcp-flow-strip-hint">{flowStatus}</span>
            </div>
          </section>

          <div className="mcp-flow-bottom">
            <section className="mcp-card mcp-flow-guide" aria-label={copy.flowGuideTitle}>
              <div className="mcp-card-head">
                <span className="text-sm font-semibold text-ink">{copy.flowGuideTitle}</span>
                <span className="mcp-tag">{copy.flowGuideBadge}</span>
              </div>
              <div className="mcp-flow-guide-body">
                <ol className="mcp-flow-guide-list">
                  <li>
                    <span className="mcp-flow-guide-num" aria-hidden>01</span>
                    <div>
                      <b>{copy.flowGuideCapTitle}</b>
                      <p>{copy.flowGuideCapBody(capabilityGroups.length, tools)}</p>
                    </div>
                  </li>
                  <li>
                    <span className="mcp-flow-guide-num" aria-hidden>02</span>
                    <div>
                      <b>{copy.flowGuideServiceTitle}</b>
                      <p>{copy.flowGuideServiceBody}</p>
                    </div>
                  </li>
                  <li>
                    <span className="mcp-flow-guide-num" aria-hidden>03</span>
                    <div>
                      <b>{copy.flowGuideClientTitle}</b>
                      <p>{copy.flowGuideClientBody(MCP_HOSTS.length)}</p>
                    </div>
                  </li>
                </ol>
                <p className="mcp-flow-guide-note">{flowGuideNote}</p>
              </div>
            </section>

            <aside className="mcp-card" aria-label={tab === 'config' ? copy.guideTitle(hostCopy.name) : copy.diagTitle}>
              <div className="mcp-insp-head">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="mcp-insp-name">
                      {tab === 'config'
                    ? copy.guideTitle(hostCopy.name)
                    : tab === 'tools'
                      ? selectedToolCopy?.label ?? currentToolName
                      : copy.diagTitle}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-xs text-muted">{endpoint}</div>
                  </div>
                  <StatusInline state={data.state} copy={copy} />
                </div>

                <div className="self-start">
                  <SegmentedControl
                    label={copy.title}
                    value={tab}
                    dense
                    onValueChange={(next) => setTab(next as InspectorTab)}
                    options={[
                      { value: 'overview', label: copy.tabOverview },
                      { value: 'config', label: copy.tabConfig },
                      { value: 'tools', label: copy.tabTools(tools) },
                    ]}
                  />
                </div>
              </div>

              <div className="mcp-insp-body">
                {tab === 'overview' ? (
                  <>
                    <dl className="mcp-kv-grid">
                      <div className="mcp-kv-box col-span-2">
                        <dt>{copy.process}</dt>
                        <dd>{data.pid ? `PID ${data.pid}` : copy.pidNone}</dd>
                      </div>
                      <div className="mcp-kv-box col-span-2">
                        <dt>{copy.root}</dt>
                        <dd className="font-mono text-xs" title={health?.contentRoot ?? ''}>
                          {health?.contentRoot ?? copy.empty}
                        </dd>
                      </div>
                    </dl>

                    {checks ? null : <p className="m-0 text-xs text-muted">{copy.doctorIdle}</p>}
                    {doctorChecks}
                  </>
                ) : null}

                {tab === 'config' ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{copy.snippetTitle(hostCopy.name)}</span>
                      <div className="flex items-center gap-2">
                        <SegmentedControl
                          label={hostCopy.name}
                          value={transport}
                          dense
                          onValueChange={(next) => setTransport(next as 'http' | 'stdio')}
                          options={[
                            { value: 'http', label: copy.transportHttp },
                            { value: 'stdio', label: copy.transportStdio },
                          ]}
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void copyHostSnippet(host, transport)}
                        >
                          <Copy className="size-3.5" />
                          {copy.copyShort}
                        </Button>
                      </div>
                    </div>

                    <p className="mcp-insp-note">{hostCopy.hint}</p>
                    <p className="mcp-insp-note is-muted">{copy.authNote}</p>
                    <pre className="mcp-code">{snippetQuery.data?.text ?? '…'}</pre>
                  </>
                ) : null}

                {tab === 'tools' ? (
                  <>
                    <p className="mcp-insp-note is-muted">{copy.toolsLead(readTools, writeTools)}</p>
                    <h3 className="mcp-insp-section-title">{copy.toolProperties}</h3>
                    <dl className="mcp-kv-grid mcp-tool-properties">
                      <div className="mcp-kv-box">
                        <dt>{copy.toolId}</dt>
                        <dd><code>{currentToolName}</code></dd>
                      </div>
                      <div className="mcp-kv-box">
                        <dt>{copy.toolAccess}</dt>
                        <dd>{selectedToolWrite ? copy.toolWrite : copy.toolRead}</dd>
                      </div>
                      <div className="mcp-kv-box">
                        <dt>{copy.toolService}</dt>
                        <dd>{copy.hubName}</dd>
                      </div>
                      <div className="mcp-kv-box">
                        <dt>{copy.toolProtocol}</dt>
                        <dd>MCP · HTTP</dd>
                      </div>
                      <div className="mcp-kv-box col-span-2">
                        <dt>{copy.toolRoot}</dt>
                        <dd className="font-mono text-xs break-all" title={health?.contentRoot ?? ''}>
                          {health?.contentRoot ?? copy.empty}
                        </dd>
                      </div>
                    </dl>
                    {doctorChecks}
                  </>
                ) : null}
              </div>
            </aside>
          </div>
        </main>
      </div>
    </div>
  )
}
