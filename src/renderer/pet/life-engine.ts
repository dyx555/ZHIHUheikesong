/** Local wall-clock milliseconds. The host supplies weather, randomness and event storage. */
export const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
export type Trait = 'curiosity' | 'activity' | 'creativity' | 'sociability' | 'solitude'
export interface Routine {
  label: string
  minutes: [number, number]
  pose: 'rest' | 'normal' | 'walk' | 'play'
  place: string
  energy: number
  traits: Trait[]
  result: string
}
export const routines = {
  rest: { label: '休息', minutes: [10, 25], pose: 'rest', place: '家里', energy: 20, traits: ['solitude'], result: '恢复了精神' },
  sleep: { label: '睡觉', minutes: [60, 150], pose: 'rest', place: '卧室', energy: 50, traits: ['solitude'], result: '睡了一个好觉' },
  idle: { label: '发呆', minutes: [5, 12], pose: 'normal', place: '窗边', energy: 8, traits: ['solitude'], result: '静静看了一会儿窗外' },
  read: { label: '阅读', minutes: [15, 35], pose: 'normal', place: '书桌', energy: -5, traits: ['curiosity', 'solitude'], result: '读完了一个章节' },
  study: { label: '学习', minutes: [15, 30], pose: 'normal', place: '书桌', energy: -10, traits: ['curiosity'], result: '记下了新知识' },
  paint: { label: '绘画', minutes: [15, 40], pose: 'play', place: '画桌', energy: -8, traits: ['creativity'], result: '完成了一幅小画' },
  play: { label: '娱乐', minutes: [8, 20], pose: 'play', place: '客厅', energy: -10, traits: ['sociability', 'activity'], result: '玩得很开心' },
  walk: { label: '散步', minutes: [10, 25], pose: 'walk', place: '小路', energy: -12, traits: ['activity'], result: '沿着小路走了一圈' },
  explore: { label: '探索', minutes: [15, 30], pose: 'walk', place: '公园', energy: -16, traits: ['curiosity', 'activity'], result: '发现了一条小径' },
  garden: { label: '照料植物', minutes: [8, 18], pose: 'play', place: '阳台', energy: -5, traits: ['solitude', 'creativity'], result: '检查叶片，给盆栽浇了水' },
} satisfies Record<string, Routine>
export type Kind = keyof typeof routines
export const kinds = Object.keys(routines) as Kind[]
export interface Profile { traits: Record<Trait, number>; interests: Kind[] }
export const personalities: { name: string; profile: Profile }[] = [
  { name: '好奇的探索者', profile: { traits: { curiosity: 95, activity: 90, creativity: 40, sociability: 70, solitude: 20 }, interests: ['explore', 'walk'] } },
  { name: '安静的读书人', profile: { traits: { curiosity: 75, activity: 20, creativity: 40, sociability: 25, solitude: 95 }, interests: ['read', 'study'] } },
  { name: '细心的创作者', profile: { traits: { curiosity: 50, activity: 45, creativity: 95, sociability: 45, solitude: 70 }, interests: ['paint', 'garden'] } },
]
type TravelPhase = 'none' | 'wish' | 'waiting' | 'traveling' | 'finished'
export const travelWishText = '我想出去旅行，可以出发吗？'

