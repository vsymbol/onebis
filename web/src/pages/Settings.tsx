import { useId, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderOpen, Info, TriangleAlert } from 'lucide-react'
import {
  setColorSchemePreference,
  useColorSchemePreference,
  type ColorSchemePreference,
} from '../lib/colorScheme.ts'
import { saveSettings, disconnectSspai, type SettingsPayload } from '../lib/http.ts'
import { useCopy, useLocale, type LocalePreference } from '../lib/locale.tsx'
import { queueQuery, settingsQuery, sspaiLoginQuery } from '../lib/query.ts'
import { playSound, setSoundEnabled, useSoundEnabled } from '../lib/sound.ts'
import { notify } from '../ui/Toast.tsx'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { DirectoryPicker } from '../components/DirectoryPicker.tsx'
import { queueCountFor, railItems } from '../lib/queueAttention.ts'
import { PlatformRailDialog } from '../components/PlatformRailDialog.tsx'
import { PlatformLoginDialog } from '../components/PlatformLoginDialog.tsx'
import { ChannelMark } from '../components/channelMark.tsx'
import type { PlatformRail } from '../../../src/core/manuscript.ts'
import { Badge } from '../ui/Badge.tsx'
import { Button } from '../ui/Button.tsx'
import { Input } from '../ui/Input.tsx'
import { SegmentedControl } from '../ui/SegmentedControl.tsx'
import { Switch } from '../ui/Switch.tsx'

