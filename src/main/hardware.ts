import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { isIPv4 } from 'node:net'
import { WebSocketServer, WebSocket } from 'ws'
import animations from '../../firmware/taitai/animations.json' with { type: 'json' }
import { decode, frame, mac, verified } from './hardware-wire.ts'
import type { HardwareRequest, HardwareStatus } from '../shared/hardware'

export interface BridgeConfig { host: string; port: number; device: string; key: string; enabled?: boolean; keyUnavailable?: boolean }
const token = () => randomBytes(16).toString('hex')
const ipNumber = (ip: string) => ip.split('.').reduce((n, b) => (n << 8) | Number(b), 0)
const privateIPv4 = (ip: string) => isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
function lan() {
  return Object.values(networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal &&
    privateIPv4(i.address)).flatMap(i => i ? [i] : [])
}
export function displayState(data: Record<string,string>) {
  let life
  try { life = JSON.parse(data.life || '{}') } catch { /* Legacy or damaged checkpoint. */ }
  const phase = ['wish','waiting','traveling','finished'].includes(life?.phase) ? life.phase : 'none'
  const kind = life?.current?.kind
  const activity = ['wish','waiting','traveling'].includes(phase) ? 'travel_ready' :
    typeof kind === 'string' && Object.hasOwn(animations, kind) ? kind : 'idle'
  const outfits = ['hat','head','scarf','bag','hand','accessory'].map(s => data['wear.'+s])
    .filter(id => typeof id === 'string' && /^taitai-[a-z]{1,24}$/.test(id))
  return { character: 'taitai', activity, outfits, phase, space: ['home','travel'].includes(data.space) ? data.space : 'desktop' }
}

export class HardwareBridge {
  private server?: WebSocketServer
  private peer?: WebSocket
  private session = ''
  private nonce = ''
  private sequence = 0
  private version = 1
  private state = displayState({})
  private outfitUpdates: { outfits: string[]; signal: 'outfit_changed' | 'outfit_restore' }[] = []
  private dirty = false
  private screen = ''
  private logs: string[] = []
  private busy = false
  private pending?: { id: number; version: number; finish: (error?: Error) => void }
  private config: BridgeConfig
  private persist: (config: BridgeConfig) => void
  private ready = false
  private prepared = ''
  private bound = 0
  private deadline: number
  private mark: (mode: string) => void
  private marker: string
  private timedBlackout = false
  private get safeDesktop() { return performance.now() >= this.deadline }