export interface LifeState {
  profile: number
  energy: number
  cursor: number
  current: { kind: Kind; start: number; end: number } | null
  recent: Kind[]
  phase: TravelPhase
  wish: { remindAt: number; expires: number } | null
  tripPausedMs: number
  tripStart: number
  lastReturn: number
  nextWish: number
  serial: number
}
export interface LifeEvent {
  id: string
  type: Kind | 'wish' | 'confirm' | 'depart' | 'encounter' | 'return' | 'defer' | 'decline' | 'offline'
  start: number
  end: number
  place: string
  content: string
  result: string
  items: string[]
  importance: 1 | 2 | 3
  source: 'autonomous' | 'user' | 'user-trip'
}
export interface Environment { allowedHere?: (kind: Kind) => boolean; outdoor: boolean; visits: readonly { name: string; value: number }[] }
export function newLife(now: number, random = Math.random): LifeState {
  return { profile: Math.floor(random() * personalities.length), energy: 72, cursor: now, recent: [], current: null,
    phase: 'none', wish: null, tripStart: 0, tripPausedMs: 0, lastReturn: 0, nextWish: now + 15 * MINUTE, serial: 0 }
}
export function activityWeight(kind: Kind, state: LifeState, now: number, env: Environment): number {
  const rule: Routine = routines[kind]
  const profile = personalities[state.profile].profile
  const hour = new Date(now).getHours()
  const night = hour < 7 || hour >= 22
  let w = 0.25 + rule.traits.reduce((sum, k) => sum + profile.traits[k] / 100, 0) / rule.traits.length
  if (profile.interests.includes(kind)) w *= 4
  if (kind === 'sleep') w *= night ? 100 : 0.04
  if (kind === 'rest' && state.energy < 35) w *= 20
  if (rule.energy < 0 && state.energy < 35) w *= 0.2
  if (rule.pose === 'walk' && (!env.outdoor || night)) w *= 0.05
  if (state.recent[0] === kind) w *= 0.08
  else if (state.recent.includes(kind)) w *= 0.5
  return w
}
export class LifeEngine {
  readonly state: LifeState
  private emit: (e: LifeEvent) => void
  private random: () => number

  constructor(state: LifeState, emit: (e: LifeEvent) => void, random = Math.random) {
    this.state = state
    this.emit = emit
    this.random = random
  }

  private event(type: LifeEvent['type'], start: number, end: number, place: string, content: string, result: string,
    source: LifeEvent['source'] = 'autonomous', items: string[] = [], importance: LifeEvent['importance'] = 1): void {
    this.emit({ id: 'life-' + ++this.state.serial, type, start, end, place, content, result, items, source, importance })
  }

  /** Preserve remaining durations across a wall-clock correction. Historical events stay immutable. */
  clock(now: number): void {
    const s = this.state
    const delta = now - s.cursor
    if (delta >= 0) return
    if (s.current) {
      s.current.start += delta
      s.current.end += delta
    }
    if (s.phase === 'traveling') s.tripStart += delta
    if (s.lastReturn) s.lastReturn += delta
    s.nextWish += delta
    if (s.wish) {
      s.wish.remindAt += delta
      s.wish.expires += delta
    }
    s.cursor = now
  }

  private finishActivity(at: number): void {
    const s = this.state
    const a = s.current
    if (!a) return
    const rule = routines[a.kind]
    const fraction = Math.min(1, Math.max(0, (at - a.start) / (a.end - a.start)))
    s.energy = Math.max(0, Math.min(100, s.energy + rule.energy * fraction))
    this.event(a.kind, a.start, at, rule.place, rule.label, at < a.end ? '收拾行李，准备出发' : rule.result)
    s.recent = [a.kind, ...s.recent.slice(0, 2)]
    s.current = null
  }

  private considerWish(at: number, env: Environment): void {
    const s = this.state
    if (s.wish || at < s.nextWish) return
    s.nextWish = at + HOUR
    const hour = new Date(at).getHours()
    if (hour < 7 || hour >= 22 || s.energy < 25 || s.current?.kind === 'sleep') return
    const { traits: t, interests } = personalities[s.profile].profile
    const month = new Date(at).getMonth()
    const mild = [2, 3, 4, 8, 9, 10].includes(month)
    const away = s.lastReturn ? Math.min(1, (at - s.lastReturn) / (3 * DAY)) : 1
    const chance = (0.12 + (t.curiosity + t.activity + t.creativity / 2 + t.sociability - t.solitude) / 700
      + (interests.includes('explore') ? 0.15 : 0) + 0.15 * away + Math.min(0.1, env.visits.length / 100)) *
      (env.outdoor ? 1 : 0.5) * (mild ? 1.15 : 0.9) * (s.energy / 150 + 0.45)
    if (this.random() >= chance) return
    this.requestWish(at)
  }

