import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from './helpers/server.ts'

function resetBrowserState() {
  if (typeof localStorage === 'undefined') return
  localStorage.clear()
  // happy-dom 的浏览器语言是英文；测试固定为中文，避免文案断言随宿主语言变化。
  localStorage.setItem('studio-locale', 'zh')
}

resetBrowserState()

if (typeof HTMLElement !== 'undefined') {
  // happy-dom 没有布局引擎；虚拟列表要读到滚动容器的视口高度才会挂载正文卡片。
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ship-scroll') ? 800 : 0
    },
  })
}

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  resetBrowserState()
})

afterAll(() => {
  server.close()
})
