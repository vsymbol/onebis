import { app, BrowserWindow, dialog, Menu, shell } from 'electron'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const isMac = process.platform === 'darwin'
// 自动化测试与截图验收不能打断正在使用电脑的人：带 --background、环境变量、独立用户目录
// 或调试端口启动时，窗口保持隐藏、应用不进入前台，本地服务与 CDP 仍然可用。
const isTestLikeArg = (arg) => arg === '--remote-debugging-port'
  || arg.startsWith('--remote-debugging-port=')
  || arg === '--user-data-dir'
  || arg.startsWith('--user-data-dir=')
const backgroundLaunch = process.env.ONEBIS_DESKTOP_BACKGROUND === '1'
  || process.argv.includes('--background')
  || process.argv.some(isTestLikeArg)
if (isMac && backgroundLaunch) app.setActivationPolicy('accessory')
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
let confirmedExit = false
let aiDraftRunning = 0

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
      const match = /onebis 已在本机打开：(http:\/\/127\.0\.0\.1:\d+\/#access_token=\S+)/.exec(output)
      if (match) finish(null, match[1])
    }
    const onErrorData = (chunk) => {
      output += String(chunk)
      if (output.length > 20_000) output = output.slice(-20_000)
    }
    const onExit = (code) => finish(new Error(`onebis 本地服务提前退出（${code}）\n${output}`))
    // 首次启动在较慢的机器上加载本地服务可能需要更久，超时仍能兜住真正的启动失败。
    const timer = setTimeout(() => finish(new Error(`onebis 本地服务启动超时\n${output}`)), 45_000)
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
    title: 'onebis',
    backgroundColor: '#eff3f7',
    icon: appIcon,
    // 后台启动不显示窗口；focusable 关闭作为兜底，窗口即使被意外显示也不会取得焦点。
    show: !backgroundLaunch,
    focusable: !backgroundLaunch,
    // 无边框窗口：画布铺到窗口顶边，顶部由页面留出与画布同色的标题带（--spacing-titlebar，高 36 像素）。
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac
      ? {}
      : { titleBarOverlay: { color: '#00000000', symbolColor: '#8a8a8a', height: 36 } }),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // 隐藏窗口下页面照常渲染、计时与动画不被节流，方便 CDP 截图和状态读取。
      ...(backgroundLaunch ? { backgroundThrottling: false } : {}),
    },
  })
  window.webContents.setWindowOpenHandler(({ url: external }) => {
    if (/^https?:\/\//.test(external)) void shell.openExternal(external)
    return { action: 'deny' }
  })
  window.on('close', (event) => {
    // macOS 关窗只是收起：应用与页面都还在，再从程序坞打开是热启动，停在原页面、不重播启动欢迎层。
    if (process.platform === 'darwin' && !quitting) {
      event.preventDefault()
      window.hide()
      return
    }
    // Windows/Linux 关窗等于退出程序：仍有 AI 成稿时先确认，取消则保留窗口与后台服务。
    if (!quitting && !confirmedExit && aiDraftRunning > 0 && !backgroundLaunch) {
      event.preventDefault()
      if (!confirmExitWithRunningAiDraft()) return
      confirmedExit = true
      app.quit()
    }
  })
  window.on('closed', () => {
    window = null
  })
  void window.loadURL(url)
}

/** 真正退出程序前，如仍有 AI 成稿运行：用户确认后才停止本地服务与 MCP。 */
function confirmExitWithRunningAiDraft() {
  const options = {
    type: 'warning',
    buttons: ['继续运行', '退出并停止'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    title: 'AI 成稿仍在进行中',
    message: `仍有 ${aiDraftRunning} 篇稿件正在由 AI 成稿`,
    detail: '退出会停止本地服务，并中断正在进行的写作。',
  }
  const choice = window ? dialog.showMessageBoxSync(window, options) : dialog.showMessageBoxSync(options)
  return choice === 1
}

async function launch() {
  const childProcess = spawn(process.execPath, [launcher, '--no-open', '--parent-pid', String(process.pid)], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  })
  child = childProcess
  childProcess.stderr.on('data', (chunk) => console.error(String(chunk)))
  childProcess.on('message', (raw) => {
    if (!raw || typeof raw !== 'object') return
    const running = raw.onebisAiDraft?.running
    if (typeof running === 'number' && Number.isFinite(running)) aiDraftRunning = Math.max(0, Math.floor(running))
  })
  childProcess.once('exit', () => {
    if (child !== childProcess) return
    child = null
    serviceUrl = null
    aiDraftRunning = 0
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
  if (backgroundLaunch) return
  if (window) {
    if (window.isMinimized()) window.restore()
    window.show()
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
    // Electron 45 的 nativeImage 读不出 .icns，开发态改用带圆角底板的 PNG；打包态由应用包图标显示。
    if (isMac && !app.isPackaged) app.dock.setIcon(path.join(root, 'electron/app-icon-linux.png'))
    return start()
  }).catch((error) => {
    console.error(error)
    app.quit()
  })

  app.on('activate', showMainWindow)

  app.on('before-quit', (event) => {
    if (quitting) return
    // macOS 关窗不退出；只有 Cmd+Q、Windows/Linux 关窗等真正退出时才在有任务时提示。
    if (!confirmedExit && aiDraftRunning > 0 && !backgroundLaunch) {
      event.preventDefault()
      if (!confirmExitWithRunningAiDraft()) return
      confirmedExit = true
    }
    // 先记下退出，后面的窗口关闭才不会再被收成隐藏。
    quitting = true
    if (!child) return
    event.preventDefault()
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
