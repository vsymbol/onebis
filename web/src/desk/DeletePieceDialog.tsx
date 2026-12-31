import { useEffect, useState } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { isVideoLine } from '../../../src/core/kindBase.ts'
import type { StudioLine } from '../../../src/core/ship.ts'
import { useDeskLeave } from '../components/LeaveDirty.tsx'
import { deletePiece } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { keepKit, listStageHref, parseListStage } from '../lib/queueAttention.ts'
import { articlesQuery, filmListQuery, outboxListQuery } from '../lib/query.ts'
import { Button } from '../ui/Button.tsx'
import { DialogPopup, DialogRoot } from '../ui/Dialog.tsx'

export type PieceTarget = {
  line: StudioLine
  id: string
  title: string
  api: string
  listPath: string
}

/**
 * 整篇删除前的确认。取消先获得焦点，回车不会直接删掉稿件。
 * 单篇稿件用这一层确认；输入稿名再确认留给影响面更大的操作。
 */
export function DeletePieceDialog({
  piece,
  open,
  onOpenChange,
}: {
  piece: PieceTarget
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const copy = useCopy()
  const navigate = useNavigate()
  const { search } = useLocation()
  const queryClient = useQueryClient()
  const { setDirty } = useDeskLeave()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) setError('')
  }, [open])

  async function confirm() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await deletePiece(piece.api, piece.id)
      dropPiece(queryClient, piece)
      setDirty(false)
      onOpenChange(false)
      navigate(keepKit(listStageHref(piece.listPath, parseListStage(search)), search), { replace: true })
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : copy.deletePiece.failed)
    } finally {
      setPending(false)
    }
  }

  return (
    <DialogRoot
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onOpenChange(false)
      }}
    >
      {open ? (
        <DialogPopup
          alert
          size="sm"
          title={copy.deletePiece.title(piece.title.trim())}
          footer={
            <>
              <Button variant="bare" size="sm" autoFocus disabled={pending} onClick={() => onOpenChange(false)}>
                {copy.cancel}
              </Button>
              <Button variant="bareDanger" size="sm" disabled={pending} aria-busy={pending} onClick={() => void confirm()}>
                {pending ? copy.deletePiece.pending : copy.deletePiece.action}
              </Button>
            </>
          }
        >
          <p className="m-0 text-sm text-ink">{copy.deletePiece.body}</p>
          {error ? (
            <p className="m-0 mt-3 text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </DialogPopup>
      ) : null}
    </DialogRoot>
  )
}

function dropPiece(queryClient: QueryClient, piece: PieceTarget): void {
  const without = <T extends { id: string }>(current: T[] | undefined) => current?.filter((row) => row.id !== piece.id) ?? []
  void queryClient.invalidateQueries({ queryKey: ['queue'] })
  void queryClient.invalidateQueries({ queryKey: ['templates', piece.line] })
  if (piece.line === 'wechat') {
    queryClient.setQueryData(articlesQuery.queryKey, (current) =>
      current ? { ...current, items: without(current.items) } : current,
    )
    queryClient.removeQueries({ queryKey: ['article', piece.id] })
    return
  }
  if (isVideoLine(piece.line)) {
    queryClient.setQueryData(filmListQuery<{ id: string }>(piece.api).queryKey, (current) =>
      current ? { ...current, items: without(current.items) } : current,
    )
    queryClient.removeQueries({ queryKey: ['film', piece.api, piece.id] })
    return
  }
  queryClient.setQueryData(outboxListQuery<{ id: string }>(piece.api).queryKey, (current) =>
    current ? { ...current, items: without(current.items) } : current,
  )
  queryClient.removeQueries({ queryKey: ['outbox', piece.api, piece.id] })
}
