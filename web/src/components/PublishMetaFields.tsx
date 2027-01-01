import { HEAD_COVER } from '../../../src/core/preview.ts'
import { coverHint, coverRatio } from '../../../src/core/platformContent.ts'
import { BodyCard } from '../pages/ArticleBodyFields.tsx'
import { FieldCard } from '../editor/FieldCard.tsx'
import { PublishInfoGroup, PublishInfoRow } from './PublishInfo.tsx'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { useCopy } from '../lib/locale.tsx'
import { groupedPlatformMetaFields, type FieldLabel, type PlatformFieldView } from '../lib/platformFields.ts'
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

type PublishMetaProps = {
  line: string
  id: string
  meta: PublishMetaShot
  onChange: (next: PublishMetaShot | ((current: PublishMetaShot) => PublishMetaShot), anchor?: string) => void
  onSave: () => void
}

function anchorOf(field: PlatformFieldView) {
  return field.key === 'coverFile' ? HEAD_COVER : `${FIELD_ANCHOR.meta}.${field.key}`
}

function controlId(line: string, id: string, field: PlatformFieldView) {
  return `publish-meta-${line}-${id}-${field.key}`
}

function FieldControl({
  line,
  id,
  field,
  meta,
  copy,
  onChange,
  onSave,
}: {
  line: string
  id: string
  field: PlatformFieldView
  meta: PublishMetaShot
  copy: ReturnType<typeof useCopy>
  onChange: PublishMetaProps['onChange']
  onSave: () => void
}) {
  const label = metaLabel(copy, field.label)
  const anchor = anchorOf(field)
  const fieldId = controlId(line, id, field)
  if (field.key === 'coverFile') {
    return (
      <ImageField
        line={line}
        id={id}
        value={meta.coverFile}
        accept={COVER_ACCEPT}
        ratio={coverRatio(line)}
        fit="cover"
        dataEdit={anchor}
        label={copy.platformField.label.cover}
        pickLabel={copy.platformField.uploadCover}
        note={meta.coverNote}
        onNoteChange={(text) => onChange((current) => ({ ...current, coverNote: text }), anchor)}
        onNoteCommit={onSave}
        onCopy={() => copyMediaImage(line, id, meta.coverFile)}
        onUploaded={(file) => { onChange((current) => ({ ...current, coverFile: file }), anchor); onSave() }}
        onRemove={() => { onChange((current) => ({ ...current, coverFile: '' }), anchor); onSave() }}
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
        className="publish-info-row-select"
        onValueChange={(value) => { onChange((current) => ({ ...current, declaration: value }), anchor); onSave() }}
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
        onChange={(tags) => onChange((current) => ({ ...current, tags }), anchor)}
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
        onChange={(event) => onChange((current) => ({ ...current, summary: event.target.value }), anchor)}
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
      onChange={(event) => onChange((current) => ({ ...current, [field.key]: event.target.value }), anchor)}
      onBlur={onSave}
    />
  )
}

/** 少数派、掘金等块稿平台的封面：排在标题后、正文前，标题下带平台规格提示。 */
export function PublishCoverField(props: PublishMetaProps) {
  const copy = useCopy()
  const { cover } = groupedPlatformMetaFields(props.line, copy)
  if (cover.length === 0) return null
  const hint = coverHint(props.line)
  return (
    <>
      {cover.map((field) => (
        <BodyCard key={field.key} name={metaLabel(copy, field.label)} tone="figure" count={hint}>
          <FieldCard>
            <FieldControl {...props} field={field} copy={copy} />
          </FieldCard>
        </BodyCard>
      ))}
    </>
  )
}

export function PublishMetaFields({
  line,
  id,
  meta,
  onChange,
  onSave,
}: PublishMetaProps) {
  const copy = useCopy()
  const { summary, settings } = groupedPlatformMetaFields(line, copy)
  if (summary.length === 0 && settings.length === 0) return null
  const groupId = `publish-info-${line}-${id}`

  return (
    <>
      {summary.map((field) => (
        <BodyCard key={field.key} name={metaLabel(copy, field.label)} tone="gray">
          <FieldCard>
            <FieldControl line={line} id={id} field={field} meta={meta} copy={copy} onChange={onChange} onSave={onSave} />
          </FieldCard>
        </BodyCard>
      ))}
      {settings.length > 0 ? (
        <PublishInfoGroup id={groupId} dataEdit={FIELD_ANCHOR.meta}>
          {settings.map((field) => (
            <PublishInfoRow key={field.key} label={metaLabel(copy, field.label)} htmlFor={controlId(line, id, field)}>
              <FieldControl line={line} id={id} field={field} meta={meta} copy={copy} onChange={onChange} onSave={onSave} />
            </PublishInfoRow>
          ))}
        </PublishInfoGroup>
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
