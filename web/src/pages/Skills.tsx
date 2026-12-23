import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Tabs } from '@base-ui/react/tabs'
import { useState } from 'react'
import { LINE_OUTLETS, type StudioLine } from '../../../src/core/ship.ts'
import type { SkillCheck, SkillDoc } from '../../../src/core/skills.ts'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { CapabilityRail, type CapabilityRailItem } from '../components/CapabilityRail.tsx'
import { ListGrip } from '../components/ListGrip.tsx'
import { Markdown } from '../components/MdRead.tsx'
import { cn } from '../ui/cn'
import { linkSkillAgent, toggleSkill, type SkillAgentId } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { skillFileQuery, skillsQuery } from '../lib/query.ts'
import { Button } from '../ui/Button.tsx'
import { Check, Puzzle, X } from 'lucide-react'
import { notify } from '../ui/Toast.tsx'

type FilterKind = 'all' | 'active' | 'disabled' | 'broken'
type DetailTab = 'overview' | 'doc' | 'files' | 'history'

const STUDIO_LINES = Object.keys(LINE_OUTLETS) as StudioLine[]

function skillStatusKind(skill: SkillDoc): 'active' | 'disabled' | 'broken' {
  if (skill.issues.length > 0) return 'broken'
  return skill.enabled ? 'active' : 'disabled'
}

function fileRoleKey(rel: string): 'entry' | 'changelog' | 'voice' | 'reference' | 'template' | 'other' {
  if (rel === 'SKILL.md') return 'entry'
  if (rel === 'CHANGELOG.md') return 'changelog'
  if (rel === 'references/guide.md') return 'voice'
  if (rel.startsWith('references/')) return 'reference'
  if (rel.startsWith('assets/')) return 'template'
  return 'other'
}

function defaultPreviewFile(files: string[]): string {
  if (files.includes('references/guide.md')) return 'references/guide.md'
  return files[0] ?? ''
}

