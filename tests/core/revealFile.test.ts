import { test, expect } from 'vitest'
import { revealCommand } from '../../src/core/revealFile.ts'

test('各系统在文件管理器中打开并选中图片', () => {
  const macFile = '/Users/example/Work/covers/01.png'
  expect(revealCommand(macFile, 'darwin')).toEqual({ command: 'open', args: ['-R', macFile] })
  expect(revealCommand(macFile, 'win32')).toEqual({ command: 'explorer.exe', args: ['/select,', macFile] })
  const linuxFile = '/home/example/Work/covers/01.png'
  expect(revealCommand(linuxFile, 'linux')).toEqual({ command: 'xdg-open', args: ['/home/example/Work/covers'] })
})