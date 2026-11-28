import { app } from 'electron'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

export const debugPanel = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL && process.env.TAITAI_DEBUG === '1'
if (debugPanel) {
  const dir = join(app.getPath('appData'), 'Taitai-Developer-Sandbox')
  mkdirSync(dir, { recursive: true })
  app.setPath('userData', dir)
}
