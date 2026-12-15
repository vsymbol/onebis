import { keepPreviousData, queryOptions, QueryClient } from '@tanstack/react-query'
import type { PlatformKitDocument } from '../../../src/core/platformKit.ts'
import {
  getJson,
  loadAccount,
  loadArticle,
  loadArticles,
  loadLlm,
  loadQueue,
  loadSettings,
  loadSkillFile,
  loadSkills,
  type ManuscriptListPayload,
  type StudioLine,
} from './http.ts'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      retry: false,
    },
  },
})

export const queueQuery = queryOptions({
  queryKey: ['queue'],
  queryFn: loadQueue,
})

export const articlesQuery = queryOptions({
  queryKey: ['articles'],
  queryFn: loadArticles,
})

/** 聚焦时重取当前稿；编辑器按三路合并结果决定载入、保留或提示冲突。 */
export function articleQuery(id: string) {
  return queryOptions({
    queryKey: ['article', id],
    queryFn: () => loadArticle(id),
    placeholderData: keepPreviousData,
  })
}

export function accountQuery(line: string = 'wechat') {
  return queryOptions({
    queryKey: ['account', line],
    queryFn: () => loadAccount(line),
  })
}

export const llmQuery = queryOptions({
  queryKey: ['llm'],
  queryFn: loadLlm,
  refetchInterval: 2000,
})

export const skillsQuery = queryOptions({
  queryKey: ['skills'],
  queryFn: loadSkills,
})

export const settingsQuery = queryOptions({
  queryKey: ['settings'],
  queryFn: loadSettings,
})

export function skillFileQuery(dir: string, relPath: string) {
  return queryOptions({
    queryKey: ['skills', 'file', dir, relPath],
    queryFn: () => loadSkillFile(dir, relPath),
  })
}

export function platformKitQuery(line: StudioLine) {
  return queryOptions({
    queryKey: ['platform-kit', line],
    queryFn: () => getJson<PlatformKitDocument>(`/api/platform-kit/${line}`),
  })
}

export function outboxListQuery<T>(api: string) {
  return queryOptions({
    queryKey: ['outbox', api],
    queryFn: () => getJson<ManuscriptListPayload<T>>(api),
  })
}


export function outboxDocQuery<T>(api: string, id: string) {
  return queryOptions({
    queryKey: ['outbox', api, id],
    queryFn: () => getJson<T>(`${api}/${encodeURIComponent(id)}`),
  })
}

export function outboxCheckQuery<T>(api: string, id: string) {
  return queryOptions({
    queryKey: ['outbox', api, id, 'check'],
    queryFn: () => getJson<T>(`${api}/${encodeURIComponent(id)}/readiness`),
    refetchOnWindowFocus: false,
  })
}

export function lineStandardsQuery(api: string) {
  return queryOptions({
    queryKey: ['line-standards', api],
    queryFn: () => getJson<{ files: { name: string; text: string }[] }>(`${api}/standards`),
  })
}

export function filmListQuery<T>(api: string) {
  return queryOptions({
    queryKey: ['film', api],
    queryFn: () => getJson<ManuscriptListPayload<T>>(api),
  })
}

export function filmDocQuery<T>(api: string, id: string) {
  return queryOptions({
    queryKey: ['film', api, id],
    queryFn: () => getJson<T>(`${api}/${encodeURIComponent(id)}`),
  })
}

export function filmCheckQuery<T>(api: string, id: string) {
  return queryOptions({
    queryKey: ['film', api, id, 'check'],
    queryFn: () => getJson<T>(`${api}/${encodeURIComponent(id)}/readiness`),
    refetchOnWindowFocus: false,
  })
}

export function productAccountQuery<T>(api: string) {
  return queryOptions({
    queryKey: ['product-account', api],
    queryFn: () => getJson<T>(`${api}/account`),
  })
}
