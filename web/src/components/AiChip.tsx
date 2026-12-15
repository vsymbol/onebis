import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { NavLink } from 'react-router'
import { Plug, Puzzle, Sparkles } from 'lucide-react'
import { llmChipBusy, llmChipPhase } from '../../../src/llm/status.ts'
import { useCopy } from '../lib/locale.tsx'
import { llmQuery, skillsQuery } from '../lib/query.ts'
import { cn } from '../ui/cn'

/** 侧栏里的 AI 能力分组：模型、技能、MCP 各占一行，不藏在下拉菜单里。 */
export function AiChip({ collapsed }: { collapsed: boolean }) {
  const copy = useCopy()
  const queryClient = useQueryClient()
  const llm = useQuery(llmQuery)
  const skills = useQuery(skillsQuery)

  useEffect(() => {
    function refresh() {
      void queryClient.invalidateQueries({ queryKey: llmQuery.queryKey })
    }
    window.addEventListener('studio-llm', refresh)
    return () => window.removeEventListener('studio-llm', refresh)
  }, [queryClient])

  const data = llm.data ?? null
  const phase = data
    ? llmChipPhase(data.writingKind, data.endpoint.source, data.phase, Boolean(data.endpoint.baseUrl))
    : 'unloaded'
  const busy = llmChipBusy(phase)
  const phaseLabel = copy.llm.phase[phase]

  const rows = skills.data?.skills ?? []
  const total = rows.length
  const broken = rows.filter((skill) => skill.issues.length > 0).length
  const active = rows.filter((skill) => skill.enabled && skill.issues.length === 0).length
  const dotClass = broken > 0 ? 'is-danger' : active > 0 ? 'is-ready' : 'is-off'

  const items = [
    { to: '/llm', icon: Sparkles, label: copy.llm.title, meta: phaseLabel },
    { to: '/skills', icon: Puzzle, label: copy.skills.chip, meta: null },
    { to: '/mcp', icon: Plug, label: copy.rail.mcp, meta: null },
  ] as const

  return (
    <div className="ai-nav-group flex flex-col gap-0.5" role="group" aria-label={copy.aiGroup}>
      {items.map((item) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end
            title={collapsed ? item.label : undefined}
            className={cn(
              'desk-sidebar-link',
              'ai-nav-link',
              item.to === '/llm' && `is-${phase}`,
              item.to === '/llm' && busy && 'is-busy',
            )}
          >
            <span className="desk-rail-slot">
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="desk-sidebar-link__label" data-label={item.label}>
              <span className="truncate">{item.label}</span>
            </span>
            {item.to === '/skills' && skills.data ? (
              <span className="skill-chip-stat ai-nav-meta" aria-hidden="true">
                <i className={cn('skill-chip-dot', dotClass)} />
                <span>
                  {active}/{total}
                </span>
              </span>
            ) : item.meta ? (
              <span className="ai-nav-meta" aria-hidden="true">
                {item.meta}
              </span>
            ) : null}
          </NavLink>
        )
      })}
    </div>
  )
}
