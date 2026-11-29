import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { HardwareBridge, type BridgeConfig } from './hardware'
import { debugPanel } from './debug-profile'

export function openHardware() {
  const path = join(app.getPath('userData'), 'hardware.json')
  let config: BridgeConfig = { host: '', port: 8765, device: '', key: '' }
  if (existsSync(path)) {
    const data = JSON.parse(readFileSync(path, 'utf8'))
    config = { ...config, host: data.host, port: data.port, device: data.device,
      key: data.key ? safeStorage.decryptString(Buffer.from(data.key, 'base64')) : '' }
  }
  return new HardwareBridge(config, next => {
    if (next.key && (!safeStorage.isEncryptionAvailable() ||
        (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text'))) throw Error('请先启用系统密钥存储')
    const key = next.key ? safeStorage.encryptString(next.key).toString('base64') : ''
    writeFileSync(path + '.tmp', JSON.stringify({ ...next, key }), { mode: 0o600 })
    renameSync(path + '.tmp', path)
  }, debugPanel)
}
