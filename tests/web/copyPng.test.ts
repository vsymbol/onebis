import { test, expect } from 'vitest';

import { copyImageFile, copyPng, copyText } from '../../web/src/lib/shipPng.ts'

class FakeClipboardItem {
  data: Record<string, Blob | Promise<Blob>>
  constructor(data: Record<string, Blob | Promise<Blob>>) {
    this.data = data
  }
}

test('空白文本不写入剪贴板，也不报告复制成功', async () => {
  let writes = 0
  const previous = Object.getOwnPropertyDescriptor(globalThis.navigator, 'clipboard')
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => { writes += 1 } },
  })
  try {
    await expect(copyText('  \n')).rejects.toThrow('请先写下正文，再复制')
    expect(writes).toBe(0)
  } finally {
    if (previous) Object.defineProperty(globalThis.navigator, 'clipboard', previous)
    else delete (globalThis.navigator as { clipboard?: unknown }).clipboard
  }
})

test('复制图片只写入 image/png 位图，不写入图片地址', async () => {
  const png = new Blob(['png-bytes'], { type: 'image/png' })
  let exportedType = ''
  const canvas = {
    width: 0,
    height: 0,
    getContext() {
      return { drawImage() {} }
    },
    toBlob(callback: (blob: Blob | null) => void, type?: string) {
      exportedType = type ?? ''
      callback(png)
    },
  }
  const previous = {
    document: globalThis.document,
    ClipboardItem: globalThis.ClipboardItem,
    clipboard: Object.getOwnPropertyDescriptor(globalThis.navigator, 'clipboard'),
    createImageBitmap: globalThis.createImageBitmap,
  }
  globalThis.document = { createElement: () => canvas } as unknown as Document
  globalThis.ClipboardItem = FakeClipboardItem as unknown as typeof ClipboardItem
  globalThis.createImageBitmap = (async () => ({
    width: 900,
    height: 383,
    close() {},
  })) as typeof createImageBitmap
  let keys: string[] = []
  let pastedType = ''
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {
      write: async (items: FakeClipboardItem[]) => {
        const data = items[0]?.data ?? {}
        keys = Object.keys(data)
        const blob = await data['image/png']
        pastedType = blob?.type ?? ''
        expect(await blob?.text()).toBe('png-bytes')
      },
    },
  })
  const source = new Blob(['jpeg-bytes'], { type: 'image/jpeg' })
  try {
    await copyPng(source)
    expect(exportedType).toBe('image/png')
    expect(keys).toEqual(['image/png'])
    expect(pastedType).toBe('image/png')
  } finally {
    globalThis.document = previous.document
    globalThis.ClipboardItem = previous.ClipboardItem
    globalThis.createImageBitmap = previous.createImageBitmap
    if (previous.clipboard) Object.defineProperty(globalThis.navigator, 'clipboard', previous.clipboard)
    else delete (globalThis.navigator as { clipboard?: unknown }).clipboard
  }
})

test('已经是 PNG 的文件原样写入，不再画进画布', async () => {
  const png = new Blob(['png-bytes'], { type: 'image/png' })
  const previous = {
    document: globalThis.document,
    ClipboardItem: globalThis.ClipboardItem,
    clipboard: Object.getOwnPropertyDescriptor(globalThis.navigator, 'clipboard'),
    createImageBitmap: globalThis.createImageBitmap,
  }
  let drew = false
  globalThis.document = {
    createElement() {
      drew = true
      throw new Error('PNG 不应再画进画布')
    },
  } as unknown as Document
  globalThis.ClipboardItem = FakeClipboardItem as unknown as typeof ClipboardItem
  globalThis.createImageBitmap = (() => {
    drew = true
    throw new Error('PNG 不应再画进画布')
  }) as typeof createImageBitmap
  let keys: string[] = []
  let pasted = ''
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {
      write: async (items: FakeClipboardItem[]) => {
        const data = items[0]?.data ?? {}
        keys = Object.keys(data)
        pasted = (await data['image/png'])?.type ?? ''
        expect(await (await data['image/png'])?.text()).toBe('png-bytes')
      },
    },
  })
  try {
    await copyPng(png)
    expect(drew).toBe(false)
    expect(keys).toEqual(['image/png'])
    expect(pasted).toBe('image/png')
  } finally {
    globalThis.document = previous.document
    globalThis.ClipboardItem = previous.ClipboardItem
    globalThis.createImageBitmap = previous.createImageBitmap
    if (previous.clipboard) Object.defineProperty(globalThis.navigator, 'clipboard', previous.clipboard)
    else delete (globalThis.navigator as { clipboard?: unknown }).clipboard
  }
})

test('浏览器不能写位图时复制图片退回下载', async () => {
  const previous = {
    document: globalThis.document,
    clipboard: Object.getOwnPropertyDescriptor(globalThis.navigator, 'clipboard'),
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
  }
  let clicked = false
  const anchor = { href: '', download: '', click: () => undefined }
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {},
  })
  globalThis.document = {
    createElement: () =>
      Object.assign(anchor, {
        click() {
          clicked = true
        },
      }),
  } as unknown as Document
  URL.createObjectURL = () => 'blob:preview'
  URL.revokeObjectURL = () => undefined
  try {
    const result = await copyImageFile(new Blob(['png-bytes'], { type: 'image/png' }), '配图.png')
    expect(result).toBe('downloaded')
    expect(clicked).toBe(true)
    expect(anchor.download).toBe('配图.png')
  } finally {
    globalThis.document = previous.document
    URL.createObjectURL = previous.createObjectURL
    URL.revokeObjectURL = previous.revokeObjectURL
    if (previous.clipboard) Object.defineProperty(globalThis.navigator, 'clipboard', previous.clipboard)
    else delete (globalThis.navigator as { clipboard?: unknown }).clipboard
  }
})
