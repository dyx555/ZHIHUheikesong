import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { HardwareBridge, type BridgeConfig } from './hardware'

export function openHardware() {
  const path = join(app.getPath('userData'), 'hardware.json')
  let config: BridgeConfig = { host: '', port: 8765, device: '', key: '' }
  if (existsSync(path)) {
    const data = JSON.parse(readFileSync(path, 'utf8'))
    config = { ...config, enabled:data.enabled === true, host: data.host, port: data.port, device: data.device }
    if (data.key) {
      try { config.key = safeStorage.decryptString(Buffer.from(data.key, 'base64')) }
      catch { config.enabled = false; config.keyUnavailable = true }
    }
  }
  const marker = join(app.getPath('userData'), 'home-display.pending')
  const bridge = new HardwareBridge(config, next => {
    if (next.keyUnavailable) throw Error('系统无法读取原配对密钥，请先恢复系统密钥或安全解绑')
    if (next.key && (!safeStorage.isEncryptionAvailable() ||
        (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text'))) throw Error('请先启用系统密钥存储')
    const key = next.key ? safeStorage.encryptString(next.key).toString('base64') : ''
    writeFileSync(path + '.tmp', JSON.stringify({ ...next, key }), { mode: 0o600 })
    renameSync(path + '.tmp', path)
  }, existsSync(marker) ? readFileSync(marker, 'utf8') || 'ack' : '', mode => {
    if (mode) writeFileSync(marker, mode, {flush: true})
    else rmSync(marker, {force: true})
  })
  bridge.restoreListener()
  return bridge
}
