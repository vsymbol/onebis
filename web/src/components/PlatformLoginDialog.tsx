import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { useId, useState } from 'react'
import { ChannelMark } from './channelMark.tsx'
import { connectSspai } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { sspaiLoginQuery } from '../lib/query.ts'
import { Button, buttonClass } from '../ui/Button.tsx'
import { DialogPopup, DialogRoot } from '../ui/Dialog.tsx'
import { Input } from '../ui/Input.tsx'
import { notify } from '../ui/Toast.tsx'

const SSPAI_WRITE_URL = 'https://sspai.com/write'

export function PlatformLoginDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const allCopy = useCopy()
  const copy = allCopy.settings.platformLogin
  const queryClient = useQueryClient()
  const formId = useId()
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const login = useMutation({
    mutationFn: connectSspai,
    onSuccess: (state) => {
      queryClient.setQueryData(sspaiLoginQuery.queryKey, state)
      setToken('')
      setError('')
      onOpenChange(false)
      notify(copy.loginSuccess)
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : copy.loginFailed),
  })
  const busy = login.isPending

  function close() {
    if (busy) return
    setToken('')
    setError('')
    onOpenChange(false)
  }

  function submit() {
    const value = token.trim()
    if (!value) {
      setError(copy.tokenRequired)
      return
    }
    setError('')
    login.mutate(value)
  }

  return (
    <DialogRoot
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogPopup
        size="sm"
        title={copy.dialogTitle}
        description={copy.dialogDescription}
        footer={
          <>
            <Button variant="ghost" size="sm" disabled={busy} onClick={close}>
              {allCopy.cancel}
            </Button>
            <Button variant="primary" size="sm" disabled={busy} type="submit" form={formId}>
              {busy ? copy.submitting : copy.submit}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="platform-login-form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="platform-login-provider">
            <ChannelMark channel="sspai" />
            <span>{copy.sspai}</span>
            <a
              className={buttonClass('secondary', 'sm', 'ml-auto')}
              href={SSPAI_WRITE_URL}
              target="_blank"
              rel="noreferrer"
            >
              {copy.openWritePage}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
          <ol className="platform-login-steps">
            <li>
              {copy.consoleStep}
              <code className="platform-login-command">copy(localStorage.getItem('ssToken'))</code>
            </li>
            <li>{copy.pasteStep}</li>
          </ol>
          <label className="platform-login-field">
            <span>{copy.tokenLabel}</span>
            <Input
              type="password"
              value={token}
              disabled={busy}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              placeholder={copy.tokenPlaceholder}
              aria-invalid={error ? true : undefined}
              onChange={(event) => setToken(event.target.value)}
            />
          </label>
          {error ? (
            <p className="platform-login-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </DialogPopup>
    </DialogRoot>
  )
}
