import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { apiText } from '../../../src/locale/apiCopy.ts'
import { DialogPopup, DialogRoot } from '../ui/Dialog.tsx'
import { Button } from '../ui/Button.tsx'
import { Input } from '../ui/Input.tsx'
import { LlmFormRow } from '../ui/LlmFormRow.tsx'
import { useCopy, getLocale } from '../lib/locale.tsx'
import { llmQuery } from '../lib/query.ts'
import {
  createLlmRemote,
  testLlm,
  updateLlmRemote,
  type LlmPayload,
  type LlmRemoteInput,
} from '../lib/http.ts'

export type LlmRemoteTarget = {
  id: string | null
  name: string
  baseUrl: string
  model: string
  apiKeySet: boolean
}

export function LlmRemoteDialog({
  target,
  open,
  onOpenChange,
  onSaved,
}: {
  target: LlmRemoteTarget | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (next: LlmPayload) => void
}) {
  const copy = useCopy().llm
  const common = useCopy()
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [clearKey, setClearKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [testNote, setTestNote] = useState('')
  const [testOk, setTestOk] = useState<boolean | null>(null)

  const targetId = target?.id ?? null
  const targetName = target?.name ?? ''
  const targetBaseUrl = target?.baseUrl ?? ''
  const targetModel = target?.model ?? ''
  const targetKeySet = target?.apiKeySet ?? false

  useEffect(() => {
    if (!open) {
      setApiKey('')
      return
    }
    setName(targetName)
    setBaseUrl(targetBaseUrl)
    setModel(targetModel)
    setApiKey('')
    setClearKey(false)
    setBusy(false)
    setError('')
    setTestNote('')
    setTestOk(null)
    // 轮询会产生新的连接对象；只有对话框重新打开或目标字段实际变化时才重置草稿。
  }, [open, targetId, targetName, targetBaseUrl, targetModel, targetKeySet])

  if (!open) return null
  const ready = Boolean(name.trim() && baseUrl.trim() && model.trim())
  const title = target?.id ? copy.editRemoteTitle(target.name) : copy.newRemoteTitle

  function noteFrom(err: unknown) {
    return err instanceof Error && err.message ? err.message : apiText(getLocale(), 'operationFailed')
  }

  async function save() {
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      let next: LlmPayload
      if (target?.id) {
        const patch = {
          name,
          baseUrl,
          model,
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          ...(clearKey ? { clearKey: true } : {}),
        }
        next = await updateLlmRemote(target.id, patch)
      } else {
        const input: LlmRemoteInput = {
          name: name.trim(),
          baseUrl: baseUrl.trim(),
          model: model.trim(),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        }
        next = await createLlmRemote(input)
      }
      queryClient.setQueryData(llmQuery.queryKey, next)
      onSaved(next)
      onOpenChange(false)
    } catch (err) {
      setError(noteFrom(err))
    } finally {
      setBusy(false)
    }
  }

  async function check() {
    if (!ready || busy) return
    setBusy(true)
    setError('')
    setTestNote('')
    setTestOk(null)
    try {
      const next = await testLlm({
        ...(target?.id ? { remoteId: target.id } : {}),
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        ...(clearKey ? { clearKey: true } : {}),
      })
      queryClient.setQueryData(llmQuery.queryKey, next)
      setTestNote(next.message)
      setTestOk(next.ok)
    } catch (err) {
      setError(noteFrom(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogRoot open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogPopup
        size="md"
        title={title}
        footer={
          <>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => onOpenChange(false)}>
              {common.cancel}
            </Button>
            <Button variant="secondary" size="sm" disabled={busy || !ready} onClick={() => void check()}>
              {copy.test}
            </Button>
            <Button variant="primary" size="sm" disabled={busy || !ready} onClick={() => void save()}>
              {target?.id ? common.saveAction : copy.saveAndUse}
            </Button>
          </>
        }
      >
        <form
          className="llm-form llm-remote-form"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <LlmFormRow label={copy.remoteName} htmlFor="llm-remote-name">
            <Input
              id="llm-remote-name"
              className="ship-input"
              value={name}
              disabled={busy}
              autoComplete="off"
              maxLength={80}
              placeholder={copy.remoteNamePlaceholder}
              onChange={(event) => setName(event.target.value)}
            />
          </LlmFormRow>
          <LlmFormRow label={copy.endpoint} htmlFor="llm-remote-url">
            <Input
              id="llm-remote-url"
              className="ship-input"
              value={baseUrl}
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
              placeholder="https://api.example.com/v1"
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          </LlmFormRow>
          <LlmFormRow label={copy.modelName} htmlFor="llm-remote-model">
            <Input
              id="llm-remote-model"
              className="ship-input"
              value={model}
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setModel(event.target.value)}
            />
          </LlmFormRow>
          <LlmFormRow label={copy.apiKey} htmlFor="llm-remote-key">
            <Input
              id="llm-remote-key"
              className="ship-input"
              type="password"
              value={apiKey}
              disabled={busy}
              autoComplete="new-password"
              placeholder={target?.apiKeySet ? copy.apiKeyRotatePlaceholder : copy.apiKeyNewPlaceholder}
              onChange={(event) => {
                setApiKey(event.target.value)
                if (event.target.value) setClearKey(false)
              }}
            />
          </LlmFormRow>
          {target?.apiKeySet ? (
            <label className="llm-remote-clear-key">
              <input
                type="checkbox"
                checked={clearKey}
                disabled={busy || Boolean(apiKey)}
                onChange={(event) => setClearKey(event.target.checked)}
              />
              <span>{copy.clearKey}</span>
            </label>
          ) : null}
          <p className="llm-field-hint llm-remote-key-storage">{copy.keyStorage}</p>
          {testNote ? (
            <p className={testOk ? 'llm-test-ok' : 'llm-test-fail'} role="status">
              {copy.testResult(testNote)}
            </p>
          ) : null}
          {error ? (
            <p className="console-banner is-danger" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>
      </DialogPopup>
    </DialogRoot>
  )
}