export function SkillsPage() {
  const copy = useCopy()
  const queryClient = useQueryClient()
  const skills = useQuery(skillsQuery)

  const [selectedDir, setSelectedDir] = useState<string>('')
  const [tab, setTab] = useState<DetailTab>('overview')
  const [previewPath, setPreviewPath] = useState<string>('')

  const toggleMut = useMutation({
    mutationFn: ({ dir, enabled }: { dir: string; enabled: boolean }) => toggleSkill(dir, enabled),
    onSuccess: (next) => {
      queryClient.setQueryData(skillsQuery.queryKey, next)
      void queryClient.invalidateQueries({ queryKey: ['platform-kit'] })
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : copy.skills.status.broken)
    },
  })

  const linkMut = useMutation({
    mutationFn: ({ dir, agent, linked }: { dir: string; agent: SkillAgentId; linked: boolean }) =>
      linkSkillAgent(dir, agent, linked),
    onSuccess: (next) => {
      queryClient.setQueryData(skillsQuery.queryKey, next)
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : copy.skills.status.broken)
    },
  })

  const list = skills.data?.skills ?? []
  const totalLines = skills.data?.totalLines ?? STUDIO_LINES.length
  const coveredLines = skills.data?.coveredLines ?? []

  const counts = {
    all: list.length,
    active: list.filter((s) => skillStatusKind(s) === 'active').length,
    disabled: list.filter((s) => skillStatusKind(s) === 'disabled').length,
    broken: list.filter((s) => skillStatusKind(s) === 'broken').length,
  }

  const railItems: CapabilityRailItem<FilterKind>[] = list.map((skill) => {
    const state = skillStatusKind(skill)
    const linkedCount = skill.agents.filter((agent) => agent.status === 'linked').length
    const scopeText = skill.paths.length > 0 ? skill.paths.join(', ') : '*'
    return {
      id: skill.dir,
      name: skill.name,
      description: skill.description || copy.skills.status.broken,
      tag: scopeText,
      meta: `${skill.hasVoiceGuide ? `${copy.skills.voiceShort} · ` : ''}${
        state === 'broken'
          ? copy.skills.cardIssues(skill.issues.length)
          : linkedCount > 0
            ? copy.skills.cardAgentsLinked(linkedCount)
            : copy.skills.cardAgentsOpen
      }`,
      group: state,
      searchText: `${skill.dir} ${skill.paths.join(' ')}`,
      className: state === 'disabled' ? 'is-disabled' : state === 'broken' ? 'is-broken' : undefined,
      leading: <i className={cn('skills-dot', `is-${state}`)} aria-hidden="true" />,
      headingAccessory: skill.version ? <span className="skills-item__ver">v{skill.version}</span> : null,
      trailing: (
        <button
          type="button"
          role="switch"
          className={cn('toggle-switch skills-switch', state === 'active' && 'is-on')}
          aria-checked={state === 'active'}
          aria-label={copy.skills.toggleAria(skill.name)}
          disabled={state === 'broken' || toggleMut.isPending}
          onClick={() => toggleMut.mutate({ dir: skill.dir, enabled: !skill.enabled })}
        >
          <span className="toggle-switch__thumb" aria-hidden="true" />
        </button>
      ),
    }
  })
  const skillFilters: { id: FilterKind; label: string; count: number }[] = (
    ['all', 'active', 'disabled', 'broken'] as const
  ).map((kind) => ({
    id: kind,
    label: copy.skills.filters[kind],
    count: counts[kind],
  }))

  const selected = list.find((item) => item.dir === selectedDir) ?? list[0]

  const activeFilePath =
    selected && selected.files.includes(previewPath)
      ? previewPath
      : selected
        ? defaultPreviewFile(selected.files)
        : ''

  const filePreview = useQuery({
    ...skillFileQuery(selected?.dir ?? '', activeFilePath),
    enabled: Boolean(selected && tab === 'files' && activeFilePath),
  })

  if (skills.isPending) return <PageLoading />
  if (skills.isError) return <PageError onRetry={() => void skills.refetch()} />

  const rail = (
    <CapabilityRail
      title={copy.skills.title}
      headingLevel={1}
      ariaLabel={copy.skills.title}
      action={
        <Button
          variant="ghost"
          size="sm"
          disabled={skills.isFetching}
          onClick={() => void skills.refetch()}
        >
          {skills.isFetching ? copy.skills.refreshing : copy.skills.refresh}
        </Button>
      }
      items={railItems}
      filters={skillFilters}
      allFilter="all"
      selectedId={selected?.dir ?? null}
      onSelect={setSelectedDir}
      filterLabel={copy.skills.filterLabel}
      filterPlaceholder={copy.skills.filterRailPlaceholder}
      searchLabel={copy.skills.searchRail}
      emptyLabel={copy.skills.listEmpty}
      noResultsLabel={copy.skills.filterEmpty}
      clearLabel={copy.skills.clearFilter}
      clearSearchLabel={copy.skills.clearSearch}
      resultsLabel={copy.skills.searchResults}
      overview={
        <section className="skills-inventory" aria-label={copy.skills.inventoryAria}>
          <div className="skills-inventory__top">
            <p className="skills-inventory__metric">
              <strong className="skills-inventory__num">{counts.active}</strong>
              <span className="skills-inventory__total">{copy.skills.inventoryTotal(counts.all)}</span>
            </p>
            <span className={cn('skills-status-sign', counts.broken > 0 ? 'is-broken' : 'is-active')}>
              <i className={cn('skills-dot', counts.broken > 0 ? 'is-broken' : 'is-active')} aria-hidden="true" />
              <span>{counts.broken > 0 ? copy.skills.pulseBroken(counts.broken) : copy.skills.pulseOk}</span>
            </span>
          </div>
          <div className="skills-health" role="presentation">
            {list.map((skill) => {
              const state = skillStatusKind(skill)
              return (
                <span
                  key={skill.dir}
                  className={cn('skills-health__seg', `is-${state}`)}
                  title={`${skill.name}：${copy.skills.status[state]}`}
                />
              )
            })}
          </div>
          <div className="skills-inventory__sub">
            <span>{copy.skills.lineCoverage(coveredLines.length, totalLines)}</span>
            <span>{copy.skills.pulseDisabled(counts.disabled)}</span>
          </div>
        </section>
      }
    />
  )

  if (!selected) {
    return (
      <div className="desk-col skills-page">
        <div className="skills-desk">
          {rail}
          <ListGrip />
          <section className="pane-doc skills-doc skills-doc-empty" aria-label={copy.skills.title}>
            <div className="skills-empty-card">
              <Puzzle className="skills-empty-icon" />
              <p className="muted">{copy.skills.empty}</p>
            </div>
          </section>
        </div>
      </div>
    )
  }

  const selectedStatus = skillStatusKind(selected)
  const isBroken = selectedStatus === 'broken'
  const isActive = selectedStatus === 'active'
  const updatedDay = selected.updatedAt.slice(0, 10)
  const failedChecksCount = selected.checks.filter((check) => !check.ok).length
  const selectedScope = selected.paths.length > 0 ? selected.paths.join(', ') : '*'
  const linkedAgentsCount = selected.agents.filter((agent) => agent.status === 'linked').length
  const firstLinkableAgent = selected.agents.find((agent) => agent.status === 'available')

  const renderCheckDetail = (check: SkillCheck) => {
    if (check.ok) {
      if (check.id === 'links') return copy.skills.checkLinksOk(check.detail)
      return check.detail
    }
    if (check.id === 'frontmatter') {
      const issue = selected.issues.find(
        (i) =>
          i.code === 'missing-frontmatter' ||
          i.code === 'missing-name' ||
          i.code === 'missing-description' ||
          i.code === 'missing-version',
      )
      return issue ? copy.skills.issueLabel[issue.code] : copy.skills.status.broken
    }
    if (check.id === 'dirname') return copy.skills.issueLabel['name-mismatch']
    if (check.id === 'links') {
      const issue = selected.issues.find((i) => i.code === 'broken-link')
      return issue ? copy.skills.issueLabel[issue.code] : copy.skills.status.broken
    }
    const issue = selected.issues.find((i) => i.code === 'missing-changelog' || i.code === 'changelog-version-missing')
    return issue ? copy.skills.issueLabel[issue.code] : copy.skills.status.broken
  }

  return (
    <div className="desk-col skills-page">
      <div className="skills-desk">
        {rail}
        <ListGrip />

        <Tabs.Root
          value={tab}
          onValueChange={(next) => setTab(next as DetailTab)}
          render={<section className="pane-doc skills-doc" aria-label={selected.name} />}
        >
          <div className="skills-doc-bar">
            <Tabs.List className="seg seg--dense skills-tabs" aria-label={copy.skills.tabsLabel} activateOnFocus>
              {(
                [
                  { id: 'overview', label: copy.skills.tabs.overview },
                  { id: 'doc', label: copy.skills.tabs.doc },
                  { id: 'files', label: `${copy.skills.tabs.files} (${selected.files.length})` },
                  { id: 'history', label: copy.skills.tabs.history },
                ] as const
              ).map((item) => (
                <Tabs.Tab key={item.id} value={item.id} className="seg__item">
                  {item.label}
                </Tabs.Tab>
              ))}
            </Tabs.List>

            <div className="skills-doc-actions">
              {isActive ? (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={toggleMut.isPending}
                  onClick={() => toggleMut.mutate({ dir: selected.dir, enabled: false })}
                >
                  {copy.skills.disableAction}
                </Button>
              ) : null}
              {isBroken ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={skills.isFetching}
                  onClick={() => void skills.refetch()}
                >
                  {skills.isFetching ? copy.skills.refreshing : copy.skills.refresh}
                </Button>
              ) : !selected.enabled ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={toggleMut.isPending}
                  onClick={() => toggleMut.mutate({ dir: selected.dir, enabled: true })}
                >
                  {copy.skills.enableAction}
                </Button>
              ) : firstLinkableAgent ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={linkMut.isPending}
                  onClick={() =>
                    linkMut.mutate({ dir: selected.dir, agent: firstLinkableAgent.id, linked: true })
                  }
                >
                  {copy.skills.linkAgentAction(firstLinkableAgent.label)}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={skills.isFetching}
                  onClick={() => void skills.refetch()}
                >
                  {skills.isFetching ? copy.skills.refreshing : copy.skills.refresh}
                </Button>
              )}
            </div>
          </div>

          <Tabs.Panel value={tab} className="skills-doc-scroll scroll-fade-y">
            <div className="skills-sheet">
              <header className="skills-hero">
                <div className="skills-hero__top">
                  <h2 className="skills-hero__title">{selected.name}</h2>
                  {selected.version ? <code className="skills-code-tag">v{selected.version}</code> : null}
                  <span className={cn('skills-status-sign', `is-${selectedStatus}`)}>
                    <i className={cn('skills-dot', `is-${selectedStatus}`)} aria-hidden="true" />
                    <span>{copy.skills.status[selectedStatus]}</span>
                  </span>
                  {selected.hasVoiceGuide ? (
                    <span className="skills-tag is-ai">{copy.skills.voiceTag}</span>
                  ) : null}
                </div>
                {selected.description ? <p className="skills-hero__desc">{selected.description}</p> : null}
              </header>

              {tab === 'overview' ? (
                <div className="skills-sections">
                  {isBroken ? (
                    <div className="skills-banner is-danger" role="status">
                      <p className="skills-banner__title">{copy.skills.brokenBannerTitle(selected.issues.length)}</p>
                      <p className="skills-banner__hint">{copy.skills.brokenBannerHint}</p>
                      <ul className="skills-banner__list">
                        {selected.issues.map((issue, idx) => (
                          <li key={`${issue.code}-${idx}`}>
                            <code>{issue.code}</code>
                            <span>{copy.skills.issueLabel[issue.code]}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : !selected.enabled ? (
                    <div className="skills-banner is-paused" role="status">
                      <div className="skills-banner__body">
                        <p className="skills-banner__title">{copy.skills.disabledBannerTitle}</p>
                        <p className="skills-banner__hint">{copy.skills.disabledBannerHint}</p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={toggleMut.isPending}
                        onClick={() => toggleMut.mutate({ dir: selected.dir, enabled: true })}
                      >
                        {copy.skills.enableNow}
                      </Button>
                    </div>
                  ) : null}

                  <section className="skills-block">
                    <div className="skills-block__head">
                      <h3 className="skills-block__title">
                        {copy.skills.insideOnebisTitle(selectedScope)}
                      </h3>
                      <span className="skills-block__sub">{copy.skills.updatedAt(updatedDay)}</span>
                    </div>

                    <div className="skills-cap-grid">
                      <div className="skills-cap-card">
                        <div className="skills-cap-card__top">
                          <span>{copy.skills.capGateLabel}</span>
                          <span className={cn('skills-tag', isActive && 'is-ok')}>
                            {isActive ? copy.skills.capGateTagOn : copy.skills.capGateTagOff}
                          </span>
                        </div>
                        <p className="skills-cap-card__sub">
                          {copy.skills.capGateSub(selected.coveredLines.length)}
                        </p>
                      </div>
                      <div className="skills-cap-card">
                        <div className="skills-cap-card__top">
                          <span>{copy.skills.capVoiceLabel}</span>
                          <span
                            className={cn(
                              'skills-tag',
                              selected.hasVoiceGuide && isActive && 'is-ai',
                            )}
                          >
                            {!selected.hasVoiceGuide
                              ? copy.skills.capVoiceTagMissing
                              : isActive
                                ? copy.skills.capVoiceTagOn
                                : copy.skills.capVoiceTagOff}
                          </span>
                        </div>
                        <p className="skills-cap-card__sub">
                          {selected.hasVoiceGuide
                            ? copy.skills.capVoiceSubOn
                            : copy.skills.capVoiceSubOff}
                        </p>
                      </div>
                      <div className="skills-cap-card">
                        <div className="skills-cap-card__top">
                          <span>{copy.skills.capTemplatesLabel}</span>
                          <span className="skills-tag is-mono">
                            {copy.skills.capTemplatesTag(selected.templateFiles.length)}
                          </span>
                        </div>
                        <p className="skills-cap-card__sub">
                          {selected.templateFiles.length > 0
                            ? copy.skills.capTemplatesSubOn
                            : copy.skills.capTemplatesSubOff}
                        </p>
                      </div>
                    </div>

                    <div className="skills-lines-box">
                      <span className="skills-lines-box__title">{copy.skills.linesPreviewTitle(STUDIO_LINES.length)}</span>
                      <div className="skills-lines-tags">
                        {STUDIO_LINES.map((line) => {
                          const hit = selected.coveredLines.includes(line)
                          return (
                            <span
                              key={line}
                              className={cn('skills-line-chip', hit && 'is-hit')}
                            >
                              {hit ? <i className="skills-line-chip__dot" aria-hidden="true" /> : null}
                              <span>{copy.rail[line]}</span>
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  </section>

                  <section className="skills-block">
                    <div className="skills-block__head">
                      <div>
                        <h3 className="skills-block__title">{copy.skills.externalAgentsTitle}</h3>
                        <p className="skills-block__sub">{copy.skills.externalAgentsHint(selected.dir)}</p>
                      </div>
                      <span
                        className={cn(
                          'skills-status-sign',
                          linkedAgentsCount > 0 ? 'is-active' : 'is-disabled',
                        )}
                      >
                        <i
                          className={cn('skills-dot', linkedAgentsCount > 0 ? 'is-active' : 'is-disabled')}
                          aria-hidden="true"
                        />
                        <span>{copy.skills.agentsLinkedTag(linkedAgentsCount, selected.agents.length)}</span>
                      </span>
                    </div>

                    <div className="skills-agent-grid">
                      {selected.agents.map((agent) => {
                        const isLinked = agent.status === 'linked'
                        const isOccupied = agent.status === 'occupied'
                        return (
                          <div key={agent.id} className={cn('skills-agent-card', isLinked && 'is-linked')}>
                            <div className="skills-agent-card__top">
                              <strong className="skills-agent-card__name">{agent.label}</strong>
                              <span className={cn('skills-status-sign', isLinked ? 'is-active' : 'is-disabled')}>
                                <i
                                  className={cn('skills-dot', isLinked ? 'is-active' : 'is-disabled')}
                                  aria-hidden="true"
                                />
                                <span>{isLinked ? copy.skills.agentLinked : copy.skills.agentUnlinked}</span>
                              </span>
                            </div>
                            <code className="skills-agent-card__path" title={agent.displayPath}>
                              {agent.displayPath}
                            </code>
                            <div className="skills-agent-card__foot">
                              {isLinked ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={linkMut.isPending}
                                  onClick={() =>
                                    linkMut.mutate({ dir: selected.dir, agent: agent.id, linked: false })
                                  }
                                >
                                  {copy.skills.unlinkAction}
                                </Button>
                              ) : isOccupied ? (
                                <Button variant="secondary" size="sm" disabled>
                                  {copy.skills.agentOccupied}
                                </Button>
                              ) : isBroken ? (
                                <Button variant="secondary" size="sm" disabled>
                                  {copy.skills.agentNeedsRepair}
                                </Button>
                              ) : (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={linkMut.isPending}
                                  onClick={() =>
                                    linkMut.mutate({ dir: selected.dir, agent: agent.id, linked: true })
                                  }
                                >
                                  {copy.skills.linkAction}
                                </Button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </section>

                  <section className="skills-block">
                    <div className="skills-block__head">
                      <h3 className="skills-block__title">{copy.skills.checksTitle}</h3>
                      <div className="skills-block__actions">
                        <span className={cn('skills-status-sign', failedChecksCount > 0 ? 'is-broken' : 'is-active')}>
                          <i className={cn('skills-dot', failedChecksCount > 0 ? 'is-broken' : 'is-active')} aria-hidden="true" />
                          <span>
                            {failedChecksCount > 0
                              ? copy.skills.checksSummaryFail(failedChecksCount)
                              : copy.skills.checksSummaryOk}
                          </span>
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={skills.isFetching}
                          onClick={() => void skills.refetch()}
                        >
                          {skills.isFetching ? copy.skills.refreshing : copy.skills.recheckAction}
                        </Button>
                      </div>
                    </div>

                    <div className="skills-check-grid">
                      {selected.checks.map((check) => (
                        <div key={check.id} className="skills-check-card">
                          <div className="skills-check-card__top">
                            <span>{copy.skills.checkNames[check.id]}</span>
                            <span className={cn('skills-check-sign', check.ok ? 'is-ok' : 'is-err')}>
                              {check.ok ? (
                                <Check className="size-4" aria-hidden />
                              ) : (
                                <X className="size-4" aria-hidden />
                              )}
                              <span className="sr-only">
                                {check.ok ? copy.skills.checkPass : copy.skills.checkFail}
                              </span>
                            </span>
                          </div>
                          <span className="skills-check-card__msg">{renderCheckDetail(check)}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              ) : null}

              {tab === 'doc' ? (
                <div className="skills-sections">
                  <p className="skills-doc-meta">
                    {copy.skills.docMeta(selected.dir, updatedDay, selected.compatibility)}
                  </p>
                  {selected.hasVoiceGuide ? <p className="skills-voice-note">{copy.skills.voiceNote}</p> : null}
                  {selected.body ? (
                    <div className="md skills-md">
                      <Markdown text={selected.body} />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {tab === 'files' ? (
                <div className="skills-sections">
                  <ul className="skills-file-list">
                    {selected.files.map((file) => {
                      const role = fileRoleKey(file)
                      const isPicked = file === activeFilePath
                      return (
                        <li key={file} className="skills-file-row">
                          <button
                            type="button"
                            className={cn('skills-file-btn', isPicked && 'is-active')}
                            aria-pressed={isPicked}
                            onClick={() => setPreviewPath(file)}
                          >
                            <code className="skills-file-path">{file}</code>
                            <span className="skills-file-role">{copy.skills.fileRoles[role]}</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>

                  {activeFilePath ? (
                    <section className="skills-file-preview" aria-label={activeFilePath}>
                      <header className="skills-file-preview__head">
                        <code>{activeFilePath}</code>
                        <span>{copy.skills.fileRoles[fileRoleKey(activeFilePath)]}</span>
                      </header>
                      {filePreview.isPending ? (
                        <p className="skills-file-preview__hint muted">{copy.skills.refreshing}</p>
                      ) : filePreview.data?.truncated ? (
                        <p className="skills-file-preview__hint muted">{copy.skills.fileTooLarge}</p>
                      ) : filePreview.data ? (
                        activeFilePath.endsWith('.md') ? (
                          <div className="md skills-file-preview__body">
                            <Markdown text={filePreview.data.text} />
                          </div>
                        ) : (
                          <pre className="skills-file-raw">
                            <code>{filePreview.data.text}</code>
                          </pre>
                        )
                      ) : (
                        <p className="skills-file-preview__hint muted">{copy.skills.filePreviewHint}</p>
                      )}
                    </section>
                  ) : null}
                </div>
              ) : null}

              {tab === 'history' ? (
                <div className="skills-sections">
                  {selected.changelog.length === 0 ? (
                    <p className="muted">{copy.skills.changelogEmpty}</p>
                  ) : (
                    <ol className="skills-changelog">
                      {selected.changelog.map((entry, idx) => (
                        <li key={`${entry.version}-${entry.date}-${idx}`} className="skills-changelog__item">
                          <div className="skills-changelog__head">
                            <strong>v{entry.version}</strong>
                            {entry.date ? <span className="muted">{entry.date}</span> : null}
                          </div>
                          {entry.notes.length > 0 ? (
                            <div className="md skills-changelog__notes">
                              <Markdown text={entry.notes.map((note) => `- ${note}`).join('\n')} />
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ) : null}
            </div>
          </Tabs.Panel>
        </Tabs.Root>
      </div>
    </div>
  )
}
