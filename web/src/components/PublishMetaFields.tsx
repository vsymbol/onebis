import { useState } from 'react'
import { HEAD_COVER } from '../../../src/core/preview.ts'
import { BodyCard, Field } from '../pages/ArticleBodyFields.tsx'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { useCopy } from '../lib/locale.tsx'
import { platformFields, type FieldLabel } from '../lib/platformFields.ts'
import { parseTagsInput, tagsText, type PublishMetaShot } from '../lib/publishMeta.ts'
import { CoverImageField } from './CoverImageField.tsx'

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
  const [tagsDraft, setTagsDraft] = useState<string | null>(null)
  const fields = platformFields(line, copy).filter((field) => field.key !== 'title')
  if (fields.length === 0) return null
  return <>
    {fields.map((field) => {
      const anchor = field.key === 'coverFile' || field.key === 'cover' ? HEAD_COVER : `${FIELD_ANCHOR.meta}.${field.key}`
      const value = field.key === 'tags' ? tagsText(meta.tags) : meta[field.key as keyof PublishMetaShot] as string
      return (
        <BodyCard key={field.key} name={metaLabel(copy, field.label)} tone={field.key === 'coverFile' ? 'figure' : 'gray'}>
          <Field>
            <div data-edit={anchor}>
              {field.key === 'coverFile' ? (
                <CoverImageField
                  line={line}
                  id={id}
                  value={meta.coverFile}
                  onUploaded={(file) => { onChange((current) => ({ ...current, coverFile: file })); onSave() }}
                  onRemove={() => { onChange((current) => ({ ...current, coverFile: '' })); onSave() }}
                />
              ) : field.key === 'declaration' ? (
                <select
                  className="ship-input ship-select"
                  aria-label={metaLabel(copy, field.label)}
                  value={meta.declaration}
                  onChange={(event) => { onChange((current) => ({ ...current, declaration: event.target.value })); onSave() }}
                >
                  {(field.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              ) : field.key === 'tags' ? (
                <input
                  className="ship-input"
                  aria-label={metaLabel(copy, field.label)}
                  value={tagsDraft ?? value}
                  placeholder={field.placeholder}
                  onChange={(event) => setTagsDraft(event.target.value)}
                  onBlur={() => {
                    if (tagsDraft !== null) {
                      onChange((current) => ({ ...current, tags: parseTagsInput(tagsDraft) }))
                      setTagsDraft(null)
                    }
                    onSave()
                  }}
                />
              ) : field.multiline ? (
                <textarea
                  className="ship-input body-grow"
                  aria-label={metaLabel(copy, field.label)}
                  rows={3}
                  value={value}
                  placeholder={field.placeholder}
                  onChange={(event) => onChange((current) => ({ ...current, summary: event.target.value }))}
                  onBlur={onSave}
                />
              ) : (
                <input
                  className="ship-input"
                  aria-label={metaLabel(copy, field.label)}
                  value={value}
                  placeholder={field.placeholder}
                  onChange={(event) => onChange((current) => ({ ...current, [field.key]: event.target.value }))}
                  onBlur={onSave}
                />
              )}
            </div>
          </Field>
        </BodyCard>
      )
    })}
  </>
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
  return rows
}