  requestWish(at: number): void {
    const s = this.state
    if (s.wish || s.phase === 'traveling') return
    s.phase = 'wish'
    s.wish = { remindAt: at, expires: at + DAY }
    this.event('wish', at, at, '', travelWishText, '提出旅行意愿', 'autonomous', [], 2)
  }

  advance(now: number, env: Environment): void {
    const s = this.state
    this.clock(now)
    if (s.phase === 'traveling') {
      s.cursor = now
      return
    }
    if (s.wish && now >= s.wish.expires) {
      s.phase = 'none'
      s.wish = null
      s.nextWish = now + HOUR
    }
    let at = s.cursor
    if (s.current && s.current.end <= now) {
      at = s.current.end
      this.finishActivity(at)
    }
    if (!s.current && at < now - 8 * HOUR) {
      this.event('offline', at, now - 8 * HOUR, '家里', '离线生活', '按日常作息度过')
      at = now - 8 * HOUR
    }
    while (!s.current) {
      const weights = kinds.map(k => env.allowedHere && !env.allowedHere(k) ? 0 : activityWeight(k, s, at, env))
      if (!weights.some(w => w > 0)) { s.cursor = now; return }
      let pick = this.random() * weights.reduce((a, b) => a + b, 0)
      const kind = kinds[weights.findIndex(w => (pick -= w) < 0)] ?? 'idle'
      const [min, max] = routines[kind].minutes
      const end = at + (min + Math.floor(this.random() * (max - min + 1))) * MINUTE
      s.current = { kind, start: at, end }
      this.considerWish(at, env)
      if (end <= now) {
        this.finishActivity(end)
        at = end
      }
    }
    s.cursor = now
  }

  reminder(now: number, quiet: boolean): string | null {
    const s = this.state
    if (quiet || s.phase !== 'wish' || !s.wish || now < s.wish.remindAt || now >= s.wish.expires) return null
    s.phase = 'waiting'
    return travelWishText
  }

  respond(action: 'defer' | 'decline', now: number): void {
    const s = this.state
    if (!s.wish) return
    this.event(action, now, now, '', travelWishText, action === 'defer' ? '稍后提醒' : '留在家里', 'user')
    if (action === 'defer') {
      s.phase = 'wish'
      s.wish.remindAt = now + 4 * HOUR
      s.wish.expires = s.wish.remindAt + DAY
    } else {
      s.phase = 'none'
      s.wish = null
      s.nextWish = now + DAY
    }
  }

  depart(city: string, now: number): void {
    if (this.state.phase === 'traveling') return
    this.finishActivity(now)
    const reason = this.state.wish ? '同意旅行意愿' : '主动安排旅行'
    this.event('confirm', now, now, city, reason, '同意出发', 'user', [], 2)
    this.event('depart', now, now, city, '出发旅行', '踏上旅途', 'user-trip', [], 2)
    Object.assign(this.state, { phase: 'traveling', tripStart: now, tripPausedMs: 0, cursor: now, current: null, wish: null })
  }

  arrive(city: string, at: number, encounter: string | null, items: string[], photo?: string): void {
    const s = this.state
    if (s.phase !== 'traveling') return
    if (encounter) this.event('encounter', at, at, city, encounter, items.length ? '获得纪念品' : '发现当地见闻', 'user-trip', items, 2)
    this.event('return', s.tripStart, at, city, encounter ? '旅行归来' : '提前结束旅行',
      photo ? '寄回明信片 ' + photo : '回到家中', 'user-trip', [], 3)
    Object.assign(s, { phase: 'finished', cursor: at, lastReturn: at, nextWish: at + DAY })
  }
}
