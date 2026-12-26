import { useEffect, useState } from 'react'
import { Field } from '@base-ui/react/field'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Play, ShieldCheck, Square, Trash2 } from 'lucide-react'
import { apiText } from '../../../src/locale/apiCopy.ts'
import { llmAvailabilityLine, llmPluginDetail } from '../../../src/llm/status.ts'
import { deleteLlmRemote, startLlm, stopLlm, testLlm, type LlmPayload } from '../lib/http.ts'
import { getLocale, useCopy } from '../lib/locale.tsx'
import { useSaveLlmEndpointMutation } from '../lib/mutations.ts'
import { llmQuery } from '../lib/query.ts'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { CapabilityRail, type CapabilityRailItem } from '../components/CapabilityRail.tsx'
import { ListGrip } from '../components/ListGrip.tsx'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { cn } from '../ui/cn'
import { DialogPopup, DialogRoot } from '../ui/Dialog.tsx'
import { LlmRemoteDialog, type LlmRemoteTarget } from './LlmRemoteDialog.tsx'

function Choice({
  name,
  legend,
  value,
  options,
  disabled,
  onPick,
}: {
  name: string
  legend: string
  value: string
  options: readonly { id: string; label: string }[]
  disabled: boolean
  onPick: (id: string) => void
}) {
  return (
    <div className="llm-choice" role="radiogroup" aria-label={legend}>
      {options.map((opt) => (
        <label key={opt.id}>
          <input
            type="radio"
            name={name}
            checked={value === opt.id}
            disabled={disabled}
            onChange={() => {
              if (value === opt.id) return
              onPick(opt.id)
            }}
          />
          {opt.label}
        </label>
      ))}
    </div>
  )
}

function applyLlmForm(
  next: LlmPayload,
  setTemperature: (value: string) => void,
  setMaxTokens: (value: string) => void,
  setIdleMinutes: (value: string) => void,
) {
  setTemperature(next.write.temperature == null ? '' : String(next.write.temperature))
  setMaxTokens(String(next.write.maxTokens))
  setIdleMinutes(String(next.idleMinutes))
}

