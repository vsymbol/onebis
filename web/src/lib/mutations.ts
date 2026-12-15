import { useMutation, useQueryClient } from '@tanstack/react-query'
import { syncArticleAfterPatch } from './articleCache.ts'
import {
  getJson,
  patchArticle,
  patchJson,
  saveLlmEndpoint,
  type ArticlePatch,
  type LlmPayload,
} from './http.ts'
import { llmQuery } from './query.ts'

export function usePatchArticleMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: ArticlePatch }) => patchArticle(id, patch),
    onSuccess: async (next) => {
      await syncArticleAfterPatch(queryClient, next)
    },
  })
}

export function usePatchWithCheckMutation<TDetail, TCheck>(
  detailUrl: string,
  checkUrl: string,
  onSynced: (detail: TDetail, check: TCheck) => void,
) {
  return useMutation({
    mutationFn: async (patch: unknown) => {
      const detail = await patchJson<TDetail>(detailUrl, patch)
      const check = await getJson<TCheck>(checkUrl)
      return { detail, check }
    },
    onSuccess: ({ detail, check }) => onSynced(detail, check),
  })
}

export function useSaveLlmEndpointMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: saveLlmEndpoint,
    onSuccess: (next: LlmPayload) => {
      queryClient.setQueryData(llmQuery.queryKey, next)
    },
  })
}
