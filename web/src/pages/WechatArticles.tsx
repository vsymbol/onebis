import { useMemo, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useParams } from 'react-router'
import type { Stage } from '../../../src/core/status.ts'
import { ApiError, setArticleStage, type ArticleDetail, type ArticleDoc, type ArticlePatch } from '../lib/http.ts'
import { syncArticleAfterPatch } from '../lib/articleCache.ts'
import { articleQuery, articlesQuery, queryClient } from '../lib/query.ts'
import { registerDeskRoute } from '../lib/deskRouteTarget.ts'
import { usePatchArticleMutation } from '../lib/mutations.ts'
import { useCopy } from '../lib/locale.tsx'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { matchesListStage, parseListStage, wechatArticleHref, firstWorkRow } from '../lib/queueAttention.ts'
import { WechatEditor } from '../editor/WechatEditor.tsx'
import { DeskList } from '../desk/DeskList.tsx'
import { useChannelDesk } from '../desk/useChannelDesk.tsx'
import { DeskMiddlePane, DeskPageFrame } from '../desk/DeskPage.tsx'
import { useDeskPreview } from '../desk/useDeskPreview.ts'
import { useDeskListNav, useOpenFirstRow } from '../desk/useDeskListNav.ts'
import { useCreateManuscript } from '../desk/useCreateManuscript.ts'
import { DeskEmptyCreate } from '../desk/DeskEmptyCreate.tsx'

// 从其它栏目点回公众号时，先把列表和第一篇正文取好，过渡直接落到编辑态。
registerDeskRoute('/wechat', async (href) => {
  const url = new URL(href, window.location.origin)
  if (url.pathname !== '/wechat') return null
  const { items } = await queryClient.ensureQueryData(articlesQuery)
  const first = firstWorkRow(items, parseListStage(url.search))
  if (!first) return null
  await queryClient.ensureQueryData(articleQuery(first.id))
  return `/wechat/articles/${first.id}${url.search}${url.hash}`
})

export function WechatArticles() {
  const copy = useCopy()
  const { id } = useParams()
  const { search } = useLocation()
  const stageFilter = parseListStage(search)
  const queryClient = useQueryClient()
  const patchArticleMutation = usePatchArticleMutation()
  const list = useQuery(articlesQuery)
  const opened = useQuery({ ...articleQuery(id ?? ''), enabled: Boolean(id) })
  const preview = useDeskPreview('wechat')
  const rows = list.data?.items ?? null
  const readErrors = list.data?.readErrors ?? []
  const listError = list.isError
  const docFailed = Boolean(id) && (opened.isError || opened.failureCount > 0)
  const openedStatus = opened.error instanceof ApiError ? opened.error.status : null
  // 404 是稿件不在，其他取数错误给可重试的错误态；两者都不能再回到加载骨架。
  const docMissing = docFailed && openedStatus === 404
  const docError = docFailed && !docMissing
  const docUnavailable = docMissing || docError
  // 换稿时 keepPreviousData 还留着上一篇：先保活旧稿并锁住，新正文到了再切换，
  // 中间不卸载编辑区也不闪骨架。地址里没有稿件的筛选（如空阶段）不保活。
  const doc = !id || docUnavailable ? null : (opened.data ?? null)

  const hrefFor = (articleId: string) => wechatArticleHref(articleId, { stage: stageFilter })
  const created = useCreateManuscript('/api/articles', (articleId) => wechatArticleHref(articleId))
  useOpenFirstRow({ rows, id, stageFilter, href: (row) => hrefFor(row.id) })
  useDeskListNav({ rows: rows ?? [], id, stageFilter, href: (row) => hrefFor(row.id) })

  async function onPatch(patch: ArticlePatch): Promise<ArticleDoc> {
    if (!id) throw new Error('No manuscript is open')
    return patchArticleMutation.mutateAsync({ id, patch })
  }

  async function onStage(stage: Stage, expectedRevision: string): Promise<ArticleDoc> {
    if (!id) throw new Error('No manuscript is open')
    const next = await setArticleStage(id, stage, expectedRevision)
    await syncArticleAfterPatch(queryClient, next)
    return next
  }

  async function onReload(): Promise<ArticleDetail | null> {
    if (!id) return null
    const next = await opened.refetch()
    return next.data?.id === id ? next.data : null
  }

  const showing = Boolean(doc)
  const visible = useMemo(
    () => rows?.filter((row) => matchesListStage(row.stage, stageFilter)) ?? [],
    [rows, stageFilter],
  )
  const emptyVisible = rows !== null && visible.length === 0
  const opening =
    !listError && !docUnavailable && !showing && !emptyVisible && (Boolean(id) || rows === null || visible.length > 0)
  const busy = Boolean(id) && doc?.id !== id
  // 整个列表都空时才写标题；只有当前阶段为空时，左栏和中栏都不再重复这句。
  const emptyTitle = rows?.length ? undefined : copy.wechat.emptyList

  const frame = useChannelDesk({
    line: 'wechat',
    onCreate: () => void created.create(),
    creating: created.creating,
    createError: created.createError,
  })

  const renderList = (outline?: ReactNode) => (
    <DeskList
      rows={rows}
      id={id}
      stageFilter={stageFilter}
      filterPath="/wechat"
      label={copy.wechat.articles}
      href={(row) => hrefFor(row.id)}
      error={listError}
      readErrors={readErrors}
      onRetry={() => void list.refetch()}
      onPrefetch={(articleId) =>
        queryClient.ensureQueryData({ ...articleQuery(articleId), revalidateIfStale: false }).catch(() => undefined)
      }
      outline={outline}
    />
  )

  const panes = (body: ReactNode, pendingPreview = false) => (
    <DeskPageFrame
      frame={frame}
      list={renderList()}
      previewOpen={preview.open}
      onTogglePreview={preview.toggle}
      pending={pendingPreview}
    >
      {body}
    </DeskPageFrame>
  )

  const noDocPane = (body: ReactNode) => (
    <DeskMiddlePane label={copy.wechat.articles} previewOpen={preview.open} onTogglePreview={preview.toggle}>
      {body}
    </DeskMiddlePane>
  )

  // 无稿的几种状态共用同一棵三栏：换状态时只换中栏内容，左栏和预取不重建。
  // 分开渲染会让左栏重新挂载、重新预取正文，失败后把状态推回加载，形成取数循环。
  const noDocPending = docMissing || docError || listError || opening
  const middle = showing
    ? null
    : docMissing
      ? noDocPane(<p>{copy.wechat.missing}</p>)
      : docError
        ? noDocPane(<PageError onRetry={() => void opened.refetch()} />)
        : listError
          ? noDocPane(<PageError onRetry={() => void list.refetch()} />)
          : opening
            ? noDocPane(<PageLoading />)
            : noDocPane(
                <DeskEmptyCreate
                  title={emptyTitle}
                  onCreate={() => void created.create()}
                  creating={created.creating}
                  createError={created.createError}
                />,
              )

  if (showing && doc) {
    return (
      <WechatEditor
        key={doc.id}
        article={doc}
        busy={busy}
        previewOpen={preview.open}
        onTogglePreview={preview.toggle}
        onPatch={onPatch}
        onStage={onStage}
        onReload={onReload}
        renderList={renderList}
        frame={frame}
      />
    )
  }
  return middle ? panes(middle, noDocPending) : null
}
