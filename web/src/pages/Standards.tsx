import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { StudioLine } from '../../../src/core/ship.ts'
import { markdownH2Sections } from '../../../src/core/markdownDoc.ts'
import { StandardSkillLine } from '../components/ChannelKitStage.tsx'
import { Markdown } from '../components/MdRead.tsx'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { DocLayout } from '../editor/DocLayout'
import { useCopy } from '../lib/locale.tsx'
import { platformKitQuery } from '../lib/query.ts'

export function Standards({ line }: { line: StudioLine }) {
  const copy = useCopy()
  const kit = useQuery(platformKitQuery(line))
  const files = kit.data?.standards ?? null
  const [fileIndex, setFileIndex] = useState(0)
  const [headingIndex, setHeadingIndex] = useState(0)
  const currentFile = files && files.length > 0 ? Math.min(fileIndex, files.length - 1) : 0
  const file = files?.[currentFile] ?? null

  useEffect(() => {
    setFileIndex(0)
    setHeadingIndex(0)
  }, [line])

  useEffect(() => {
    setHeadingIndex(0)
  }, [file?.name])

  if (kit.isError) return <div className="desk-page"><PageError onRetry={() => void kit.refetch()} /></div>
  if (!files) return <div className="desk-page"><PageLoading /></div>

  const fileSections = files.map((row) => ({
    id: row.name,
    title: row.name === '成稿标准.md' ? copy.standards.draft : row.name,
  }))
  const headingSections = file ? markdownH2Sections(file.text) : []
  const scrollSpy = headingSections.length > 1
  const sections = scrollSpy ? headingSections : fileSections
  const index = scrollSpy ? Math.min(headingIndex, Math.max(sections.length - 1, 0)) : currentFile

  return (
    <DocLayout
      title={copy.standards.title}
      description={copy.standards.description}
      sections={sections}
      index={index}
      onIndex={scrollSpy ? setHeadingIndex : setFileIndex}
      scrollSpy={scrollSpy}
    >
      {scrollSpy ? (
        <nav aria-label={copy.standards.docs} className="mb-4 flex flex-wrap gap-2">
          {fileSections.map((row, i) => (
            <button
              key={row.id}
              type="button"
              className={
                i === currentFile
                  ? 'rounded-sm bg-selected px-2.5 py-1 text-sm font-medium text-ink'
                  : 'rounded-sm px-2.5 py-1 text-sm text-muted hover:bg-hover hover:text-ink'
              }
              onClick={() => setFileIndex(i)}
            >
              {row.title}
            </button>
          ))}
        </nav>
      ) : null}
      <StandardSkillLine skills={kit.data?.standardSkills ?? []} />
      {file ? <Markdown text={file.text} /> : <p>{copy.channelKit.empty.standards(copy.rail[line])}</p>}
    </DocLayout>
  )
}
