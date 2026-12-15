import { useState } from 'react'
import { Markdown } from '../components/MdRead.tsx'
import { getJson, type ArtifactInfo } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'

type ArtifactFile = ArtifactInfo & { format: 'md' | 'json'; content: string }

export function ArtifactPanel({ api, id, artifacts }: { api: string; id: string; artifacts: ArtifactInfo[] }) {
  const copy = useCopy()
  const [open, setOpen] = useState<string | null>(null)
  const [file, setFile] = useState<ArtifactFile | null>(null)
  async function toggle(row: ArtifactInfo) {
    const key = `${row.kind}/${row.name}`
    if (open === key) {
      setOpen(null)
      setFile(null)
      return
    }
    const next = await getJson<ArtifactFile>(`${api}/${encodeURIComponent(id)}/artifacts/${row.kind}/${encodeURIComponent(row.name)}`)
    setOpen(key)
    setFile(next)
  }
  return (
    <section>
      <h2>{copy.artifacts.title}</h2>
      <ul>
        {artifacts.map((row) => {
          const key = `${row.kind}/${row.name}`
          const label = row.kind === 'review' ? copy.artifacts.review : copy.artifacts.note
          return (
            <li key={key}>
              <button type="button" onClick={() => void toggle(row)}>{label} · {row.name}</button>
              {open === key && file ? (
                file.format === 'json' ? (
                  <details open>
                    <summary>{row.name}</summary>
                    <pre>{JSON.stringify(JSON.parse(file.content), null, 2)}</pre>
                  </details>
                ) : (
                  <Markdown text={file.content} />
                )
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
