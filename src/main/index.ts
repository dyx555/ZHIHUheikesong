import { app, clipboard, dialog, ipcMain, net, powerMonitor, session, shell } from 'electron'
import { openHardware } from './hardware-config'
import { debugPanel } from './debug-profile'
import { IPC, type TrayMenuItem, type TrayState } from '../shared/ipc'
import type { SavePatch } from '../shared/save'
import { aiChat, aiModels } from '../shared/ai'
import { TRAY_STATES } from '../shared/tray'
import { calendar } from '../shared/calendar'
import { latestRelease } from '../shared/update'
import { weather } from '../shared/weather'
import { handleScheme, registerScheme } from './protocol'
import { exportSave, getSave, importSave, loadSave, patchSave } from './save'
import { createPetTray } from './tray'
import { frontName } from './front'
import { createPetWindow } from './window'

if (!app.requestSingleInstanceLock()) app.exit(0)

registerScheme()

app.whenReady().then(() => {
  handleScheme()
  app.dock?.hide()
  loadSave()
  // CSS keeps decoded images per stylesheet, so @2x bitmaps follow the hd setting as of launch only.
  if (getSave().settings.hd) {
    session.defaultSession.webRequest.onBeforeSendHeaders((d, cb) => cb({ requestHeaders: { ...d.requestHeaders, 'X-HD': '1' } }))
  }

  const win = createPetWindow()
  const tray = createPetTray((click) => {
    const b = win.getBounds()
    const z = getSave().settings.zoom
    win.webContents.send(IPC.trayClick, click.x === undefined ? click : { ...click, x: (click.x - b.x) / z, y: (click.y! - b.y) / z })
  })
  app.on('before-quit', () => tray.destroy())
  ipcMain.on(IPC.trayMenu, (event, items: TrayMenuItem[]) => {
    if (event.sender !== win.webContents) return
    tray.popupMenu(items, (action) => {
      if (!win.isDestroyed()) win.webContents.send(IPC.trayMenuAction, action)
    })
  })

  const trusted = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) =>
    event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame
  let hardware: ReturnType<typeof openHardware> | undefined
  ipcMain.handle(IPC.hardware, async (event, request) => {
    if (!trusted(event)) throw Error('Invalid hardware settings caller')
    if (request?.action === 'grant' && !await win.webContents.executeJavaScript(
      "document.documentElement.hasAttribute('data-away') && getComputedStyle(document.getElementById('pet')).display === 'none'"
    )) throw Error('桌面隐藏未确认')
    hardware ??= openHardware()
    hardware.update(getSave().saveJsonData)
    return hardware.handle(request)
  })
  app.on('before-quit', () => hardware?.stop())
  let attempts = 0
  let failures = 0
  let offline = false
  const fetchService: typeof net.fetch = (url, options) => offline
    ? Promise.reject(new Error('Simulated offline'))
    : net.fetch(url, options)
  if (debugPanel) ipcMain.handle('taitai-debug', (event, mode?: boolean) => {
    if (!trusted(event)) throw new Error('Invalid panel')
    if (typeof mode === 'boolean') offline = mode
    const metrics = app.getAppMetrics()
    return { offline, attempts, failures, cpuPercent: metrics.reduce((n,m) => n+m.cpu.percentCPUUsage,0),
      memoryMiB: Math.round(metrics.reduce((n,m) => n+m.memory.workingSetSize,0)/1024) }
  })
  ipcMain.handle(IPC.load, event => {
    if (!trusted(event)) throw new Error('Invalid save reader')
    return getSave()
  })
  ipcMain.handle(IPC.flush, event => {
    if (!trusted(event)) throw new Error('Invalid save barrier')
    // Earlier save messages from this renderer have completed their synchronous disk writes.
  })
  ipcMain.on(IPC.save, (_e, patch: SavePatch) => {
    if (!trusted(_e) || !patch || typeof patch !== 'object' || Array.isArray(patch)) return
    for (const [key, value] of Object.entries(patch)) {
      const prev = getSave()[key as keyof typeof patch]
      if (!Object.hasOwn(getSave(), key) || value === null || typeof prev !== typeof value ||
        Array.isArray(prev) !== Array.isArray(value) || (typeof value === 'object' && Object.hasOwn(value,'__proto__'))) return
    }
    const zoom = patch.settings?.zoom
    if (zoom !== undefined && (!Number.isFinite(zoom) || zoom < 1 || zoom > 2)) return
    patchSave(patch)
    if (patch.saveJsonData) hardware?.update(getSave().saveJsonData)
    if (patch.petInfo) tray.retip(getSave().petInfo)
    if (patch.settings?.hd !== undefined) tray.setState(getSave())
    if (patch.settings?.zoom !== undefined) win.webContents.setZoomFactor(getSave().settings.zoom)
    if (patch.settings?.watchApp !== undefined) watchFront(getSave().settings.watchApp)
  })
  ipcMain.handle(IPC.exportSave, async () => {
    const day = new Date().toISOString().slice(0, 10)
    const r = await dialog.showSaveDialog(win, { defaultPath: `QQPet-${day}.json`, filters: [{ name: 'QQ宠物存档', extensions: ['json'] }] })
    if (r.canceled || !r.filePath) return false
    exportSave(r.filePath)
    return true
  })
  ipcMain.handle(IPC.importSave, async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'QQ宠物存档', extensions: ['json'] }] })
    if (r.canceled) return
    importSave(r.filePaths[0])
    app.relaunch()
    app.exit(0)
  })
  ipcMain.handle(IPC.calendar, () => calendar(fetchService))
  ipcMain.handle(IPC.aiModels, (event, c) => {
    if (!trusted(event) || typeof c?.url !== 'string' || offline) throw new Error('Model service unavailable')
    return aiModels(fetchService, c)
  })
  ipcMain.handle(IPC.aiChat, async (event, c, messages) => {
    if (!trusted(event) || typeof c?.url !== 'string' || typeof c.key !== 'string' || typeof c.model !== 'string' || !Array.isArray(messages) ||
      !messages.every(m => m && ['system','user','assistant'].includes(m.role) && typeof m.content === 'string')) throw new Error('Invalid AI request')
    attempts++
    try {
      return await aiChat(fetchService, c, messages)
    } catch (error) { failures++; throw error }
  })
  ipcMain.handle(IPC.weather, (_e, city: string) => weather(fetchService, city))
  ipcMain.handle(IPC.latestRelease, () => latestRelease(fetchService))
  ipcMain.on(IPC.quit, () => app.quit())
  ipcMain.on(IPC.copyText, (_e, text: string) => clipboard.writeText(text))
  ipcMain.on(IPC.openUrl, (_e, url: string) => /^https?:\/\//.test(url) && void shell.openExternal(url))
  ipcMain.on(IPC.setClickThrough, (_e, on: boolean) => win.setIgnoreMouseEvents(on))
  ipcMain.on(IPC.setAlwaysOnTop, (_e, on: boolean) => win.setAlwaysOnTop(on, 'screen-saver'))
  ipcMain.on(IPC.setFocusable, (_e, on: boolean) => {
    win.setFocusable(on)
    // macOS draws IME candidates below screen-saver level; drop under them while a panel takes typing.
    if (process.platform === 'darwin') win.setAlwaysOnTop(true, on ? 'floating' : 'screen-saver')
    // The window is born unfocusable; setFocusable alone does not make it key, so IME stays on the previous app.
    if (on) {
      if (process.platform === 'darwin') app.focus({ steal: true })
      win.focus()
    }
  })
  ipcMain.on(IPC.setAutoStart, (event, on: boolean) => trusted(event) && !debugPanel && typeof on === 'boolean' && app.setLoginItemSettings({ openAtLogin: on }))
  ipcMain.on(IPC.setTrayState, (event, state: TrayState) => trusted(event) && Object.hasOwn(TRAY_STATES, state) && tray.setState(getSave(), state))

  const AWAY_S = 300
  let away = false
  const presence = (on: boolean): void => {
    if (on === away) return
    away = on
    win.webContents.send(IPC.presence, away)
  }
  const presenceTimer = setInterval(() => presence(powerMonitor.getSystemIdleTime() >= AWAY_S), 5000)
  const gone = () => presence(true)
  const back = () => presence(false)
  powerMonitor.on('lock-screen', gone)
  powerMonitor.on('unlock-screen', back)
  powerMonitor.on('suspend', gone)
  powerMonitor.on('resume', back)

  let frontTimer: ReturnType<typeof setInterval> | undefined
  let lastFront = ''
  const watchFront = (on: boolean): void => {
    clearInterval(frontTimer)
    frontTimer = undefined
    lastFront = ''
    if (!on) return
    const tick = (): void => {
      void frontName().then((name) => {
        if (win.isDestroyed() || !name || name === lastFront) return
        lastFront = name
        win.webContents.send(IPC.front, name)
      })
    }
    tick()
    frontTimer = setInterval(tick, 15_000)
  }
  watchFront(getSave().settings.watchApp)
  win.once('closed', () => {
    powerMonitor.off('lock-screen', gone)
    powerMonitor.off('unlock-screen', back)
    powerMonitor.off('suspend', gone)
    powerMonitor.off('resume', back)
    clearInterval(presenceTimer)
    clearInterval(frontTimer)
  })
})

app.on('window-all-closed', () => app.quit())
