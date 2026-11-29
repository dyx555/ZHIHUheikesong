import type { HardwareRequest, HardwareStatus } from '../../shared/hardware'
import { div, panelButton, typeable } from './dom'

export function hardwarePage() {
  const host = document.createElement('select')
  const animation = document.createElement('select')
  const port = typeable(document.createElement('input'))
  port.type = 'number'
  const device = typeable(document.createElement('input'))
  device.value = 'taitai-test'
  const key = typeable(document.createElement('input'))
  key.readOnly = true
  const pairInfo = div('', '一次性配对密钥（复制到固件配置）', key)
  pairInfo.hidden = true
  const info = div('setting-value'), message = div('setting-value'), logs = div('seeValue')
  const label = (name: string, input: HTMLElement) => {
    input.setAttribute('aria-label',name)
    return div('childrenIn fC', name, input)
  }
  let initialized = false, active = true, busy = false, generation = 0
  const render = (s: HardwareStatus) => {
    if (Array.from(host.options, o => o.value).join() !== s.addresses.join()) {
      const previous = host.value
      host.replaceChildren()
      for (const ip of s.addresses) host.add(new Option(ip, ip))
      if (s.addresses.includes(previous)) host.value = previous
      else if (s.addresses.includes(s.host)) host.value = s.host
    }
    if (!initialized) {
      port.value = String(s.port)
      for (const id of s.activities) animation.add(new Option(id,id))
      initialized = true
    }
    info.textContent = [s.running ? '服务运行中' : '服务已停止', s.device ? '已配对 ' + s.device : '未配对',
      s.connected ? '在线 ' + s.screen : '离线', s.testMode ? '独立测试档案' : '显示测试仅在独立开发档案开放'].join(' · ')
    logs.replaceChildren(...s.logs.map(line => div('',line)))
    if (s.pairingKey) { key.value = s.pairingKey; pairInfo.hidden = false }
    if (!s.device) { key.value = ''; pairInfo.hidden = true }
    start.disabled = s.running || !s.addresses.length
    stop.disabled = !s.running
    pair.disabled = !!s.device
    unpair.disabled = !s.device
    play.disabled = show.disabled = !s.testMode || !s.connected
    hide.disabled = !s.connected
    host.disabled = port.disabled = s.running
  }
  async function run(request: HardwareRequest) {
    if (busy || !active) return
    const mutation = request.action !== 'status'
    if (mutation) { busy = true; generation++ }
    const current = generation
    try {
      const state = await window.qqpet.hardware!(request)
      if (active && current === generation) {
        render(state)
        if (request.action !== 'status') message.textContent = '操作完成'
      }
    } catch (e) { if (active && current === generation) message.textContent = String(e) }
    finally { if (mutation) busy = false }
  }
  const action = (label: string, request: () => HardwareRequest) => panelButton('panel-button', () => void run(request()), label)
  const start = action('启动服务', () => ({ action: 'start', host: host.value, port: Number(port.value) }))
  const stop = action('停止服务', () => ({ action: 'stop' }))
  const pair = action('生成配对密钥', () => ({ action: 'pair', device: device.value }))
  const unpair = action('解除配对', () => ({ action: 'unpair' }))
  const play = action('测试动画', () => ({ action: 'play_animation', activity: animation.value }))
  const show = action('显示', () => ({ action: 'show' })), hide = action('隐藏', () => ({ action: 'hide' }))
  const element = div('childrenIn', info, label('电脑局域网地址',host), label('WebSocket 端口',port), start, stop,
    label('设备 ID',device), pair, unpair, pairInfo, label('测试活动',animation), play, show, hide, message, div('right_title','通信日志'), logs)
  void run({ action: 'status' })
  const timer = setInterval(() => void run({ action: 'status' }), 1500)
  return { element, close() { active = false; clearInterval(timer); key.value = '' } }
}
