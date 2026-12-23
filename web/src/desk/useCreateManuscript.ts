import { useState } from 'react'
import { useNavigate } from 'react-router'
import { deskNavKind, withDocumentTransition, useDeskLeave } from '../components/LeaveDirty.tsx'
import { ApiError, deskClientId, postJson } from '../lib/http.ts'
import { keepKit } from '../lib/queueAttention.ts'
import { markJustCreated } from './justCreated.ts'

function openHref(href: string, search: string): string {
  const url = new URL(keepKit(href, search), 'http://127.0.0.1')
  url.searchParams.delete('stage')
  const query = url.searchParams.toString()
  return `${url.pathname}${query ? `?${query}` : ''}${url.hash}`
}

/** 在稿单里新建后打开稿件。长文选中默认标题，动态直接把焦点放进正文。 */
export function useCreateManuscript(api: string, hrefFor: (id: string) => string, focus: 'title' | 'body' = 'title') {
  const navigate = useNavigate()
  const { confirmOrRun } = useDeskLeave()
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  async function create() {
    if (creating) return
    setCreating(true)
    setCreateError('')
    try {
      await confirmOrRun(async () => {
        const created = await postJson<{ id: string }>(api, { clientId: deskClientId })
        markJustCreated(created.id)
        const href = openHref(hrefFor(created.id), window.location.search)
        withDocumentTransition(
          () => navigate(href, { state: { focus } }),
          deskNavKind(window.location.pathname + window.location.search, href),
        )
      })
    } catch (err) {
      setCreateError(err instanceof ApiError || err instanceof Error ? err.message : '')
    } finally {
      setCreating(false)
    }
  }

  return { create, creating, createError }
}
