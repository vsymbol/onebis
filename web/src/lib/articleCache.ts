import type { QueryClient } from '@tanstack/react-query'
import type { ArticleDoc } from './http.ts'
import { articleQuery, articlesQuery } from './query.ts'

function syncArticleCache(queryClient: QueryClient, next: ArticleDoc) {
  queryClient.setQueryData(articleQuery(next.id).queryKey, next)
  queryClient.setQueryData(articlesQuery.queryKey, (current) =>
    current ? {
      ...current,
      items: current.items.map((row) =>
        row.id === next.id
          ? {
              ...row,
              stage: next.stage,
              title: next.title,
              publishedAt: next.publishedAt,
              publishedBehind: next.publishedBehind,
              revision: next.revision,
              ship: next.ship,
              updatedAt: next.updatedAt,
            }
          : row,
      ),
    } : current,
  )
}

export async function syncArticleAfterPatch(queryClient: QueryClient, next: ArticleDoc) {
  syncArticleCache(queryClient, next)
  return { next }
}
