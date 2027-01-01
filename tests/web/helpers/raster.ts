/**
 * happy-dom 没有位图解码和画布实现；这里只补齐浏览器能力，
 * 光栅化、上传、复制仍走真实业务代码。
 */
export function installRasterEnvironment() {
  const previous = {
    Image: Object.getOwnPropertyDescriptor(globalThis, 'Image'),
    createElement: Object.getOwnPropertyDescriptor(document, 'createElement'),
    clipboard: Object.getOwnPropertyDescriptor(globalThis.navigator, 'clipboard'),
  }
  let copied = ''
  let failNextCopy = false
  class FakeImage {
    naturalWidth = 720
    naturalHeight = 320
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    set src(_value: string) {
      queueMicrotask(() => this.onload?.())
    }
  }
  Object.defineProperty(globalThis, 'Image', {
    configurable: true,
    writable: true,
    value: FakeImage as unknown as typeof Image,
  })
  const originalCreate = document.createElement.bind(document)
  Object.defineProperty(document, 'createElement', {
    configurable: true,
    value: (tagName: string, options?: ElementCreationOptions) => {
      if (tagName !== 'canvas') return originalCreate(tagName, options)
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: '',
          drawImage() {},
          save() {},
          beginPath() {},
          rect() {},
          roundRect() {},
          clip() {},
          fillRect() {},
          restore() {},
          getImageData: () => ({ data: new Uint8ClampedArray(4).fill(255) }),
        }),
        toBlob(callback: (blob: Blob | null) => void, type?: string) {
          callback(new Blob([new Uint8Array([1, 2, 3])], { type: type ?? 'image/jpeg' }))
        },
      }
    },
  })
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        if (failNextCopy) {
          failNextCopy = false
          throw new Error('剪贴板权限被拒绝')
        }
        copied = text
      },
    },
  })
  return {
    copied: () => copied,
    failNextCopy() {
      failNextCopy = true
    },
    restore() {
      restoreProperty(globalThis, 'Image', previous.Image)
      restoreProperty(document, 'createElement', previous.createElement)
      restoreProperty(globalThis.navigator, 'clipboard', previous.clipboard)
    },
  }
}

function restoreProperty(target: object, key: string, descriptor: PropertyDescriptor | undefined) {
  if (descriptor) Object.defineProperty(target, key, descriptor)
  else Reflect.deleteProperty(target, key)
}