export function LlmPage() {
  const copy = useCopy()
  const queryClient = useQueryClient()
  const saveEndpoint = useSaveLlmEndpointMutation()
  const llm = useQuery(llmQuery)
  const data = llm.data ?? null
  const [formReady, setFormReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [viewedRemoteId, setViewedRemoteId] = useState<string | null>(null)
  const [remoteDialog, setRemoteDialog] = useState<{ open: boolean; target: LlmRemoteTarget | null }>({
    open: false,
    target: null,
  })
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [temperature, setTemperature] = useState('')
  const [maxTokens, setMaxTokens] = useState('')
  const [idleMinutes, setIdleMinutes] = useState('')
  const [note, setNote] = useState('')
  const [testNote, setTestNote] = useState('')
  const [testOk, setTestOk] = useState<boolean | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [pendingEndpointId, setPendingEndpointId] = useState<string | null>(null)
  const [pendingPhase, setPendingPhase] = useState<'loading' | 'unloading' | null>(null)
  const [pendingSince, setPendingSince] = useState<number | null>(null)

  useEffect(() => {
    if (!data || formReady) return
    applyLlmForm(data, setTemperature, setMaxTokens, setIdleMinutes)
    setFormReady(true)
  }, [data, formReady])

  async function reloadForm() {
    const next = await queryClient.fetchQuery(llmQuery)
    applyLlmForm(next, setTemperature, setMaxTokens, setIdleMinutes)
  }

  useEffect(() => {
    if (pendingPhase == null && data?.phase !== 'loading' && data?.phase !== 'unloading') return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [pendingPhase, data?.phase])

  async function run(action: () => Promise<LlmPayload>) {
    setBusy(true)
    setNote('')
    setTestNote('')
    setTestOk(null)
    try {
      const next = await action()
      queryClient.setQueryData(llmQuery.queryKey, next)
      applyLlmForm(next, setTemperature, setMaxTokens, setIdleMinutes)
      setPendingEndpointId(null)
      return true
    } catch (err) {
      setNote(err instanceof Error && err.message ? err.message : apiText(getLocale(), 'operationFailed'))
      setPendingEndpointId(null)
      await reloadForm().catch(() => undefined)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function checkConnection() {
    setBusy(true)
    setNote('')
    setTestNote('')
    setTestOk(null)
    try {
      const next = await testLlm(
        !plugin && inspectedRemote ? { remoteId: inspectedRemote.id } : undefined,
      )
      queryClient.setQueryData(llmQuery.queryKey, next)
      setTestNote(next.message)
      setTestOk(next.ok)
    } catch (err) {
      setNote(err instanceof Error && err.message ? err.message : apiText(getLocale(), 'testFailed'))
      await reloadForm().catch(() => undefined)
    } finally {
      setBusy(false)
    }
  }

  if (llm.isError && !data) {
    return (
      <div className="desk-page llm-page">
        <PageError onRetry={() => void llm.refetch()} />
      </div>
    )
  }
  if (!data) {
    return (
      <div className="desk-page llm-page">
        <PageLoading />
      </div>
    )
  }

  const pendingPluginId = pendingEndpointId?.startsWith('plugin:') ? pendingEndpointId.slice('plugin:'.length) : null
  const plugin = pendingEndpointId ? pendingPluginId !== null : data.endpoint.source === 'plugin'
  const activePluginId = plugin ? pendingPluginId ?? data.endpoint.pluginId : data.endpoint.pluginId
  const canLoad = data.phase === 'unloaded' || data.phase === 'failed' || data.phase === 'weights-missing'
  const canUnload = data.phase === 'ready' || data.phase === 'generating' || data.phase === 'loading'
  const showProgress =
    pendingPhase != null || data.phase === 'loading' || data.phase === 'unloading' || data.phase === 'generating'
  const waitedSeconds =
    pendingPhase === 'loading' && pendingSince != null
      ? Math.max(0, Math.floor((now - pendingSince) / 1000))
      : data.phase === 'loading' && data.loadingSince != null
        ? Math.max(0, Math.floor((now - data.loadingSince) / 1000))
        : null
  const elapsed = waitedSeconds != null && waitedSeconds >= 1 ? copy.llm.waited(waitedSeconds) : null
  const pendingRemoteId = pendingEndpointId?.startsWith('remote:')
    ? pendingEndpointId.slice('remote:'.length)
    : null
  const activeRemoteId = pendingRemoteId ?? data.endpoint.remoteId
  const activeRemote = data.endpoint.remotes.find((item) => item.id === activeRemoteId) ?? null
  const inspectedRemote = data.endpoint.remotes.find((item) => item.id === viewedRemoteId) ?? activeRemote
  const remoteKeySet = inspectedRemote?.apiKeySet ?? false
  const remoteReady = inspectedRemote != null
  const remoteProbeFailed = !plugin && activeRemote?.id === inspectedRemote?.id && remoteReady && testOk === false
  const temperatureValue = temperature.trim() === '' ? null : Number(temperature)
  const writeDirty = temperatureValue !== data.write.temperature || Number(maxTokens) !== data.write.maxTokens
  const writeReady =
    (temperatureValue == null || Number.isFinite(temperatureValue)) && Number.isInteger(Number(maxTokens))
  const idleValue = Number(idleMinutes)
  const idleDirty = idleValue !== data.idleMinutes
  const idleReady = Number.isInteger(idleValue) && idleValue >= 1 && idleValue <= 60
  const canTest = plugin || remoteReady
  const banner = note || data.error
  const testPrimary = canTest && !(plugin && canLoad)
  const localPhase = pendingPhase ?? data.phase
  const current = pendingPhase
    ? pendingPhase === 'loading'
      ? copy.llm.loadingNote
      : copy.llm.releasingNote
    : remoteProbeFailed
      ? copy.llm.testResult(testNote)
      : llmAvailabilityLine(
          plugin ? 'plugin' : 'remote',
          data.phase,
          activeRemote?.model ?? '',
          copy.llm.availability,
        )
  const detail = llmPluginDetail(localPhase, data.idleUntil, now, data.error, copy.llm.detail)
  const selectedPlugin = data.plugins.find((item) => item.id === activePluginId)
  const pluginName = selectedPlugin?.model ?? data.identity.hub.split('/').at(-1) ?? data.identity.pluginModel
  const pluginCardLabel = selectedPlugin?.label ?? pluginName
  const pluginSpec = selectedPlugin
    ? copy.llm.aboutGb(selectedPlugin.quant, selectedPlugin.diskGb)
    : copy.llm.aboutGb(data.identity.quant, data.identity.diskGb)
  const runPhase =
    pendingPhase ??
    (remoteProbeFailed
      ? ('failed' as const)
      : plugin
        ? data.phase
        : remoteReady
          ? ('ready' as const)
          : ('unloaded' as const))
  const statusTone =
    runPhase === 'failed'
      ? 'danger'
      : runPhase === 'loading' || runPhase === 'unloading' || runPhase === 'generating'
        ? 'starting'
        : runPhase === 'weights-missing'
          ? 'warn'
          : runPhase === 'ready'
            ? 'ok'
            : 'idle'
  const cockpitTone =
    statusTone === 'danger' ? 'danger' : statusTone === 'ok' ? 'ok' : statusTone === 'idle' ? 'idle' : 'warn'
  const idleRemain =
    data.idleUntil != null && data.idleUntil > now
      ? data.idleUntil - now >= 60_000
        ? copy.llm.detail.remainMin(Math.ceil((data.idleUntil - now) / 60_000))
        : copy.llm.detail.remainSec(Math.max(1, Math.ceil((data.idleUntil - now) / 1000)))
      : null
  const statusLine = pendingPhase
    ? pendingPhase === 'loading'
      ? copy.llm.loading
      : copy.llm.releasing
    : remoteProbeFailed
      ? testNote || copy.llm.phase.failed
      : plugin
        ? data.phase === 'ready' && idleRemain
          ? copy.llm.idleRelease(idleRemain)
          : copy.llm.phase[data.phase]
        : remoteReady
          ? copy.llm.phase.ready
          : copy.llm.phase.unloaded
  const pluginEndpoint = `http://${data.identity.host}:${data.identity.port}/v1`
  const pluginAddress = `http://${data.identity.host}:${data.identity.port}`
  const activeEndpoint = plugin ? copy.llm.port(data.identity.port) : activeRemote?.baseUrl || '—'
  const activeModel = plugin ? pluginCardLabel : activeRemote?.model ?? ''
  const inspectedModel = inspectedRemote?.model ?? ''
  const inspectedEndpoint = inspectedRemote?.baseUrl ?? '—'
  const heroTag = copy.llm.autoPoll
  const endpointItems: CapabilityRailItem<'all' | 'plugin' | 'remote'>[] = data.plugins.map((item) => ({
    id: `plugin:${item.id}`,
    name: item.label,
    description: copy.llm.aboutGb(item.quant, item.diskGb),
    tag: copy.llm.plugin,
    meta: plugin && activePluginId === item.id ? copy.llm.phase[data.phase] : undefined,
    group: 'plugin' as const,
    searchText: `${item.model} ${item.id} http://${data.identity.host}:${data.identity.port}/v1`,
  }))
  for (const remote of data.endpoint.remotes) {
    endpointItems.push({
      id: `remote:${remote.id}`,
      name: remote.name,
      description: `${remote.model} · ${remote.baseUrl}`,
      tag: copy.llm.remote,
      meta: !plugin && activeRemote?.id === remote.id ? copy.llm.current : undefined,
      group: 'remote',
      searchText: `${remote.model} ${remote.baseUrl}`,
    })
  }
  const selectedEndpointId = plugin
    ? `plugin:${activePluginId}`
    : inspectedRemote
      ? `remote:${inspectedRemote.id}`
      : null
  const endpointFilters = [
    { id: 'all' as const, label: copy.llm.filters.all, count: endpointItems.length },
    {
      id: 'plugin' as const,
      label: copy.llm.filters.plugin,
      count: endpointItems.filter((item) => item.group === 'plugin').length,
    },
    {
      id: 'remote' as const,
      label: copy.llm.filters.remote,
      count: endpointItems.filter((item) => item.group === 'remote').length,
    },
  ]

  function selectEndpoint(id: string) {
    if (busy) return
    if (id.startsWith('remote:')) {
      const remoteId = id.slice('remote:'.length)
      setViewedRemoteId(remoteId)
      setTestNote('')
      setTestOk(null)
      if (!plugin && activeRemote?.id === remoteId) return
      setPendingEndpointId(id)
      void run(() => saveEndpoint.mutateAsync({ source: 'remote', remoteId }))
      return
    }
    const pluginId = id.slice('plugin:'.length)
    if (!endpointItems.some((item) => item.id === id)) return
    if (plugin && activePluginId === pluginId) return
    setPendingEndpointId(id)
    void run(() => saveEndpoint.mutateAsync({ source: 'plugin', pluginId }))
  }

  const testButton = (
    <Button
      variant={testPrimary ? 'primary' : 'secondary'}
      size="sm"
      disabled={busy || !canTest}
      onClick={() => void checkConnection()}
    >
      <ShieldCheck className="size-3.5" />
      {copy.llm.test}
    </Button>
  )

  const testStatus = testNote ? (
    <p className={testOk ? 'llm-test-ok' : 'llm-test-fail'} role="status">
      {copy.llm.testResult(testNote)}
    </p>
  ) : null

  return (
    <div className="desk-col llm-page">
      <div className="llm-layout">
        <CapabilityRail
          title={copy.llm.railTitle}
          ariaLabel={copy.llm.railTitle}
          items={endpointItems}
          filters={endpointFilters}
          allFilter="all"
          selectedId={selectedEndpointId}
          filterLabel={copy.llm.filterRail}
          filterPlaceholder={copy.llm.filterRailPlaceholder}
          searchLabel={copy.llm.searchRail}
          emptyLabel={copy.llm.filterRailEmpty}
          noResultsLabel={copy.llm.filterNoResults}
          clearLabel={copy.llm.clearFilter}
          clearSearchLabel={copy.llm.clearSearch}
          resultsLabel={copy.llm.searchResults}
          onSelect={selectEndpoint}
          onAdd={() =>
            setRemoteDialog({ open: true, target: null })
          }
          addLabel={copy.llm.addRemote}
        />
        <ListGrip />

        <main className="llm-content">
          <header className="console-hero">
            <div>
              <h1>{copy.llm.title}</h1>
              <p>{copy.llm.description}</p>
            </div>
            <span className="console-tag">{heroTag}</span>
          </header>

          <div className="llm-body">
            <section className="console-cockpit" data-tone={cockpitTone} aria-label={copy.llm.title}>
              <div className="console-cockpit-top">
                <div>
                  <div className="console-cockpit-meta">
                    <span className={cn('console-status-inline', `is-${statusTone}`)}>
                      <span className="console-status-dot" aria-hidden />
                      {copy.llm.phase[runPhase]}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{plugin ? copy.llm.plugin : copy.llm.remote}</span>
                    <span aria-hidden>·</span>
                    <span>{activeModel}</span>
                  </div>
                  <p className="console-cockpit-summary llm-note">{current}</p>
                  <p className="console-cockpit-sub">
                    {plugin ? pluginAddress : activeRemote?.baseUrl ?? '—'}
                  </p>
                </div>

                <div className="console-cockpit-actions">
                  <Button
                    variant={plugin && canLoad ? 'primary' : 'secondary'}
                    disabled={busy || !canLoad}
                    onClick={() => {
                      setPendingPhase('loading')
                      setPendingSince(Date.now())
                      void run(startLlm).finally(() => {
                        setPendingPhase(null)
                        setPendingSince(null)
                      })
                    }}
                  >
                    <Play className="size-3.5" />
                    {copy.llm.load}
                  </Button>
                  <Button
                    variant="danger"
                    className="border-line-strong bg-surface"
                    disabled={busy || !canUnload}
                    onClick={() => {
                      setPendingPhase('unloading')
                      void run(stopLlm).finally(() => setPendingPhase(null))
                    }}
                  >
                    <Square className="size-3.5" />
                    {copy.llm.unload}
                  </Button>
                </div>
              </div>

              <div className="console-kpis">
                <div className="console-kpi">
                  <div className="console-kpi-head">
                    <span>{copy.llm.connection}</span>
                    <span className="console-tag">{copy.llm.current}</span>
                  </div>
                  <div className="console-kpi-row">
                    <span className="console-kpi-num">{plugin ? copy.llm.plugin : copy.llm.remote}</span>
                  </div>
                  <p className="console-kpi-foot" title={plugin ? pluginEndpoint : activeRemote?.baseUrl}>
                    {activeEndpoint}
                  </p>
                </div>

                <div className="console-kpi">
                  <div className="console-kpi-head">
                    <span>{copy.llm.status}</span>
                  </div>
                  <div className="console-kpi-row">
                    <span
                      className={cn(
                        'console-kpi-num',
                        runPhase === 'ready' && 'is-ok',
                        runPhase === 'failed' && 'is-danger',
                        (runPhase === 'loading' ||
                          runPhase === 'unloading' ||
                          runPhase === 'generating' ||
                          runPhase === 'weights-missing') &&
                          'is-warn',
                      )}
                    >
                      {copy.llm.phase[runPhase]}
                    </span>
                  </div>
                  <p className="console-kpi-foot">{statusLine}</p>
                </div>

                <div className="console-kpi llm-model-kpi">
                  <div className="console-kpi-head">
                    <span>{copy.llm.modelName}</span>
                  </div>
                  <div className="console-kpi-row">
                    <span className={cn('console-kpi-num', plugin && localPhase === 'ready' && 'is-ok')}>{activeModel}</span>
                  </div>
                  <p className="console-kpi-foot">{plugin ? pluginSpec : copy.llm.protocolValue}</p>
                </div>

                <div className="console-kpi">
                  <div className="console-kpi-head">
                    <span>{copy.llm.usage}</span>
                    <span className="console-tag">{copy.llm.total}</span>
                  </div>
                  <div className="console-kpi-row">
                    <span className="console-kpi-num">
                      {data.usage.requests}
                      <span className="console-kpi-denom">{copy.llm.times}</span>
                    </span>
                  </div>
                  <p className="console-kpi-foot">{copy.llm.sinceStart}</p>
                </div>
              </div>

              {showProgress ? (
                <div className="llm-progress-wrap">
                  <progress
                    className="llm-progress"
                    aria-label={
                      runPhase === 'loading'
                        ? copy.llm.loading
                        : runPhase === 'generating'
                          ? copy.llm.generating
                          : copy.llm.releasing
                    }
                  />
                  {elapsed ? <p className="llm-elapsed">{elapsed}</p> : null}
                </div>
              ) : null}

              {banner ? (
                <p className={cn('console-banner', 'is-danger')} role="alert">
                  {banner}
                </p>
              ) : null}
            </section>

            <div className="console-split">
              <section className="console-card" aria-label={copy.llm.connection}>
                <div className="console-card-head">
                  <h2>{copy.llm.connection}</h2>
                  <span className="console-tag">{plugin ? copy.llm.plugin : copy.llm.remote}</span>
                </div>
                <div className="llm-card-body">
                  <Choice
                    name="llm-source"
                    legend={copy.llm.connection}
                    value={plugin ? 'plugin' : 'remote'}
                    options={[
                      { id: 'plugin', label: copy.llm.plugin },
                      { id: 'remote', label: copy.llm.remote },
                    ]}
                    disabled={busy}
                    onPick={(id) => {
                      if (id === 'plugin') selectEndpoint(`plugin:${data.endpoint.pluginId}`)
                      else if (activeRemote) selectEndpoint(`remote:${activeRemote.id}`)
                      else setRemoteDialog({ open: true, target: null })
                    }}
                  />

                  {plugin ? (
                    <div className="llm-form">
                      <dl className="contents">
                        <dt className="llm-lab">{copy.llm.endpoint}</dt>
                        <dd className="llm-val">{pluginEndpoint}</dd>
                        <dt className="llm-lab">{copy.llm.modelName}</dt>
                        <dd className="llm-val">{pluginName}</dd>
                      </dl>
                      <div className="llm-actions">{testButton}</div>
                      {testStatus}
                    </div>
                  ) : inspectedRemote ? (
                    <div className="llm-form" aria-label={copy.llm.remoteDetails}>
                      <dl className="contents">
                        <dt className="llm-lab">{copy.llm.remoteName}</dt>
                        <dd className="llm-val">{inspectedRemote.name}</dd>
                        <dt className="llm-lab">{copy.llm.endpoint}</dt>
                        <dd className="llm-val llm-endpoint-address">{inspectedRemote.baseUrl}</dd>
                        <dt className="llm-lab">{copy.llm.modelName}</dt>
                        <dd className="llm-val">{inspectedRemote.model}</dd>
                        <dt className="llm-lab">{copy.llm.apiKey}</dt>
                        <dd className="llm-val">
                          {remoteKeySet ? copy.llm.apiKeySet : copy.llm.apiKeyMissing}
                        </dd>
                      </dl>
                      <div className="llm-actions">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => setRemoteDialog({ open: true, target: inspectedRemote })}
                        >
                          <Pencil className="size-3.5" />
                          {copy.llm.editRemote}
                        </Button>
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => setDeleteOpen(true)}>
                          <Trash2 className="size-3.5" />
                          {copy.llm.deleteRemote}
                        </Button>
                        {testButton}
                      </div>
                      {testStatus}
                    </div>
                  ) : null}

                  <form
                    className="llm-form"
                    aria-label={copy.llm.writeParams}
                    onSubmit={(event) => {
                      event.preventDefault()
                      void run(() =>
                        saveEndpoint.mutateAsync({
                          source: plugin ? 'plugin' : 'remote',
                          temperature: temperatureValue,
                          maxTokens: Number(maxTokens),
                        }),
                      )
                    }}
                  >
                    <span className="llm-lab">{copy.llm.writeParams}</span>
                    <div className="llm-control">
                      <label className="llm-num">
                        <span className="llm-num-label">{copy.llm.temperature}</span>
                        <Input
                          fill={false}
                          className="w-32 text-right tabular-nums"
                          name="temperature"
                          type="number"
                          min={0}
                          max={2}
                          step="0.1"
                          value={temperature}
                          placeholder={copy.llm.temperaturePlaceholder}
                          disabled={busy}
                          onChange={(e) => setTemperature(e.target.value)}
                        />
                      </label>
                      <label className="llm-num is-wide" aria-label={copy.llm.maxTokens}>
                        <span className="llm-num-label">{copy.llm.outputLimit}</span>
                        <Input
                          fill={false}
                          className="w-20 text-right tabular-nums"
                          name="maxTokens"
                          type="number"
                          min={1}
                          max={8192}
                          step={1}
                          value={maxTokens}
                          disabled={busy}
                          onChange={(e) => setMaxTokens(e.target.value)}
                        />
                      </label>
                      {writeDirty ? (
                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          className="ml-auto"
                          disabled={busy || !writeReady}
                        >
                          {copy.saveAction}
                        </Button>
                      ) : null}
                    </div>
                  </form>
                </div>
              </section>

              <div className="llm-side">
                <section className="console-card llm-inspector-card" aria-label={copy.llm.currentEndpoint}>
                  <div className="console-card-head">
                    <h2>{copy.llm.currentEndpoint}</h2>
                    <span className="console-tag">{copy.llm.phase[runPhase]}</span>
                  </div>
                  <div className="llm-card-body">
                    <dl className="llm-endpoint-properties">
                      {!plugin && inspectedRemote ? (
                        <div>
                          <dt>{copy.llm.remoteNameShort}</dt>
                          <dd>{inspectedRemote.name}</dd>
                        </div>
                      ) : null}
                      <div>
                        <dt>{copy.llm.modelName}</dt>
                        <dd>{plugin ? activeModel : inspectedModel}</dd>
                      </div>
                      <div>
                        <dt>{copy.llm.connection}</dt>
                        <dd>{plugin ? copy.llm.plugin : copy.llm.remote}</dd>
                      </div>
                      <div>
                        <dt>{copy.llm.protocol}</dt>
                        <dd>{copy.llm.protocolValue}</dd>
                      </div>
                      {!plugin ? (
                        <div>
                          <dt>{copy.llm.apiKey}</dt>
                          <dd>{remoteKeySet ? copy.llm.apiKeySet : copy.llm.apiKeyMissing}</dd>
                        </div>
                      ) : null}
                      <div>
                        <dt>{copy.llm.generation}</dt>
                        <dd>{plugin ? copy.llm.generationPlugin : copy.llm.generationRemote}</dd>
                      </div>
                      <div>
                        <dt>{copy.llm.endpoint}</dt>
                        <dd className="llm-endpoint-address" title={plugin ? pluginEndpoint : inspectedEndpoint}>
                          {plugin ? pluginEndpoint : inspectedEndpoint}
                        </dd>
                      </div>
                      {plugin ? (
                        <div>
                          <dt>{copy.llm.localModel}</dt>
                          <dd>{pluginSpec}</dd>
                        </div>
                      ) : null}
                    </dl>

                    {plugin ? (
                      <form
                        className="llm-form llm-idle-form"
                        aria-label={copy.llm.launch}
                        onSubmit={(event) => {
                          event.preventDefault()
                          void run(() =>
                            saveEndpoint.mutateAsync({
                              source: plugin ? 'plugin' : 'remote',
                              idleMinutes: idleValue,
                            }),
                          )
                        }}
                      >
                        <Field.Root className="contents">
                          <Field.Label className="llm-lab">{copy.llm.idle}</Field.Label>
                          <div className="llm-control">
                            <Input
                              fill={false}
                              className="w-[3.75em] text-right tabular-nums"
                              name="idleMinutes"
                              type="number"
                              min={1}
                              max={60}
                              step={1}
                              value={idleMinutes}
                              disabled={busy}
                              aria-describedby="llm-idle-hint"
                              onChange={(e) => setIdleMinutes(e.target.value)}
                            />
                            <span>{copy.llm.minutes}</span>
                            {idleDirty ? (
                              <Button
                                type="submit"
                                variant="primary"
                                size="sm"
                                className="ml-auto"
                                disabled={busy || !idleReady}
                              >
                                {copy.saveAction}
                              </Button>
                            ) : null}
                          </div>
                        </Field.Root>
                      </form>
                    ) : null}
                    <p id="llm-idle-hint" className="llm-field-hint">
                      {plugin ? copy.llm.idleHelp : copy.llm.remotePrivacy}
                    </p>
                    {plugin ? (
                      <p className="llm-plugin-detail" aria-live="polite">
                        {detail}
                      </p>
                    ) : null}
                  </div>
                </section>

                <section className="console-card llm-usage-card" aria-label={copy.llm.usage}>
                  <div className="console-card-head">
                    <h2>{copy.llm.usage}</h2>
                    <span className="console-tag">{copy.llm.allModels}</span>
                  </div>
                  <div className="llm-card-body">
                    <p className="llm-usage-kicker">{data.usage.window}</p>
                    <dl className="llm-usage-rows">
                      <div className="llm-usage-row">
                        <dt>{copy.llm.generations}</dt>
                        <dd>
                          <span className="llm-usage-n">{data.usage.requests}</span>
                          <span className="llm-usage-u">{copy.llm.times}</span>
                        </dd>
                      </div>
                      <div className="llm-usage-row">
                        <dt>{copy.llm.prompt}</dt>
                        <dd>
                          <span className="llm-usage-n">{data.usage.promptTokens}</span>
                          <span className="llm-usage-u">token</span>
                        </dd>
                      </div>
                      <div className="llm-usage-row">
                        <dt>{copy.llm.completion}</dt>
                        <dd>
                          <span className="llm-usage-n">{data.usage.completionTokens}</span>
                          <span className="llm-usage-u">token</span>
                        </dd>
                      </div>
                      <div className="llm-usage-row">
                        <dt>{copy.llm.last}</dt>
                        <dd>
                          {data.usage.last ? (
                            <>
                              <span className="llm-usage-n">{Math.round(data.usage.last.tokensPerSec)}</span>
                              <span className="llm-usage-u">{copy.llm.tokensPerSec}</span>
                              <span className="llm-usage-dot">·</span>
                              <span className="llm-usage-n">{(data.usage.last.durationMs / 1000).toFixed(1)}</span>
                              <span className="llm-usage-u">{copy.llm.seconds}</span>
                            </>
                          ) : (
                            <span className="llm-usage-n">—</span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </main>
      </div>
      <LlmRemoteDialog
        target={remoteDialog.target}
        open={remoteDialog.open}
        onOpenChange={(open) => setRemoteDialog((current) => ({ ...current, open }))}
        onSaved={(next) => {
          setViewedRemoteId(remoteDialog.target?.id ?? next.endpoint.remoteId)
          setTestNote('')
          setTestOk(null)
        }}
      />
      <DialogRoot
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteOpen(open)
        }}
      >
        {deleteOpen && inspectedRemote ? (
          <DialogPopup
            alert
            size="sm"
            title={copy.llm.deleteRemoteTitle(inspectedRemote.name)}
            footer={
              <>
                <Button variant="ghost" size="sm" autoFocus disabled={deleting} onClick={() => setDeleteOpen(false)}>
                  {copy.cancel}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={deleting}
                  aria-busy={deleting}
                  onClick={() => {
                    const id = inspectedRemote.id
                    setDeleting(true)
                    setNote('')
                    void deleteLlmRemote(id)
                      .then((next) => {
                        queryClient.setQueryData(llmQuery.queryKey, next)
                        setViewedRemoteId(null)
                        setDeleteOpen(false)
                        setTestNote('')
                      })
                      .catch((err: unknown) => {
                        setNote(err instanceof Error ? err.message : apiText(getLocale(), 'operationFailed'))
                        void queryClient.fetchQuery(llmQuery).catch(() => undefined)
                      })
                      .finally(() => setDeleting(false))
                  }}
                >
                  {deleting ? copy.llm.deletingRemote : copy.llm.deleteRemoteAction}
                </Button>
              </>
            }
          >
            <p className="m-0 text-sm text-ink">{copy.llm.deleteRemoteBody}</p>
            {note ? (
              <p className="m-0 mt-3 text-sm text-danger" role="alert">
                {note}
              </p>
            ) : null}
          </DialogPopup>
        ) : null}
      </DialogRoot>
    </div>
  )
}
