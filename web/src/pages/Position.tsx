import { useState, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { pyramidLayerShape } from '../../../src/core/pyramid.ts'
import { DocLayout } from '../editor/DocLayout'
import { useCopy } from '../lib/locale.tsx'
import { accountQuery } from '../lib/query.ts'
import { PageError, PageLoading } from '../components/PageState.tsx'

export function Position() {
  const copy = useCopy()
  const account = useQuery(accountQuery('wechat'))
  const data = account.data ?? null
  const [index, setIndex] = useState(0)

  if (account.isError) return <div className="desk-page"><PageError onRetry={() => void account.refetch()} /></div>
  if (!data) return <div className="desk-page"><PageLoading /></div>

  return (
    <DocLayout
      title={copy.position.title}
      description={copy.position.description}
      sections={[
        { id: 'account', title: copy.position.account },
        { id: 'pyramid', title: copy.position.pyramid },
        { id: 'reader', title: copy.position.reader },
      ]}
      index={index}
      onIndex={setIndex}
    >
      {index === 0 ? (
      <>
      <div className="identity">
        <img className="identity-avatar" src={data.avatarUrl} alt={data.name} width={88} height={88} />
        <div>
          <h2 className="identity-name">{data.name}</h2>
        </div>
      </div>
      </>
      ) : null}
      {index === 1 ? (
      <section className="pyramid-block" aria-label={copy.position.pyramid}>
        <h2>{copy.position.pyramid}</h2>
        <p>{data.pyramid.idea}</p>
        <ol className="pyramid">
          {data.pyramid.layers.map((layer, i) => {
            const shape = pyramidLayerShape(i, data.pyramid.layers.length)
            const inner = (
              <>
                <span className="pyramid-name">{layer.name}</span>
                <span className="pyramid-job">{layer.job}</span>
                {layer.open ? <span className="pyramid-open">{layer.open}</span> : null}
              </>
            )
            return (
              <li key={`${i}:${layer.name}`} className="pyramid-layer" style={{ width: shape.width, '--pyramid-inset': shape.inset } as CSSProperties}>
                {layer.href ? (
                  <Link to={layer.href}>{inner}</Link>
                ) : (
                  inner
                )}
              </li>
            )
          })}
        </ol>
        <ol className="copy-list">
          {data.pyramid.aims.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </section>
      ) : null}
      {index === 2 ? (
      <div className="board">
        <h2>{copy.position.reader}</h2>
        <p>{data.promise}</p>
      </div>
      ) : null}
    </DocLayout>
  )
}