  constructor(config: BridgeConfig, persist: (config: BridgeConfig) => void, prior = '', mark: (mode: string) => void = () => {}) {
    this.config = config
    this.persist = persist
    this.deadline = prior === '' ? 0 : prior === 'bounded' ? performance.now() + 12000 : Infinity
    this.marker = prior
    this.mark = mark
    if (config.keyUnavailable) this.log('系统无法读取配对密钥；请恢复密钥或在确认租约安全后重新配对')
  }
  restoreListener() {
    if (this.config.enabled) void this.start(this.config.host,this.config.port).catch(() => this.log('请在硬件管理重新选择本机网卡'))
  }
  private log(message: string) {
    this.logs.push(new Date().toLocaleTimeString() + ' ' + message)
    if (this.logs.length > 60) this.logs.shift()
  }
  private save(next: BridgeConfig) { this.persist(next); this.config = next }
  private status(): HardwareStatus {
    if (this.marker && this.safeDesktop) {
      this.mark('')
      this.marker = ''
    }
    const addresses = lan().map(i => i.address)
    return { addresses, host: this.config.host || addresses[0] || '', port: this.config.port, running: !!this.server,
      device: this.config.device, connected: this.ready, screen: this.screen, session: this.ready ? this.session : '',
      safeDesktop: this.safeDesktop, logs: this.logs.slice().reverse() }
  }
  update(data: Record<string,string>) {
    const next = displayState(data)
    if (JSON.stringify(next) === JSON.stringify(this.state)) return
    if (this.peer && next.outfits.join(',') !== this.state.outfits.join(',')) {
      const signal = next.outfits.some(id => !this.state.outfits.includes(id)) ? 'outfit_changed' : 'outfit_restore'
      this.outfitUpdates.push({ outfits: next.outfits, signal })
    }
    this.state = next
    this.dirty = true
    this.sync()
  }
  private sync() {
    if (!this.peer || this.busy || this.pending) return
    const peer = this.peer
    const outfit = this.ready ? this.outfitUpdates.shift() : undefined
    if (!this.dirty && !outfit) return
    this.dirty = !!outfit && outfit.outfits.join(',') !== this.state.outfits.join(',')
    const body = outfit ? { ...this.state, outfits: outfit.outfits, [outfit.signal]: true } : this.state
    const label = outfit ? 'sync_state · ' + outfit.signal : 'sync_state'
    this.version++
    void this.command('sync_state', body, label).then(() => {
      if (this.peer !== peer || this.ready) return
      this.ready = true
      this.sync()
    }).catch(() => peer.terminate())
  }
  stop() {
    const server = this.server
    this.server = undefined
    for (const ws of server?.clients ?? []) ws.terminate()
    server?.close()
    this.disconnect()
  }
  private disconnect() {
    this.ready = false
    this.prepared = ''
    this.peer = undefined
    this.outfitUpdates.length = 0
    this.screen = ''
    this.pending?.finish(Error('设备已断开'))
  }
  private async start(host: string, port: number) {
    const nic = lan().find(i => i.address === host)
    if (!nic || !Number.isInteger(port) || port < 1024 || port > 65535) throw Error('请选择私有网卡地址和 1024–65535 端口')
    if (this.server) throw Error('请先停止当前服务')
    const server = new WebSocketServer({ host, port, path: '/taitai', maxPayload: 4096, perMessageDeflate: false,
      verifyClient: ({ req, origin }: Parameters<WebSocket.VerifyClientCallbackSync>[0]) => {
        const ip = req.socket.remoteAddress || ''
        return !origin && privateIPv4(ip) && ((ipNumber(ip) ^ ipNumber(host)) & ipNumber(nic.netmask)) === 0 &&
          !!this.config.key && server.clients.size < 4
      } })
    this.server = server
    server.on('connection', ws => this.accept(ws))
    server.on('error', () => this.log('监听发生错误'))
    try {
      await new Promise<void>((ok, fail) => { server.once('listening', ok); server.once('error', fail) })
      this.save({ ...this.config, host, port, enabled:true })
      this.log('服务已启动')
    } catch (e) { this.stop(); throw e }
  }
  private accept(ws: WebSocket) {
    const session = token()
    let last = performance.now(), received = 0
    const timer = setInterval(() => { if (performance.now()-last > (this.peer === ws ? 16000 : 4000)) ws.terminate() }, 1000)
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearInterval(timer)
      if (this.peer === ws) { this.disconnect(); this.log('设备已断开') }
    })
    ws.send(JSON.stringify(frame('hello', 1, session, 0, {})))
    ws.on('message', (raw, binary) => {
      try {
        if (binary || ws.readyState !== WebSocket.OPEN) throw Error()
        const f = decode(raw.toString())
        const body = JSON.parse(f.body)
        if (f.session !== session || !body || typeof body !== 'object' || Array.isArray(body)) throw Error()
        const hello = this.peer !== ws
        const nonce = hello ? body.nonce : this.nonce
        if (!this.config.key || typeof nonce !== 'string' || !/^[0-9a-f]{32}$/.test(nonce) ||
            !verified(mac(this.config.key, 'esp', nonce, f), f.mac)) throw Error()
        if (f.id <= received) return
        received = f.id
        if (hello) {
          if (this.peer || f.type !== 'hello' || f.stateVersion !== 0 || body.protocol !== 2 || body.device !== this.config.device) throw Error()
          this.timedBlackout = body.boundedBlackout === true
          this.peer = ws
          this.session = session
          this.nonce = nonce
          this.sequence = 1
          this.log('设备已认证')
          this.dirty = true
          this.sync()
        } else if (f.type === 'heartbeat' && typeof body.visible === 'boolean' && ['mock','uart'].includes(body.driver)) {
          const reply = frame('heartbeat', ++this.sequence, session, this.version, { replyTo: f.id })
          reply.mac = mac(this.config.key, 'pc', nonce, reply)
          ws.send(JSON.stringify(reply))
          this.screen = body.driver + (body.visible ? ' · 已显示' : ' · 已隐藏')
        } else if (f.type === 'ack' && Number.isSafeInteger(body.replyTo) && typeof body.ok === 'boolean') {
          if (this.pending?.id === body.replyTo && this.pending?.version === f.stateVersion)
            this.pending.finish(body.ok ? undefined : Error('设备拒绝指令'))
        } else if (f.type === 'error' && typeof body.code === 'string') { this.log('设备上报异常'); ws.terminate() }
        else throw Error()
        last = performance.now()
      } catch { this.log('拒绝无效连接或消息'); ws.terminate() }
    })
  }
  private command(type: string, body: object, label = type) {
    const ws = this.peer
    if (!ws || this.pending) return Promise.reject(Error(ws ? '设备正在处理上一条指令' : '设备未连接'))
    const f = frame(type, ++this.sequence, this.session, this.version, body)
    f.mac = mac(this.config.key, 'pc', this.nonce, f)
    const bytes = JSON.stringify(f)
    return new Promise<void>((resolve, reject) => {
      const retry = setTimeout(() => { if (ws.readyState === WebSocket.OPEN) ws.send(bytes) }, 1500)
      const timeout = setTimeout(() => { ws.terminate(); finish(Error('设备确认超时')) }, 3500)
      const finish = (error?: Error) => {
        clearTimeout(retry); clearTimeout(timeout)
        this.pending = undefined
        this.log(label + (error ? ' · '+error.message : ' · 已确认'))
        if (error) reject(error); else resolve()
        if (!error) this.sync()
      }
      this.pending = { id: f.id, version: f.stateVersion, finish }
      ws.send(bytes)
    })
  }
  async handle(r: HardwareRequest): Promise<HardwareStatus> {
    if (r?.action === 'status') return this.status()
    if (this.busy) throw Error('请等待当前操作完成')
    this.busy = true
    try {
      switch (r?.action) {
        case 'start': await this.start(r.host ?? '', r.port ?? 0); break
        case 'stop': this.save({...this.config, enabled:false}); this.stop(); this.log('服务已停止'); break
        case 'pair': {
          if (this.config.device || typeof r.device !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(r.device)) throw Error('请先解除已有配对，并填写有效设备 ID')
          const key = randomBytes(32).toString('hex')
          this.save({ ...this.config, device: r.device, key })
          return { ...this.status(), pairingKey: key }
        }
        case 'unpair':
          if (!this.safeDesktop) throw Error('请先确认原设备黑屏')
          this.save({ ...this.config, enabled:false, keyUnavailable:false, device: '', key: '' })
          for (const ws of this.server?.clients ?? []) ws.terminate()
          this.disconnect()
          break
        case 'prepare': case 'grant': case 'revoke': {
          if (!this.ready || !this.peer || this.session !== r.session) throw Error('小屋离线或会话已变化')
          if (!r.tx || !/^[a-f0-9-]{36}$/.test(r.tx)) throw Error('无效迁移编号')
          const peer = this.peer
          while (this.pending && this.peer === peer) await new Promise(ok => setTimeout(ok, 10))
          if (this.peer !== peer) throw Error('小屋连接已变化')
          if (r.action === 'grant') {
            if (this.prepared !== r.tx || performance.now() >= this.bound) throw Error('准备授权已失效')
            this.prepared = ''
            const mode = this.timedBlackout ? 'bounded' : 'ack'
            if (this.marker !== mode) this.mark(mode)
            this.marker = mode
            this.deadline = this.timedBlackout ? this.bound : Infinity
          }
          this.version++
          await this.command(r.action, {tx: r.tx, leaseMs: 10000, activity: this.state.activity, outfits: this.state.outfits})
          if (this.peer !== peer) throw Error('小屋连接已变化')
          if (r.action === 'prepare') {
            this.prepared = r.tx
            // Firmware starts its clock before sending the prepare ACK.
            this.bound = performance.now() + 12000
          }
          if (r.action === 'revoke') {
            this.prepared = ''
            if (this.marker) this.mark('')
            this.marker = ''
            this.deadline = 0
          }
          break
        }
        default: throw Error('未知操作')
      }
      return this.status()
    } finally { this.busy = false; this.sync() }
  }
}
