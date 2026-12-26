import { Popover } from '@base-ui/react/popover'
import { DESK_MARK } from './deskMarks.tsx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiText } from '../../../src/locale/apiCopy.ts'
import { ApiError } from '../lib/http.ts'
import { copyOf } from '../lib/copy/index.ts'
import { savePhase, savePhaseClass, saveStatusTitle, saveToastText } from '../lib/labels.ts'
import { getLocale, useCopy } from '../lib/locale.tsx'
import { playSound } from '../lib/sound.ts'
import { Button } from '../ui/Button.tsx'
import { notify } from '../ui/Toast'
import { RemoteDiff, type RemoteShot } from '../editor/RemoteDiff.tsx'

const SAVE_BUSY_MS = 400
// 成功提示与行内状态同生命周期；提示条停留按 Material snackbar 的 4–10 秒下限，读清字段名再消失。
const SAVE_NOTE_MS = 4000

export type SaveNote = { text: string; error: boolean; token: number }

export async function readJsonOk<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let message = apiText(getLocale(), 'saveFailed')
    try {
      const body = (await r.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      /* 正文不是 JSON 时仍用默认失败句 */
    }
    throw new Error(message)
  }
  return r.json() as Promise<T>
}

export function useSaveStatus(initialSavedAt: number | null = null) {
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(initialSavedAt)
  const [note, setNote] = useState<SaveNote>({ text: '', error: false, token: 0 })
  const depth = useRef(0)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const retryRef = useRef<(() => Promise<unknown>) | null>(null)
  const markSaved = useCallback((at: number | null = Date.now()) => setSavedAt(at), [])

  useEffect(() => {
    if (!note.text || note.error) return
    const timer = window.setTimeout(() => setNote({ text: '', error: false, token: 0 }), SAVE_NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [note])

  const showNote = useCallback((text: string, error = false) => {
    const next = { text, error, token: Date.now() }
    setNote(next)
    const toast = saveToastText(next)
    // 成功提示与行内状态同生命周期；失败仍用默认时长
    if (toast) notify(toast, undefined, next.error ? undefined : SAVE_NOTE_MS)
  }, [])

  const clearNote = useCallback(() => {
    setNote({ text: '', error: false, token: 0 })
  }, [])

  const beginBusy = useCallback((): number => {
    depth.current += 1
    setSaving(true)
    return Date.now()
  }, [])

  const endBusy = useCallback(async (started: number, hold: boolean) => {
    if (hold) {
      const left = SAVE_BUSY_MS - (Date.now() - started)
      if (left > 0) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, left)
        })
      }
    }
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setSaving(false)
  }, [])

  const runSave = useCallback(
    async <T,>(file: string, field: string, work: () => Promise<T>, options: { quiet?: boolean } = {}): Promise<T | null> => {
      const execute = async () => {
        retryRef.current = () => runSave(file, field, work)
        const started = beginBusy()
        if (!options.quiet) clearNote()
        let hold = false
        try {
          const result = await work()
          setSavedAt(Date.now())
          if (!options.quiet) {
            showNote(field)
            hold = true
          }
          return result
        } catch (err) {
          // 409 由页头冲突相位和弹层承接，不再弹一条普通保存失败通知。
          if (!(err instanceof ApiError && err.status === 409)) {
            showNote(err instanceof Error && err.message ? err.message : copyOf(getLocale()).save.failed, true)
          }
          return null
        } finally {
          await endBusy(started, hold)
        }
      }
      const result = queueRef.current.then(execute)
      queueRef.current = result.then(() => undefined)
      return result
    },
    [beginBusy, clearNote, endBusy, showNote],
  )

  const retry = useCallback(() => {
    const again = retryRef.current
    if (again) void again()
  }, [])

  return { saving, savedAt, markSaved, note, showNote, clearNote, beginBusy, endBusy, runSave, retry }
}

function clock(at: number, withSeconds = false): string {
  const date = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  const base = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return withSeconds ? `${base}:${pad(date.getSeconds())}` : base
}

