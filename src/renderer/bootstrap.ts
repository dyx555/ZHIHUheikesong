import type { SaveData } from '../shared/save'

/** All eager UI modules receive an initialized store, without top-level await in the module graph. */
export async function bootstrap(): Promise<void> {
  const initial: SaveData = await window.qqpet.load()
  window.__qqpetInitialSave = initial
  if (import.meta.env.DEV && window.taitaiDebug) {
    const now = Date.now.bind(Date)
    Date.now = () => now() + Number(initial.saveJsonData.debugOffset || 0)
  }
  if (window.qqpet.hardware) document.documentElement.setAttribute('data-away', '')
  await import('./main')
  if (import.meta.env.DEV && window.taitaiDebug) await import('./debug-panel')
}

void bootstrap().catch((error: unknown) => {
  console.error('植间 TaiTai 苔苔启动失败', error)
  const message = document.createElement('div')
  message.setAttribute('role', 'alert')
  message.style.cssText = 'padding:16px;background:white;color:#900;font:14px sans-serif'
  message.textContent = `植间 TaiTai 苔苔启动失败：${error instanceof Error ? error.message : String(error)}`
  document.body.appendChild(message)
})
