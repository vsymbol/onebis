import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react'
import { TOOL_MARK } from './toolMarks.tsx'
import { apiText } from '../../../src/locale/apiCopy.ts'
import { normalizePyramidLayers, nextPyramidLayerName, pyramidLayerShape, PYRAMID_LAYER_MAX, type PyramidLayer } from '../../../src/core/pyramid.ts'
import { patchJson } from '../lib/http.ts'
import { getLocale, useCopy } from '../lib/locale.tsx'
import { accountQuery, platformKitQuery, queryClient } from '../lib/query.ts'
import { buttonClass } from '../ui/Button.tsx'
import { SaveStatusLine, useSaveStatus } from './saveStatus.tsx'

function mergeLayer(row: PyramidLayer, draft: PyramidLayer): PyramidLayer {
  return {
    name: draft.name,
    job: draft.job,
    href: draft.href ?? row.href,
    open: draft.open,
  }
}

function sameLayers(left: PyramidLayer[], right: PyramidLayer[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

/**
 * 金字塔是一整块梯形。点开的那一层才变成输入框。
 * Enter 写入，Esc 撤销这一层还没保存的修改。
 * 去掉在每一层右侧，悬停、焦点或触屏时能点到。
 */
export function PyramidEditor({ layers }: { layers: PyramidLayer[] }) {
  const copy = useCopy()
  const { saving, note, showNote, runSave, retry } = useSaveStatus()
  const [rows, setRows] = useState(layers)
  const [focus, setFocus] = useState<number | null>(null)
  const [draft, setDraft] = useState<PyramidLayer | null>(null)
  const rowsRef = useRef(layers)
  const focusRef = useRef<number | null>(null)
  const draftRef = useRef<PyramidLayer | null>(null)
  const dirty = useRef(false)
  const propKey = JSON.stringify(layers)
  const savedKey = useRef(propKey)
  const nameRef = useRef<HTMLInputElement>(null)
  const tail = useRef(Promise.resolve())

  function adopt(next: PyramidLayer[]) {
    rowsRef.current = next
    setRows(next)
  }

  function enqueue(work: () => Promise<void> | void) {
    const run = tail.current.then(work, work)
    tail.current = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  useEffect(() => {
    if (propKey === savedKey.current) {
      dirty.current = false
      return
    }
    if (dirty.current) return
    savedKey.current = propKey
    adopt(JSON.parse(propKey) as PyramidLayer[])
  }, [propKey])

  useEffect(() => {
    if (focus == null) return
    const node = nameRef.current
    if (!node) return
    node.focus()
    node.select()
  }, [focus])

  function drafted(current: PyramidLayer[], index: number | null, pending: PyramidLayer | null) {
    if (index == null || pending == null || !current[index]) return { ok: true as const, layers: current }
    return normalizePyramidLayers(current.map((row, i) => (i === index ? mergeLayer(row, pending) : row)))
  }

  function edit(patch: Partial<PyramidLayer>) {
    setDraft((current) => {
      const next = { ...(current ?? { name: '' }), ...patch }
      draftRef.current = next
      return next
    })
  }

  async function persist(next: PyramidLayer[]) {
    const normalized = normalizePyramidLayers(next)
    if (!normalized.ok) {
      showNote(apiText(getLocale(), normalized.error), true)
      return
    }
    adopt(normalized.layers)
    dirty.current = true
    await runSave('profile.json', copy.position.pyramid, async () => {
      await patchJson('/api/account/wechat', { layers: normalized.layers })
      savedKey.current = JSON.stringify(normalized.layers)
      await queryClient.invalidateQueries({ queryKey: accountQuery('wechat').queryKey })
      await queryClient.invalidateQueries({ queryKey: platformKitQuery('wechat').queryKey })
    })
  }

  function closeDraft(index: number) {
    if (focusRef.current !== index) return
    focusRef.current = null
    draftRef.current = null
    setFocus(null)
    setDraft(null)
  }

  async function finish(index: number, pending: PyramidLayer) {
    const current = rowsRef.current
    const normalized = drafted(current, index, pending)
    if (!normalized.ok) {
      showNote(apiText(getLocale(), normalized.error), true)
      closeDraft(index)
      return
    }
    closeDraft(index)
    if (sameLayers(normalized.layers, current)) return
    await persist(normalized.layers)
  }

  function pick(index: number) {
    void enqueue(() => {
      const row = rowsRef.current[index]
      if (!row) return
      focusRef.current = index
      draftRef.current = { ...row }
      setFocus(index)
      setDraft({ ...row })
    })
  }

  function onFieldsBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget
    if (next instanceof Node && event.currentTarget.contains(next)) return
    const index = focusRef.current
    const pending = draftRef.current
    if (index == null || !pending) return
    void enqueue(() => finish(index, pending))
  }

  function onFieldsKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      const index = focusRef.current
      const row = index == null ? null : rowsRef.current[index]
      focusRef.current = null
      draftRef.current = null
      setFocus(null)
      setDraft(row ? { ...row } : null)
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    const index = focusRef.current
    const pending = draftRef.current
    if (index == null || !pending) return
    void enqueue(() => finish(index, pending))
  }

  function addLayer() {
    const after = focusRef.current
    const pending = draftRef.current
    void enqueue(async () => {
      const normalized = drafted(rowsRef.current, after, pending)
      if (!normalized.ok) {
        showNote(apiText(getLocale(), normalized.error), true)
        nameRef.current?.focus()
        return
      }
      const current = normalized.layers
      if (current.length >= PYRAMID_LAYER_MAX) return
      const at = after == null ? current.length : Math.min(after + 1, current.length)
      const layer: PyramidLayer = { name: nextPyramidLayerName(current, copy.channelKit.newLayer) }
      const next = [...current.slice(0, at), layer, ...current.slice(at)]
      focusRef.current = at
      draftRef.current = layer
      setFocus(at)
      setDraft(layer)
      await persist(next)
    })
  }

  function removeAt(index: number) {
    const focusAt = focusRef.current
    const pending = draftRef.current
    void enqueue(async () => {
      const normalized = drafted(rowsRef.current, focusAt != null && focusAt !== index ? focusAt : null, pending)
      if (!normalized.ok) {
        showNote(apiText(getLocale(), normalized.error), true)
        nameRef.current?.focus()
        return
      }
      const current = normalized.layers
      if (!current[index]) return
      const next = current.filter((_, i) => i !== index)
      if (focusAt == null || focusAt === index) {
        focusRef.current = null
        draftRef.current = null
        setFocus(null)
        setDraft(null)
      } else if (focusAt > index) {
        focusRef.current = focusAt - 1
        setFocus(focusAt - 1)
      }
      await persist(next)
    })
  }

  const atMax = rows.length >= PYRAMID_LAYER_MAX
  const kit = copy.channelKit

  return (
    <div className="pyramid-block">
      <h3 id="kit-pyramid" className="kit-read-heading">
        {copy.position.pyramid}
      </h3>
      {rows.length > 0 ? (
      <ol className="pyramid" aria-labelledby="kit-pyramid">
        {rows.map((layer, index) => {
          const draftHere = focus === index ? draft : null
          const shape = pyramidLayerShape(index, rows.length)
          const labelName = (draftHere?.name ?? layer.name).trim()
          return (
            <li key={index} className="pyramid-row" style={{ width: shape.width, '--pyramid-inset': shape.inset } as CSSProperties}>
              <div className={draftHere ? 'pyramid-layer is-current' : 'pyramid-layer'}>
                {draftHere ? (
                  <div className="pyramid-fields" onBlur={onFieldsBlur} onKeyDown={onFieldsKeyDown}>
                    <input
                      ref={nameRef}
                      className="pyramid-name"
                      aria-label={kit.layerName}
                      value={draftHere.name}
                      autoComplete="off"
                      onChange={(event) => edit({ name: event.target.value })}
                    />
                    <input
                      className="pyramid-job"
                      aria-label={kit.layerJob}
                      value={draftHere.job ?? ''}
                      autoComplete="off"
                      placeholder={kit.layerJob}
                      onChange={(event) => edit({ job: event.target.value })}
                    />
                    <input
                      className="pyramid-open"
                      aria-label={kit.layerOpen}
                      value={draftHere.open ?? ''}
                      autoComplete="off"
                      placeholder={kit.layerOpenPlaceholder}
                      onChange={(event) => edit({ open: event.target.value })}
                    />
                  </div>
                ) : (
                  <button type="button" className="pyramid-hit" onClick={() => pick(index)}>
                    <span className="pyramid-name">{layer.name}</span>
                    {layer.job ? <span className="pyramid-job">{layer.job}</span> : null}
                    {layer.open ? <span className="pyramid-open">{layer.open}</span> : null}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="pyramid-remove icon-btn"
                aria-label={labelName ? kit.removeLayerNamed(labelName) : kit.removeLayer}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => removeAt(index)}
              >
                <TOOL_MARK.remove aria-hidden />
              </button>
            </li>
          )
        })}
      </ol>
      ) : null}
      <div className="pyramid-actions">
        <button
          type="button"
          className={buttonClass('secondary', 'sm')}
          disabled={atMax}
          aria-describedby={atMax ? 'pyramid-cap' : undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={addLayer}
        >
          {kit.addLayer}
        </button>
      </div>
      {atMax ? (
        <p id="pyramid-cap" className="pyramid-cap">
          {kit.layerMax}
        </p>
      ) : null}
      {saving || note.text ? <SaveStatusLine file="profile.json" saving={saving} note={note} onRetry={retry} /> : null}
    </div>
  )
}