/** 页头常驻保存状态。点击展开上次保存时间和文件位置。 */
export function SaveStatusLine({
  file,
  saving,
  note,
  savedAt = null,
  conflict = false,
  onRetry,
  onSaveNow,
  remote,
  local,
  onLoadRemote,
  onKeepMine,
}: {
  file: string
  saving: boolean
  note: { text: string; error: boolean }
  savedAt?: number | null
  conflict?: boolean
  onRetry?: () => void
  onSaveNow?: () => void
  remote?: RemoteShot | null
  local?: RemoteShot
  onLoadRemote?: () => void
  onKeepMine?: () => void
}) {
  const copy = useCopy()
  const phase = savePhase(saving)
  const [open, setOpen] = useState(false)
  const [showDiff, setShowDiff] = useState(false)
  // 冲突是独立相位：普通失败的重试仍然携带旧修订，先让作者选择载入或保留。
  const failed = note.error && !conflict
  const chip = saving
    ? copy.save.saving
    : failed
      ? copy.save.failed
      : conflict
        ? copy.save.conflict
        : copy.save.saved
  const label = saving
    ? copy.save.savingNow
    : conflict
      ? copy.save.conflict
      : savedAt
        ? copy.save.savedAt(clock(savedAt))
        : copy.save.saved
  const failure = failed && note.text && note.text !== copy.save.failed ? note.text : ''
  const canResolve = Boolean(conflict && remote && local && onLoadRemote && onKeepMine)
  // 保存中 → 已保存的落定只重播一次“盖章”入场；首帧与失败/冲突都不播，避免误导成“存好了”。
  const settled = !saving && !failed && !conflict
  const [settle, setSettle] = useState(0)
  const prevSaving = useRef(saving)
  useEffect(() => {
    if (prevSaving.current && !saving && settled) {
      setSettle((n) => n + 1)
      playSound('settle')
    }
    prevSaving.current = saving
  }, [saving, settled])

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setShowDiff(false)
      }}
    >
      <div className="ship-save-wrap">
        <span className="sr-only" role="status" aria-live="polite">
          {failed ? `${copy.save.failed}${note.text ? ` · ${note.text}` : ''}` : label}
        </span>
        <Popover.Trigger
          render={
            <button
              type="button"
              className={`${savePhaseClass(phase)}${open ? ' is-open' : ''}${failed ? ' is-failed' : ''}${conflict ? ' is-conflict' : ''}`}
              title={saveStatusTitle(phase, file)}
            />
          }
        >
          <span className="ship-save-icon" aria-hidden>
            {failed ? (
              '!'
            ) : phase === 'saving' ? (
              <DESK_MARK.spinner className="ship-save-spin animate-spin motion-reduce:animate-none" />
            ) : settled ? (
              <DESK_MARK.check key={`save-check-${settle}`} className={settle > 0 ? 'ship-save-check is-drawn' : 'ship-save-check'} />
            ) : null}
          </span>
          <span key={`${chip}-${settle}`} className="ship-save-chip">
            {chip}
          </span>
        </Popover.Trigger>
        {failed && onRetry ? (
          <button type="button" className="ship-save-retry" onClick={onRetry}>
            {copy.save.retry}
          </button>
        ) : null}
      </div>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="start" className="overlay-positioner">
          <Popover.Popup className="ship-save-detail" aria-label={copy.save.detailTitle}>
            {failure ? <p className="ship-save-lead">{failure}</p> : null}
            {conflict ? <p className="ship-save-conflict">{copy.sync.updated}</p> : null}
            <p className="ship-save-when">
              <span className="ship-save-caption">{copy.save.lastSaved}</span>
              <span className="ship-save-time">{savedAt ? clock(savedAt, true) : copy.save.notSaved}</span>
            </p>
            <p className="ship-save-path">{file}</p>
            {canResolve ? (
              <div className="ship-save-conflict-actions">
                <Button variant="secondary" onClick={() => setShowDiff((value) => !value)}>
                  {showDiff ? copy.revisions.hideDiff : copy.sync.diff}
                </Button>
                <Button variant="secondary" onClick={() => { onLoadRemote?.(); setOpen(false) }}>
                  {copy.sync.load}
                </Button>
                <Button variant="ghost" onClick={() => { onKeepMine?.(); setOpen(false) }}>
                  {copy.sync.keep}
                </Button>
              </div>
            ) : null}
            {showDiff && remote && local ? (
              <div className="ship-save-diff scroll-fade-y">
                <RemoteDiff remote={remote} local={local} />
              </div>
            ) : null}
            <div className="ship-save-foot">
              <p className="ship-save-note">{copy.save.autoNote}</p>
              <div className="ship-save-actions">
                {onSaveNow && !conflict ? (
                  <Button variant="primary" onClick={() => { setOpen(false); onSaveNow() }}>
                    {copy.save.saveNow}
                  </Button>
                ) : null}
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
