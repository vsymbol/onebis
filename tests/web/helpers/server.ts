import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

/** 所有 Web 测试共用的网络边界：只模拟 HTTP，不替换业务模块。 */
export const server = setupServer(
  http.get('/api/activity', () =>
    HttpResponse.json({ rows: [], nextBefore: null }),
  ),
  http.post('/api/activity', () => HttpResponse.json({ ok: true })),
  http.get('/api/account/:line', () =>
    HttpResponse.json({
      line: '',
      name: '',
      promise: '',
      avatarFile: '',
      pyramid: { idea: '', aims: [], layers: [] },
      avatarUrl: '',
    }),
  ),
  http.get('/api/platform-logins/sspai', () => HttpResponse.json({ connected: false })),
)
