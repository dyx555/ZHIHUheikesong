export type HardwareAction = 'status' | 'start' | 'stop' | 'pair' | 'unpair' | 'prepare' | 'grant' | 'revoke'
export interface HardwareRequest {
  action: HardwareAction
  host?: string
  port?: number
  device?: string
  tx?: string
  session?: string
}
export interface HardwareStatus {
  addresses: string[]
  host: string
  port: number
  running: boolean
  device: string
  connected: boolean
  screen: string
  session: string
  safeDesktop: boolean
  logs: string[]
  pairingKey?: string
}
