import { app, BrowserWindow, Menu, shell } from 'electron'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const iconFile = process.platform === 'win32'
  ? 'app-icon.ico'
  : process.platform === 'linux'
    ? 'app-icon-linux.png'
    : 'app-icon.icns'
const appIcon = path.join(here, iconFile).replace('app.asar', 'app.asar.unpacked')
const root = path.resolve(here, '..')
const launcher = path.join(root, 'bin/onebis-studio.mjs')
let child = null
let window = null
let serviceUrl = null
let starting = null
let quitting = false

Menu.setApplicationMenu(null)

function waitForUrl(childProcess) {
  return new Promise((resolve, reject) => {
    let output = ''
    let settled = false
    const finish = (error, url) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      childProcess.stdout.off('data', onData)
      childProcess.stderr.off('data', onErrorData)
      childProcess.off('exit', onExit)
      if (error) reject(error)
      else resolve(url)
    }
    const onData = (chunk) => {
      output += String(chunk)
      const match = /Onebis 已在本机打开：(http:\/\/127\.0\.0\.1:\d+\/#access_token=\S+)/.exec(output)
      if (match) finish(null, match[1])
    }
    const onErrorData = (chunk) => {
      output += String(chunk)
      if (output.length > 20_000) output = output.slice(-20_000)
    }
    const onExit = (code) => finish(new Error(`Onebis 本地服务提前退出（${code}）\n${output}`))
    const timer = setTimeout(() => finish(new Error(`Onebis 本地服务启动超时\n${output}`)), 30_000)
    childProcess.stdout.on('data', onData)
    childProcess.stderr.on('data', onErrorData)
    childProcess.once('exit', onExit)
  })
}

function openWindow(url) {
  window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    title: 'Onebis',
    backgroundColor: '#f4f3ef',
    icon: appIcon,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  window.webContents.setWindowOpenHandler(({ url: external }) => {
    if (/^https?:\/\//.test(external)) void shell.openExternal(external)
    return { action: 'deny' }
  })
  window.on('closed', () => {
    window = null
  })
  void window.loadURL(url)
}

async function launch() {
  const childProcess = spawn(process.execPath, [launcher, '--no-open', '--parent-pid', String(process.pid)], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child = childProcess
  childProcess.stderr.on('data', (chunk) => console.error(String(chunk)))
  childProcess.once('exit', () => {
    if (child !== childProcess) return
    child = null
    serviceUrl = null
  })
  try {
    serviceUrl = await waitForUrl(childProcess)
    openWindow(serviceUrl)
  } catch (error) {
    if (child === childProcess) child = null
    throw error
  }
}

function start() {
  if (serviceUrl) {
    if (!window) openWindow(serviceUrl)
    return Promise.resolve()
  }
  if (!starting) {
    starting = launch().finally(() => {
      starting = null
    })
  }
  return starting
}

function showMainWindow() {
  if (window) {
    if (window.isMinimized()) window.restore()
    window.focus()
    return
  }
  void start().catch((error) => {
    console.error(error)
    app.quit()
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showMainWindow)

  app.whenReady().then(() => {
    if (process.platform === 'darwin' && !app.isPackaged) app.dock.setIcon(appIcon)
    return start()
  }).catch((error) => {
    console.error(error)
    app.quit()
  })

  app.on('activate', showMainWindow)

  app.on('before-quit', (event) => {
    if (quitting || !child) return
    event.preventDefault()
    quitting = true
    const current = child
    const force = setTimeout(() => {
      current.kill('SIGKILL')
      app.exit(0)
    }, 3000)
    force.unref()
    current.once('exit', () => {
      clearTimeout(force)
      app.exit(0)
    })
    current.kill('SIGTERM')
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
