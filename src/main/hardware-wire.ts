import { createHmac, timingSafeEqual } from 'node:crypto'

export interface Frame {
  v: 1
  type: string
  id: number
  session: string
  stateVersion: number
  body: string
  mac?: string
}
export function frame(type: string, id: number, session: string, version: number, payload: object): Frame {
  return { v: 1, type, id, session, stateVersion: version, body: JSON.stringify(payload) }
}
export function mac(key: string, direction: 'pc' | 'esp', nonce: string, f: Frame): string {
  return createHmac('sha256', key).update([direction, nonce, f.v, f.type, f.id, f.session, f.stateVersion, f.body].join('\n')).digest('hex')
}
export function verified(expected: string, actual: unknown) {
  return typeof actual === 'string' && /^[a-f0-9]{64}$/.test(actual) && timingSafeEqual(Buffer.from(expected), Buffer.from(actual))
}
export function decode(text: string): Frame {
  const f = JSON.parse(text)
  if (f?.v !== 1 || !/^[a-z_]{1,24}$/.test(f.type) || typeof f.type !== 'string' ||
      !Number.isSafeInteger(f.id) || f.id < 1 || f.id > 0xffffffff ||
      typeof f.session !== 'string' || !/^[a-f0-9]{32}$/.test(f.session) ||
      !Number.isSafeInteger(f.stateVersion) || f.stateVersion < 0 || f.stateVersion > 0xffffffff ||
      typeof f.body !== 'string' || f.body.length > 2048) throw Error('无效协议消息')
  return f
}
