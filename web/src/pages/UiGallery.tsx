import { useState } from 'react'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { statusLabel } from '../lib/labels.ts'
import { useCopy } from '../lib/locale.tsx'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Checkbox } from '../ui/Checkbox'
import { DialogPopup, DialogRoot } from '../ui/Dialog'
import { SideDrawer } from '../ui/Drawer'
import { EmptyState } from '../ui/EmptyState'
import { ErrorState } from '../ui/ErrorState'
import { FormField } from '../ui/Field'
import { IconButton } from '../ui/IconButton'
import { Input } from '../ui/Input'
import { Kbd } from '../ui/Kbd'
import { ActionMenu } from '../ui/Menu'
import { PopoverPanel } from '../ui/Popover'
import { SegmentedControl } from '../ui/SegmentedControl'
import { SelectMenu } from '../ui/Select'
import { Skeleton } from '../ui/Skeleton'
import { Switch } from '../ui/Switch'
import { TextArea } from '../ui/TextArea'
import { notify } from '../ui/Toast'
import { Tip } from '../ui/Tooltip'

export function UiGallery() {
  const copy = useCopy()
  const [segment, setSegment] = useState('draft')
  const [status, setStatus] = useState('draft')
  const [dialog, setDialog] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [switchOn, setSwitchOn] = useState(true)
  const [checked, setChecked] = useState(true)

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-surface p-6">
      <h1 className="m-0 text-lg font-semibold">{copy.gallery.title}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary">{copy.gallery.primary}</Button>
        <Button variant="secondary">{copy.gallery.secondary}</Button>
        <Button variant="ghost">{copy.gallery.ghost}</Button>
        <Button variant="danger">{copy.gallery.danger}</Button>
        <Button variant="primary" size="sm">{copy.gallery.small}</Button>
        <IconButton aria-label={copy.gallery.icon} variant="ghost">
          +
        </IconButton>
      </div>
      <div className="mt-4 flex gap-2">
        <StatusBadge status="draft" />
        <StatusBadge status="review" />
        <StatusBadge status="published" />
        <Badge>12</Badge>
        <Kbd>⌘K</Kbd>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-ink-2">
        <label className="inline-flex items-center gap-2">
          <Switch checked={switchOn} onChange={() => setSwitchOn((on) => !on)} />
          {copy.gallery.switch}
        </label>
        <label className="inline-flex items-center gap-2">
          <Checkbox checked={checked} onCheckedChange={setChecked} />
          {copy.gallery.checkbox}
        </label>
      </div>
      <div className="mt-4 grid max-w-xl gap-3">
        <FormField label={copy.field.title} description={copy.gallery.fieldHelp}>
          <Input defaultValue={copy.gallery.sampleTitle} />
        </FormField>
        <FormField label={copy.gallery.body}>
          <TextArea defaultValue={copy.gallery.bodyValue} />
        </FormField>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <SegmentedControl
          label={copy.status.label}
          value={segment}
          onValueChange={setSegment}
          options={[
            { value: 'draft', label: statusLabel('draft') },
            { value: 'review', label: statusLabel('review') },
            { value: 'published', label: statusLabel('published') },
          ]}
        />
        <SelectMenu
          label={copy.status.label}
          value={status}
          onValueChange={setStatus}
          options={[
            { value: 'draft', label: statusLabel('draft') },
            { value: 'review', label: statusLabel('review') },
            { value: 'published', label: statusLabel('published') },
          ]}
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={() => setDialog(true)}>{copy.gallery.openDialog}</Button>
        <DialogRoot open={dialog} onOpenChange={setDialog}>
          {dialog ? <DialogPopup title={copy.gallery.dialog}>{copy.gallery.dialogBody}</DialogPopup> : null}
        </DialogRoot>
        <SideDrawer
          open={drawer}
          onOpenChange={setDrawer}
          title={copy.gallery.drawer}
          trigger={<Button onClick={() => setDrawer(true)}>{copy.gallery.openDrawer}</Button>}
        >
          {copy.gallery.drawerBody}
        </SideDrawer>
        <ActionMenu
          label={copy.more}
          trigger={copy.more}
          items={[{ value: 'one', label: copy.gallery.first, onClick: () => notify(copy.gallery.picked) }]}
        />
        <PopoverPanel trigger={<Button variant="ghost">{copy.gallery.popover}</Button>} title={copy.gallery.popoverTitle}>
          {copy.gallery.popoverBody}
        </PopoverPanel>
        <Tip trigger={<Button variant="ghost">{copy.gallery.tip}</Button>}>{copy.gallery.tipBody}</Tip>
        <Button variant="secondary" onClick={() => notify(copy.gallery.saved)}>
          {copy.gallery.toast}
        </Button>
      </div>
      <div className="mt-6 grid max-w-xl gap-3">
        <EmptyState title={copy.gallery.empty}>{copy.gallery.emptyBody}</EmptyState>
        <ErrorState onRetry={() => notify(copy.gallery.retrying)} />
        <Skeleton className="h-10 w-full" />
      </div>
    </div>
  )
}
