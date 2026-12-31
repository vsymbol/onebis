import type { QueuePayload } from '../../../web/src/lib/http.ts'

// 今日页与队列汇总共用的四稿样例：起草 2（跨 2 平台）、审校 1、已发布 1（微信待补数据）。
export const queuePayload: QueuePayload = {
  draft: [
    { collection: 'wechat.articles', id: '01', title: '在写稿', stage: 'draft', contentType: 'article', publishedBehind: false, href: '/wechat/articles/01', publishedAt: null, updatedAt: '2026-10-01T01:00:00.000Z', nextAction: 'write' },
    { collection: 'douyin.films', id: 'f1', title: '片', stage: 'draft', contentType: 'film', publishedBehind: false, href: '/douyin/films/f1', publishedAt: null, updatedAt: '2026-09-30T00:00:00.000Z', nextAction: 'write' },
  ],
  review: [
    { collection: 'xiaohongshu.notes', id: 'a', title: '审校笔记', stage: 'review', contentType: 'note', publishedBehind: false, href: '/xiaohongshu/notes/a', publishedAt: null, updatedAt: '2026-10-01T02:00:00.000Z', nextAction: 'copy' },
  ],
  published: [
    {
      collection: 'wechat.articles',
      id: '02',
      title: '已发',
      stage: 'published',
      contentType: 'article',
      publishedBehind: false,
      href: '/wechat/articles/02',
      publishedAt: '2026-09-02',
      updatedAt: '2026-09-02T00:00:00.000Z',
      nextAction: 'stats',
      outlets: [{ outlet: 'wechat', url: '', stats: null }],
      statsDue: ['wechat'],
    },
  ],
  readErrors: [],
}
