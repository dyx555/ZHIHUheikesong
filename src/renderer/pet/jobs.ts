import { spaces } from './spaces'
import { openEmail } from '../ui/email'
import { floatMood } from '../ui/float'
import { windowView } from '../ui/window-view'
import { advanceLife, life, saveLife } from './life'
import { MINUTE } from './life-engine'
import { advanceTask, elapsed, stopTask, startTask, type Task } from './activity'
import { tripBack } from './ai'
import { isBuddy, takePhoto } from './album'
import PROVINCES from './data/travel.json'
import { addGood } from './goods'
import POOLS from './data/pool.json'
import { parseGood } from './data/goods'
import { travelLetter } from './writing'
import { speak } from './pet'
import { rand } from './rand'
import { activity, info, luck, save, setInfo, update } from './store'

export { PROVINCES }

type Province = (typeof PROVINCES)[number]

/** Counts a visit; true for a province never visited before. */
function visit(name: string): boolean {
  const list = save.gameSaveDatas.travel_china
  const old = list.find((t) => t.name === name)
  update('gameSaveDatas', { travel_china: old ? list.map((t) => (t === old ? { name, value: t.value + 1 } : t)) : [...list, { name, value: 1 }] })
  return !old
}

/** An encounter brings a random good back: from the better pool for a new province. */
function souvenir(isNew: boolean): string {
  const pool = POOLS[isNew ? 1 : 2].filter((id) => !['_yb', '_ybCut', '_health', '_growthCut'].includes(id))
  const g = parseGood(pool[rand(0, pool.length - 1)])
  addGood(g.type, g.id, 1)
  if (!save.settings.quiet) windowView({ title: '旅游奇遇~~', msg: '带回物品~~', goods: [g] })
  return g.id
}

function back(p: Province, early: boolean): void {
  const isNew = visit(p.name)
  void floatMood(20)
  setInfo('mood', Math.min(info.mood + 20, 1000))
  const e = p.extraordinaryEncounter[rand(0, p.extraordinaryEncounter.length - 1)]
  speak({ s: e.tolk, b: e.submitText, now: true, ai: tripBack(p.name) }, 'speak', { animation: 'travel_return' })
  const items = early ? [souvenir(isNew)] : []
  const at = Math.min(Date.now(), life().state.tripStart + life().state.tripPausedMs + 60 * MINUTE)
  const shot = takePhoto(p.name, at)
  life().arrive(p.name, at, e.tolk.replace(/\[host]/g, info.host), items, shot?.id)
  saveLife()
  travelLetter(at, p.name, shot?.id)
  if (!shot) {
    speak({ s: '我把这趟旅行写成信啦。', b: '读信', ai: false }, 'speak', { ok: openEmail, animation: 'write' })
    return
  }
  const s = isBuddy(shot.id) ? '[host]，我在路上遇到了旅游搭子，一起拍了张合照，寄到邮箱啦~' : `[host]，我在${p.name}拍了张明信片寄给你，快去邮箱看看吧~`
  speak({ s, b: '这就去', ai: false }, 'speak', { ok: openEmail })
}

/** An hour in a random province; a lucky pet comes back early from an encounter. */
export async function travel(): Promise<void> {
  if (activity('trip')) return
  if (save.settings.paused) return speak({ s: '恢复成长后就可以出发啦~', now: true }, 'speak')
  const p = PROVINCES[Math.floor(Math.random() * PROVINCES.length)]
  if (!p) return
  if (spaces) {
    try { await spaces.move('travel', 'user') }
    catch (error) { windowView({title: '旅行出发', msg: String(error)}); return }
    if (activity('trip') || save.settings.paused) return
  }
  const now = Date.now()
  advanceLife(now)
  life().depart(p.name, now)
  saveLife()
  startTask(tripTask(p), p.name)
  speak({ s: `[host]，我开始去${p.name}了哦~`, now: true }, 'speak')
}

const tripTask = (p: Province): Task => ({
  key: 'trip',
  minutes: 60,
  early: (done) => done > 55 && rand(0, 1000 - luck() * 10) <= 10,
  end: (e) => back(p, e),
})

export function resumeTask(): void {
  const value = activity('trip')
  if (!value) return
  const province = PROVINCES.find((p) => p.name === value)
  if (!province) return update('activeOption', { trip: null })
  const t = tripTask(province)
  const now = Date.now()
  const engine = life(now)
  if (engine.state.phase !== 'traveling') {
    // An existing stage-one trip is already authorized. Its checkpoint is in seconds.
    const done = Math.min(t.minutes, Math.max(0, Number(save.saveJsonData.activity) || 0))
    const checkpoint = save.nowTimeLine > 0 ? Math.min(now, save.nowTimeLine * 1000) : now
    Object.assign(engine.state, { phase: 'traveling', current: null, wish: null,
      tripStart: checkpoint - done * MINUTE, cursor: checkpoint })
  }
  engine.clock(now)
  engine.state.cursor = now
  startTask(t, value, Math.min(t.minutes, (now - engine.state.tripStart - engine.state.tripPausedMs) / MINUTE))
  saveLife()
}

/** The original single slot still owns completion, encounters and rewards. */
export function syncTrip(now: number): void {
  if (!activity('trip')) return
  const engine = life(now)
  engine.clock(now)
  const delta = now - engine.state.cursor
  if (save.settings.paused) engine.state.tripPausedMs += delta
  engine.state.cursor = now
  const due = (now - engine.state.tripStart - engine.state.tripPausedMs) / MINUTE
  if (due > elapsed() || due >= 60) advanceTask(Math.max(0, due - elapsed()))
  saveLife()
}

export function cancelTrip(): void {
  const city = activity('trip')
  if (!city) return
  const now = Date.now()
  syncTrip(now)
  if (stopTask() === 'trip') {
    life().arrive(city, now, null, [])
    saveLife()
    travelLetter(now, city)
    speak({ s: '我写了一封返程信。', b: '读信', ai: false }, 'speak', { ok: openEmail, animation: 'write' })
  }
  advanceLife(now)
}
