import type { CalendarDay } from '../../shared/ipc'
import { allGoods, type Good } from './data/goods'
import { rand } from './rand'
import { info, save, update } from './store'

/** saveJsonData.email entries, keyed by `d` (unix seconds); a deleted mail keeps only its keys. */
export interface Live {
  d: number
  /** Title. */
  l: string
  glb: Good[]
  /** Claimed. */
  r?: boolean
  /** What the pet says on claiming. */
  m?: string
  /** Mails generated here are sent once per key. */
  k?: string
  /** A travel photo, by album id. */
  p?: string
  body?: string
  read?: boolean
  favorite?: boolean
  souvenirs?: string[]
  at?: number
  e?: undefined
}
export type Mail = Live | { d: number; e: true; k?: string }

export function readMails(): Record<string, Mail> {
  const mails: Record<string, Mail> = JSON.parse(save.saveJsonData.email || '{}')
  for (const m of Object.values(mails)) {
    // Earlier photo mails had a message and an album id, but no reading view.
    if (!m.e && m.p && !m.body && !m.glb.length) {
      m.body = (m.m || m.l).replace(/\[host]/g, info.host)
      m.read = !!m.r
    }
  }
  return mails
}
const mailListeners = new Set<() => void>()
export function onMailChange(fn: () => void): () => void {
  mailListeners.add(fn)
  return () => mailListeners.delete(fn)
}
export function writeMails(mails: Record<string, Mail>): void {
  update('saveJsonData', { email: JSON.stringify(mails) })
  for (const fn of mailListeners) fn()
}

/** n different goods of a type, 1-3 of each. */
function some(type: 'food' | 'toy', n: number): Good[] {
  const all = allGoods(type)
  return Array.from({ length: n }, () => ({ ...all.splice(rand(0, all.length - 1), 1)[0], num: rand(1, 3) }))
}

/** A free key from now on; mails are keyed by their time. */
function slot(mails: Record<string, Mail>, at = Date.now()): number {
  let d = Math.floor(at / 1000)
  while (mails[d]) d++
  return d
}

/** Random food and toys, unless a mail with key `k` was ever sent. */
function send(mails: Record<string, Mail>, k: string, l: string, m: string): boolean {
  if (Object.values(mails).some((x) => x.k === k)) return false
  const d = slot(mails)
  mails[d] = { d, k, l, m, glb: [...some('food', 3), ...some('toy', 2)] }
  return true
}

export function insertLetter(mails: Record<string, Mail>, k: string, at: number, l: string, body: string, p?: string, souvenirs?: string[]): Live {
  const d = slot(mails, at)
  const letter: Live = { d, k, at, l, body, p, souvenirs, glb: [] }
  mails[d] = letter
  return letter
}

/** Welcome, birthday and holiday mails due today; true when any arrived. */
export function deliverMails(today?: CalendarDay): boolean {
  const mails = readMails()
  const now = new Date()
  const born = new Date(info.birthDay * 1000)
  const years = now.getFullYear() - born.getFullYear()
  const due: [k: string, l: string, m: string][] = []
  if (!Object.values(mails).some((m) => !m.e && !m.k?.startsWith('daily-'))) due.push(['welcome', '苔苔的见面礼', '[host]，欢迎回家！我是苔苔。右键点桌面上的我或任务栏托盘里的苔苔图标，就能打开菜单。选「聊一聊」和我说说话吧！'])
  if (years > 0 && now.getMonth() === born.getMonth() && now.getDate() === born.getDate())
    due.push([`birthday-${now.getFullYear()}`, `${info.name}的${years}周岁生日快乐！`, '[host]，今天是我的生日，谢谢你一直陪着我！'])
  const h = today?.holiday
  if (h?.off) due.push([`${now.getFullYear()}-${h.name}`, `${h.name}快乐！`, `[host]，${h.name}快乐！收到节日礼物啦~`])
  const sent = due.filter((m) => send(mails, ...m)).length > 0
  if (sent) writeMails(mails)
  return sent
}
