export type HardwareAction = 'status' | 'start' | 'stop' | 'pair' | 'unpair' | 'show' | 'hide' | 'play_animation'
export interface HardwareRequest {
  action: HardwareAction
  host?: string
  port?: number
  device?: string
  activity?: string
}
export interface HardwareStatus {
  addresses: string[]
  host: string
  port: number
  running: boolean
  device: string
  connected: boolean
  screen: string
  testMode: boolean
  logs: string[]
  activities: string[]
  pairingKey?: string
}
