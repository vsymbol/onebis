import { startTransition, useEffect, useEffectEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { isOverlayBlur, useDeskLeave } from '../components/LeaveDirty.tsx'
import { isTypingTarget, listKeyDirection, nextListId } from '../lib/listKeys.ts'
import { firstWorkRow, keepKit, matchesListStage } from '../lib/queueAttention.ts'
import type { Stage } from '../../../src/core/status.ts'

/** 列表项带 id、标题、阶段和最近修改时间。排序、筛选和导航都由统一基建处理。 */
export type DeskRow = { id: string; title: string; stage: Stage; updatedAt: string }

/**
 * J/K 与上下键切换稿件。只在列表有可见项、焦点不在输入框时生效，
 * 有未保存改动时仍走页内确认。
 */
export function useDeskListNav<T extends DeskRow>({
  rows,
  id,
  href,
  stageFilter = '',
}: {
  rows: readonly T[]
  id?: string
  href: (row: T) => string
  stageFilter?: Stage | ''
}): void {
  const { goOrConfirm } = useDeskLeave()
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (isOverlayBlur()) return
    if (isTypingTarget(event.target)) return
    const direction = listKeyDirection(event.key)
    if (!direction) return
    const visible = rows.filter((row) => matchesListStage(row.stage, stageFilter))
    const next = nextListId(
      visible.map((row) => row.id),
      id,
      direction,
    )
    if (!next || next === id) return
    const target = visible.find((row) => row.id === next)
    if (!target) return
    event.preventDefault()
    goOrConfirm(keepKit(href(target), window.location.search))
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      onKey(event)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

/**
 * 打开某条产线时默认进入起草稿，没有起草稿则进审校稿。
 * 打开中链接带上阶段和状态筛选时由调用方自己决定，不在这里覆盖。
 */
export function useOpenFirstRow<T extends DeskRow>({
  rows,
  id,
  href,
  stageFilter = '',
}: {
  rows: readonly T[] | null
  id?: string
  href: (row: T) => string
  stageFilter?: Stage | ''
}): void {
  const navigate = useNavigate()
  const { search } = useLocation()
  const openFirst = useEffectEvent((list: readonly T[]) => {
    const first = firstWorkRow(
      list.filter((row) => matchesListStage(row.stage, stageFilter)),
      stageFilter,
    )
    if (!first) return
    // 筛选项和滑块先按即时更新提交，自动打开第一篇的取数和大编辑区渲染放到过渡里，
    // 避免它和筛选挤在同一个任务里挡住交互反馈。
    startTransition(() => {
      navigate(keepKit(href(first), search), { replace: true })
    })
  })

  // 筛选变了也要重新挑一次：列表数据没变但可见项换了，
  // 只盯 id/rows 会停在空档，中栏一直等一篇永远不会被打开的稿。
  useEffect(() => {
    if (id || !rows?.length) return
    openFirst(rows)
  }, [id, rows, stageFilter])
}
