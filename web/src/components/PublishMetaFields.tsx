import { Field } from '@base-ui/react/field'
import { HEAD_COVER } from '../../../src/core/preview.ts'
import { BodyCard } from '../pages/ArticleBodyFields.tsx'
import { FieldCard } from '../editor/FieldCard.tsx'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { useCopy } from '../lib/locale.tsx'
import { groupedPlatformFields, platformFields, type FieldLabel, type PlatformFieldView } from '../lib/platformFields.ts'
import type { PublishMetaShot } from '../lib/publishMeta.ts'
import { copyMediaImage } from '../lib/imageCopy.ts'
import { COVER_ACCEPT, ImageField } from './ImageField.tsx'
import { ChipInput } from './ChipInput.tsx'
import { SelectMenu } from '../ui/Select.tsx'

export function metaLabel(copy: ReturnType<typeof useCopy>, label: FieldLabel): string {
  if (label === 'title') return copy.field.title
  if (label === 'question') return copy.platformField.question
  if (label === 'internalTitle') return copy.platformField.internalTitle
  return copy.platformField.label[label]
}

export function PublishMetaFields({
  line,
  id,
  meta,
  onChange,
  onSave,
}: {
  line: string
  id: string
  meta: PublishMetaShot
  onChange: (next: PublishMetaShot | ((current: PublishMetaShot) => PublishMetaShot)) => void
  onSave: () => void
}) {
  const copy = useCopy()
  const fields = platformFields(line, copy).filter((field) => field.key !== 'title')
  if (fields.length === 0) return null
  const { presentation, settings } = groupedPlatformFields(fields)
  const controlId = (field: PlatformFieldView) => `publish-meta-${line}-${id}-${field.key}`
  const groupId = `publish-settings-${line}-${id}`
  const anchorOf = (field: PlatformFieldView) => field.key === 'coverFile' ? HEAD_COVER : `${FIELD_ANCHOR.meta}.${field.key}`

  const control = (field: PlatformFieldView) => {
    const label = metaLabel(copy, field.label)
    const anchor = anchorOf(field)
    const fieldId = controlId(field)
    if (field.key === 'coverFile') {
      return (
        <ImageField
          line={line}
          id={id}
          value={meta.coverFile}
          accept={COVER_ACCEPT}
          ratio="16 / 9"
          fit="cover"
          dataEdit={anchor}
          label={copy.platformField.label.cover}
          pickLabel={copy.platformField.uploadCover}
          note={meta.coverNote}
          notePrefix={`${copy.platformField.label.cover} · `}
          onNoteChange={(text) => onChange((current) => ({ ...current, coverNote: text }))}
          onNoteCommit={onSave}
          onCopy={() => copyMediaImage(line, id, meta.coverFile)}
          onUploaded={(file) => { onChange((current) => ({ ...current, coverFile: file })); onSave() }}
          onRemove={() => { onChange((current) => ({ ...current, coverFile: '' })); onSave() }}
        />
      )
    }
    if (field.key === 'declaration') {
      return (
        <SelectMenu
          id={fieldId}
          value={meta.declaration}
          options={field.options ?? []}
          label={label}
          dataEdit={anchor}
          className="publish-setting-select"
          onValueChange={(value) => { onChange((current) => ({ ...current, declaration: value })); onSave() }}
        />
      )
    }
    if (field.key === 'tags') {
      return (
        <ChipInput
          id={fieldId}
          value={meta.tags}
          ariaLabel={label}
          placeholder={field.placeholder}
          splitWhitespace
          removeLabel={copy.platformField.removeTag}
          dataEdit={anchor}
          onChange={(tags) => onChange((current) => ({ ...current, tags }))}
          onBlur={onSave}
        />
      )
    }
    if (field.multiline) {
      return (
        <textarea
          id={fieldId}
          className="ship-input body-grow"
          aria-label={label}
          data-edit={anchor}
          rows={3}
          value={meta.summary}
          placeholder={field.placeholder}
          onChange={(event) => onChange((current) => ({ ...current, summary: event.target.value }))}
          onBlur={onSave}
        />
      )
    }
    return (
      <input
        id={fieldId}
        className="ship-input"
        aria-label={label}
        data-edit={anchor}
        value={meta[field.key as keyof PublishMetaShot] as string}
        placeholder={field.placeholder}
        onChange={(event) => onChange((current) => ({ ...current, [field.key]: event.target.value }))}
        onBlur={onSave}
      />
    )
  }

  return (
    <>
      {presentation.map((field) => (
        <BodyCard key={field.key} name={metaLabel(copy, field.label)} tone={field.key === 'coverFile' ? 'figure' : 'gray'}>
          <FieldCard>{control(field)}</FieldCard>
        </BodyCard>
      ))}
      {settings.length === 1 ? (
        <div className="publish-settings publish-settings-single">
          <Field.Root className="publish-setting">
            <Field.Label className="publish-setting-label" htmlFor={controlId(settings[0])}>
              {metaLabel(copy, settings[0].label)}
            </Field.Label>
            <div className="publish-setting-control">{control(settings[0])}</div>
          </Field.Root>
        </div>
      ) : settings.length > 1 ? (
        <section className="publish-settings" aria-labelledby={groupId}>
          <h2 className="publish-settings-title" id={groupId}>{copy.platformField.settingsGroup}</h2>
          <div className="publish-settings-card">
            {settings.map((field) => (
              <Field.Root key={field.key} className="publish-setting">
                <Field.Label className="publish-setting-label" htmlFor={controlId(field)}>
                  {metaLabel(copy, field.label)}
                </Field.Label>
                <div className="publish-setting-control">{control(field)}</div>
              </Field.Root>
            ))}
          </div>
        </section>
      ) : null}
    </>
  )
}

export function publishMetaRevisionRows(meta: PublishMetaShot, copy: ReturnType<typeof useCopy>) {
  const rows: { label: string; text: string }[] = []
  if (meta.node) rows.push({ label: copy.platformField.label.node, text: meta.node })
  if (meta.category) rows.push({ label: copy.platformField.label.category, text: meta.category })
  if (meta.tags.length) rows.push({ label: copy.platformField.label.tags, text: meta.tags.join(' ') })
  if (meta.summary) rows.push({ label: copy.platformField.label.summary, text: meta.summary })
  if (meta.websiteUrl) rows.push({ label: copy.platformField.label.websiteUrl, text: meta.websiteUrl })
  if (meta.price) rows.push({ label: copy.platformField.label.price, text: meta.price })
  const declaration = copy.platformField.declaration.find((option) => option.value === meta.declaration)?.label ?? ''
  if (meta.declaration !== 'none') rows.push({ label: copy.platformField.label.declaration, text: declaration })
  if (meta.coverNote) rows.push({ label: copy.blockUi.figureScript, text: meta.coverNote })
  return rows
}