function Notice({ tone = 'info', children }: { tone?: 'info' | 'warning' | 'danger'; children: ReactNode }) {
  const Icon = tone === 'info' ? Info : TriangleAlert
  return (
    <div className={`settings-notice is-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon className="mt-px size-3.5 flex-none" aria-hidden />
      <p>{children}</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className="settings-card" aria-labelledby={id}>
      <header className="settings-card__head">
        <h2 id={id}>{title}</h2>
      </header>
      <div className="settings-card__body">{children}</div>
    </section>
  )
}

function SettingRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row__text">
        <h3 className="settings-row__title">{title}</h3>
      </div>
      <div className="settings-row__control">{children}</div>
    </div>
  )
}

function SettingSwitch({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return <Switch checked={checked} aria-label={label} onClick={() => onChange(!checked)} />
}

export function SettingsPage() {
  const copy = useCopy()
  const { locale, preference: localePreference, setPreference: setLocalePreference } = useLocale()
  const themePreference = useColorSchemePreference()
  const soundOn = useSoundEnabled()
  const settings = useQuery(settingsQuery)
  const queue = useQuery(queueQuery)
  const sspaiLogin = useQuery(sspaiLoginQuery)
  const queryClient = useQueryClient()
  const [draftPath, setDraftPath] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [railError, setRailError] = useState('')
  const [platformError, setPlatformError] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [platformPickerOpen, setPlatformPickerOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)

  function apply(next: SettingsPayload) {
    queryClient.setQueryData(settingsQuery.queryKey, next)
  }

  const save = useMutation({
    mutationFn: (path: string) => saveSettings({ contentRoot: path }),
    onSuccess: (next) => {
      queryClient.setQueryData<SettingsPayload>(settingsQuery.queryKey, (current) =>
        current ? { ...current, contentRoot: next.contentRoot } : next,
      )
      setDraftPath(null)
      setFormError('')
      notify(copy.settings.content.saved)
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : copy.settings.content.saveFailed),
  })

  const saveRail = useMutation({
    mutationFn: (platformRail: PlatformRail) => saveSettings({ platformRail }),
    onMutate: async (platformRail) => {
      await queryClient.cancelQueries({ queryKey: settingsQuery.queryKey })
      const previous = queryClient.getQueryData<SettingsPayload>(settingsQuery.queryKey)
      if (previous) apply({ ...previous, platformRail })
      return previous
    },
    onSuccess: (next) => {
      queryClient.setQueryData<SettingsPayload>(settingsQuery.queryKey, (current) =>
        current ? { ...current, platformRail: next.platformRail } : next,
      )
    },
    onError: (err, _platformRail, previous) => {
      if (previous) {
        queryClient.setQueryData<SettingsPayload>(settingsQuery.queryKey, (current) =>
          current ? { ...current, platformRail: previous.platformRail } : current,
        )
      }
      setRailError(err instanceof Error ? err.message : copy.settings.platforms.saveFailed)
    },
  })

  const logoutSspai = useMutation({
    mutationFn: disconnectSspai,
    onSuccess: (state) => {
      queryClient.setQueryData(sspaiLoginQuery.queryKey, state)
      setPlatformError('')
    },
    onError: (err) => {
      setPlatformError(err instanceof Error ? err.message : copy.settings.platformLogin.logoutFailed)
    },
  })

  if (settings.isError) {
    const detail = settings.error instanceof Error ? settings.error.message : undefined
    return <PageError onRetry={() => void settings.refetch()} detail={detail} />
  }
  if (!settings.data) return <PageLoading />

  const data = settings.data
  const content = copy.settings.content
  const root = data.contentRoot
  const configured = root.locked ? root.path : (root.saved ?? root.path)
  const value = draftPath ?? configured
  const pending = !root.locked && configured !== root.path ? configured : null
  const missing = pending === null && !root.exists
  const dirty = value.trim() !== configured
  const busy = save.isPending
  const railSettingsItems = railItems(locale, data.platformRail.order)
  const shownPlatforms = railSettingsItems.filter((item) => !data.platformRail.hidden.includes(item.line)).length
  const platformCounts = railSettingsItems
    .map((item) => ({ ...item, count: queueCountFor(queue.data ?? null, item.to, true) }))
    .filter((item) => item.count > 0)
  const contentTotal = platformCounts.reduce((sum, item) => sum + item.count, 0)

  function submitPath() {
    const next = value.trim()
    if (root.locked || !next || !dirty || busy) return
    setFormError('')
    save.mutate(next)
  }

  function onPicked(path: string) {
    setDraftPath(path)
    setFormError('')
  }

  return (
    <div className="desk-col settings-page">
      <div className="settings-scroll">
        <div className="settings-shell">
          <header className="settings-header">
            <h1>{copy.settings.title}</h1>
          </header>

          <div className="settings-stack">
            <Section title={content.section}>
              <div className="settings-current">
                <h3 className="settings-row__title">{content.label}</h3>
                <p className="settings-row__desc">{content.description}</p>

                {/* 浏览器拿不到系统文件夹的绝对路径：路径框可直接编辑，旁边由本地服务端列目录供选择。 */}
                <form
                  className="settings-path-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    submitPath()
                  }}
                >
                  <Input
                    aria-label={content.label}
                    value={value}
                    className="settings-path-input h-9 text-xs"
                    fill={false}
                    disabled={root.locked || busy}
                    spellCheck={false}
                    dir="ltr"
                    placeholder={content.placeholder}
                    onChange={(event) => {
                      setDraftPath(event.target.value)
                      if (formError) setFormError('')
                    }}
                  />
                  {!root.locked ? (
                    <>
                      <Button
                        variant="secondary"
                        className="h-9 px-3"
                        onClick={() => setPickerOpen(true)}
                        disabled={busy}
                      >
                        <FolderOpen className="size-4" aria-hidden />
                        {content.choose}
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        className="h-9 px-3"
                        disabled={!dirty || !value.trim() || busy}
                      >
                        {busy ? content.saving : content.save}
                      </Button>
                    </>
                  ) : null}
                </form>

                {formError ? (
                  <p className="settings-form-error" role="alert">
                    {formError}
                  </p>
                ) : null}

                {root.locked ? <Notice>{content.envLocked}</Notice> : null}
                {!root.locked && missing ? <Notice tone="danger">{content.missing}</Notice> : null}
                {pending ? <Notice tone="warning">{content.restartPending(pending)}</Notice> : null}

                <DirectoryPicker
                  open={pickerOpen}
                  onOpenChange={setPickerOpen}
                  initialPath={draftPath?.trim() || root.saved || data.home}
                  onConfirm={onPicked}
                />

                {!pending && !missing ? (
                  <section className="settings-content-summary" aria-label={content.summary}>
                    <div className="settings-content-summary__head">
                      <h4>{content.summary}</h4>
                      {contentTotal > 0 ? <span>{content.summaryTotal(contentTotal)}</span> : null}
                    </div>
                    {queue.isPending ? (
                      <p className="settings-content-summary__empty">{content.summaryLoading}</p>
                    ) : queue.isError ? (
                      <p className="settings-content-summary__empty">{content.summaryError}</p>
                    ) : contentTotal === 0 ? (
                      <p className="settings-content-summary__empty">{content.summaryEmpty}</p>
                    ) : (
                      <ul className="settings-content-summary__list">
                        {platformCounts.map((item) => (
                          <li key={item.to}>
                            <span>{item.label}</span>
                            <strong>{item.count}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ) : null}
              </div>
            </Section>

            <Section title={copy.settings.platforms.section}>
              <SettingRow title={copy.settings.platforms.label}>
                <div className="platform-entry">
                  <span className="platform-entry__count">
                    {copy.settings.platforms.count(shownPlatforms, railSettingsItems.length)}
                  </span>
                  <Button variant="secondary" onClick={() => setPlatformPickerOpen(true)}>
                    {copy.settings.platforms.choose}
                  </Button>
                </div>
              </SettingRow>
              {!platformPickerOpen && railError ? (
                <p className="settings-form-error platform-entry__error" role="alert">
                  {railError}
                </p>
              ) : null}
            </Section>

            <PlatformRailDialog
              open={platformPickerOpen}
              onOpenChange={(open) => {
                setPlatformPickerOpen(open)
                if (open) setRailError('')
              }}
              items={railSettingsItems}
              rail={data.platformRail}
              disabled={saveRail.isPending}
              error={railError}
              onChange={(platformRail) => {
                setRailError('')
                saveRail.mutate(platformRail)
              }}
            />

            <Section title={copy.settings.platformLogin.section}>
              <div className="settings-row">
                <div className="settings-row__text platform-entry">
                  <ChannelMark channel="sspai" />
                  <div>
                    <h3 className="settings-row__title">{copy.settings.platformLogin.sspai}</h3>
                    <p className="settings-row__desc">{copy.settings.platformLogin.description}</p>
                  </div>
                </div>
                <div className="settings-row__control platform-login-actions">
                  <Badge>
                    {sspaiLogin.data?.connected
                      ? copy.settings.platformLogin.connected
                      : copy.settings.platformLogin.notConnected}
                  </Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setPlatformError('')
                      setLoginOpen(true)
                    }}
                  >
                    {sspaiLogin.data?.connected ? copy.settings.platformLogin.reconnect : copy.settings.platformLogin.connect}
                  </Button>
                  {sspaiLogin.data?.connected ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={logoutSspai.isPending}
                      onClick={() => {
                        setPlatformError('')
                        logoutSspai.mutate()
                      }}
                    >
                      {logoutSspai.isPending ? copy.settings.platformLogin.loggingOut : copy.settings.platformLogin.logout}
                    </Button>
                  ) : null}
                </div>
              </div>
              {platformError ? (
                <p className="settings-form-error" role="alert">{platformError}</p>
              ) : null}
            </Section>

            <PlatformLoginDialog
              open={loginOpen}
              onOpenChange={(open) => {
                setLoginOpen(open)
                if (!open) setPlatformError('')
              }}
            />

            <Section title={copy.settings.appearance.section}>
              <SettingRow title={copy.settings.appearance.theme}>
                <SegmentedControl
                  label={copy.settings.appearance.theme}
                  value={themePreference}
                  onValueChange={(next) => setColorSchemePreference(next as ColorSchemePreference)}
                  options={[
                    { value: 'system', label: copy.settings.appearance.themeSystem },
                    { value: 'light', label: copy.settings.appearance.themeLight },
                    { value: 'dark', label: copy.settings.appearance.themeDark },
                  ]}
                />
              </SettingRow>
              <SettingRow title={copy.settings.appearance.sound}>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => playSound('allclear')}>
                    {copy.settings.appearance.soundTest}
                  </Button>
                  <SettingSwitch
                    label={copy.settings.appearance.sound}
                    checked={soundOn}
                    onChange={(next) => {
                      setSoundEnabled(next)
                      if (next) playSound('settle')
                    }}
                  />
                </div>
              </SettingRow>
              <SettingRow title={copy.settings.appearance.language}>
                <SegmentedControl
                  label={copy.settings.appearance.language}
                  value={localePreference}
                  onValueChange={(next) => setLocalePreference(next as LocalePreference)}
                  options={[
                    { value: 'system', label: copy.followSystem },
                    { value: 'zh', label: copy.zhName },
                    { value: 'en', label: copy.enName },
                  ]}
                />
              </SettingRow>
            </Section>

            <Section title={copy.settings.about.section}>
              <div className="settings-about">
                <img className="settings-about__icon" src="/app-icon.png" width={40} height={40} alt="" />
                <div className="settings-about__text">
                  <p className="settings-about__name">{copy.appTitle}</p>
                  <p className="settings-row__desc">{copy.settings.about.description}</p>
                </div>
                <Badge>{`${copy.settings.about.version} ${data.version}`}</Badge>
              </div>
            </Section>
          </div>
        </div>
      </div>
    </div>
  )
}
