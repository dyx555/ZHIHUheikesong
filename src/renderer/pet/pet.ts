import { PetSwf } from '../swf/pet-swf'
import { openEmail } from '../ui/email'
import { floatMood } from '../ui/float'
import { retell, say } from '../ui/talk'
import { TALK, type Line } from './data/talk'
import { openTravel } from '../ui/travel'
import { syncTrip } from './jobs'
import { advanceLife, life, saveLife } from './life'
import { routines } from './life-engine'
import { IDLE, rephrase } from './ai'
import { dayStart, dateTalk, festival, greeting, loadCalendar } from './calendar'
import { tickTimed } from './goods'
import { settleWriting } from './writing'
import { deliverMails } from './mail'
import { Machine, type Pose } from './machine'
import { rand } from './rand'
import { lookUrl, restPlan, SINGLE_FRAME_HOLD, walkUrl } from './router'
import {
  addInfo,
  applyEdge,
  busy,
  edgeSide,
  growthPerMinute,
  info,
  mood,
  onInfoChange,
  petSize,
  playingDesk,
  refreshTray,
  save,
  setInfo,
  stage,
  syncLevel,
  update,
} from './store'
import { weatherNews } from './weather'

import { character, useTaitai } from '../character/catalog'
import { TaitaiRenderer } from '../character/taitai'

let idleTimer = 0

const host = document.getElementById('pet')!
export const taitai = useTaitai() ? new TaitaiRenderer(host) : null
const petRenderer = taitai ?? new PetSwf(host)
const noticePose = taitai ? undefined : 'speak'

/** Applies the 宠物音效 setting to the players already on screen; every load re-applies it too. */
export const applyPetSound = (): void => petRenderer.applySound()

export const machine = new Machine(petRenderer, (over, next) => {
  clearTimeout(idleTimer)
  // Anything else (drag, click, a queued action) ends the rest.
  if (next.a !== 'liedown' && next.a !== 'lying') endRest()
  if (next.a === 'normal' || next.a === 'hideleft' || next.a === 'hideright') {
    idleTimer = window.setTimeout(idle, Math.trunc(Math.random() * 40000 + 20000))
  }
  over.e?.()
  next.s?.()
})

/** Answering the pet's small talk cheers it up. */
function cheer(): void {
  const v = rand(5, 15)
  void floatMood(v)
  setInfo('mood', Math.min(info.mood + v, 1000))
}

let walkTick = 0
let walkDir: 'left' | 'right' = 'left'

const peeking = (): boolean => machine.pose.a === 'hideleft' || machine.pose.a === 'hideright'

function stopWalk(): void {
  clearInterval(walkTick)
  walkTick = 0
  if (machine.pose.a !== 'walk') return
  // walkstop is a 1-frame clip; the machine treats those as a hold, so it stuck on the same pose.
  // GG may look around first; holdMs ends that single-frame clip.
  const edge = applyEdge()
  const look = !edge && Math.random() < 0.5 ? lookUrl(info.sex, stage(), walkDir) : null
  machine.play(look ? { a: 'look', opt: { url: look, opt: { opt: { holdMs: SINGLE_FRAME_HOLD } } } } : { a: edge ?? 'normal' })
}

/** Move only after the walk pose is on screen. play() is async; starting the timer earlier suicides. */
function startWalkMove(speed: number, until: number): void {
  clearInterval(walkTick)
  walkTick = window.setInterval(() => {
    if (machine.pose.a !== 'walk') {
      clearInterval(walkTick)
      walkTick = 0
      return
    }
    const next = info.lastX + speed
    const max = innerWidth - petSize()
    if (Date.now() > until || next <= 0 || next >= max) {
      setInfo('lastX', Math.min(Math.max(next, 0), max))
      stopWalk()
      return
    }
    setInfo('lastX', next)
  }, 1000 / 12)
}

/** In-place walk cycle; we move the box at the official 8 px / 12 fps, scaled to pet size. */
function walk(): boolean {
  if (!save.settings.roam || busy() || playingDesk() || info.health < 5) return false
  if (machine.pose.a !== 'normal' || edgeSide()) return false
  const s = petSize()
  const roomL = info.lastX
  const roomR = innerWidth - info.lastX - s
  if (roomL < 48 && roomR < 48) return false
  const dir: 'left' | 'right' = roomL < 80 ? 'right' : roomR < 80 ? 'left' : Math.random() < 0.5 ? 'left' : 'right'
  walkDir = dir
  const speed = 8 * (s / 144) * (dir === 'left' ? -1 : 1)
  machine.play({
    a: 'walk',
    opt: { url: walkUrl(info.sex, stage(), dir), opt: {} },
    s: () => startWalkMove(speed, Date.now() + rand(2000, 5000)),
  })
  return true
}

const REST_POSES = ['liedown', 'lying']
let restTimer = 0
const resting = (): boolean => REST_POSES.includes(machine.pose.a)

function endRest(): void {
  clearTimeout(restTimer)
  restTimer = 0
}

/** Lies down for 20-60 s (or until interrupted), then gets up. False when this pet cannot. */
export function rest(): boolean {
  if (busy() || playingDesk() || info.health < 5 || resting()) return false
  if (machine.pose.a !== 'normal' && machine.pose.a !== 'walk') return false
  const plan = restPlan(info.sex, stage())
  if (!plan) return false
  stopWalk()
  const lying: Pose = { a: 'lying', opt: { url: plan.lying.url, opt: { opt: { overCurrentFrame: plan.lying.freeze } } } }
  // play() clears the queue when it starts, so the lying pose is queued once lying down is on screen.
  if (plan.down) machine.play({ a: 'liedown', opt: { url: plan.down, opt: {} }, s: () => machine.add(lying) })
  else machine.play(lying)
  endRest()
  restTimer = window.setTimeout(() => {
    restTimer = 0
    if (!resting()) return
    machine.play(plan.up ? { a: 'getup', opt: { url: plan.up, opt: {} } } : { a: 'normal' })
  }, rand(20000, 60000))
  return true
}

/** After 20-60 s of standing: walk / play / talk, same timer. Walk only if roam is on. */
function idle(): void {
  if (peeking() || playingDesk()) return
  if (busy()) return
  const current = life().state.current
  if (!current) return
  const pose = routines[current.kind].pose
  if (pose === 'rest' && rest()) return
  if (pose === 'walk' && walk()) return
  if (pose === 'play') return machine.add({ a: 'play', animation: character.activities[current.kind] })
  if (current.kind !== 'idle' || Math.random() > 0.25) {
    idleTimer = window.setTimeout(idle, 30_000)
    return
  }
  const date = Math.random() < 0.3 ? dateTalk() : null
  if (taitai) idleTimer = window.setTimeout(idle, 30_000)
  speak(date ? { s: date, ai: IDLE } : { c: 'smallTalk', ai: IDLE }, noticePose, { ok: cheer })
}

function line(c: string, s?: string): Line | null {
  let lines = TALK[c] ?? []
  if (s && !Array.isArray(lines)) lines = lines[s] ?? []
  return Array.isArray(lines) && lines.length ? lines[rand(0, lines.length - 1)] : null
}

interface Say {
  /** Dialog category in TALK, with `s` as sub key; otherwise `s` is the literal text. */
  c?: string
  s?: string
  /** Button label. */
  b?: string
  /** Preempt the current animation instead of queueing. */
  now?: boolean
  /**
   * While AI is on: a prompt to rewrite the line (shown first, then replaced),
   * `IDLE` waits for the model (the stock line is only a hint), `false` keeps the text.
   */
  ai?: string | false
}

/** Shows a bubble, optionally together with an action that it waits for. Do-not-disturb drops only the bubble. */
export function speak(t: Say, action?: string, hooks: { animation?: string; start?: () => void; end?: () => void; ok?: () => void } = {}): void {
  let text = t.s ?? ''
  let button = t.b ?? '好的'
  if (t.c) {
    const l = line(t.c, t.s)
    text = l?.tolk ?? `${t.c}-${t.s}聊天数据丢失，请联系管理员处理`
    button = l?.submitText ?? '好的'
  }
  text = text.replace(/\[host]/g, info.host)
  const onOk = hooks.ok ? [hooks.ok] : []
  const show = (): void => {
    if (!save.settings.quiet) {
      if (t.ai === IDLE) void rephrase(text, t.ai).then((s) => void say(s ?? text, [button], onOk))
      else {
        const said = say(text, [button], onOk)
        if (t.ai !== false) void Promise.all([rephrase(text, t.ai), said]).then(([s]) => s && void retell(text, s))
      }
    }
    hooks.start?.()
  }
  if (!action) return show()
  // Peek is a sliver SWF; speak/play would draw the full body and walk it off the edge.
  if ((action === 'speak' || action === 'play') && (machine.pose.a === 'hideleft' || machine.pose.a === 'hideright')) return show()
  const pose: Pose = { a: action, animation: hooks.animation, s: show, e: hooks.end }
  if (t.now) machine.play(pose)
  else machine.add(pose)
}

let lastMood = mood()
onInfoChange((key) => {
  if (key === 'growth') {
    const before = syncLevel()
    const now = save.petComputedlInfo.level
    if (now === before) return
    const first = (now === 5 && before === 4) || (now === 10 && before === 9)
    speak({ c: first ? `first${now === 5 ? 1 : 2}` : 'levUp', now: true }, first ? 'first' : 'levUp')
  } else if (key === 'mood' && mood() !== lastMood) {
    lastMood = mood()
    if (stage() === 'Adult') speak({ c: 'mood', s: lastMood, now: true }, 'speak')
  }
})

/** Last accounted time; null makes the next tick only start the clock (start-up, or after a pause). */
let lastTick: number | null = null

/** Per-minute accounting: online time, activity progress and growth for the elapsed minutes. */
function tick(): void {
  const now = Math.floor(Date.now() / 1000)
  const today = dayStart(now)
  if (save.nowTimeLine < today) {
    setInfo('onlineDataTime', 0)
    void daily()
  }
  if (lastTick !== null) {
    const minutes = +Math.max(0, (now - lastTick) / 60).toFixed(5)
    addInfo('onlineDataTime', minutes)
    addInfo('onLineTime', minutes)
    addInfo('growth', +(growthPerMinute() * minutes).toFixed(8))
    for (const type of tickTimed(minutes)) speak({ c: 'state', s: `${type}Over`, now: true }, 'speak')

  }
  lastTick = now
  update('nowTimeLine', now)
}

function notifyTravelWish(): void {
  const engine = life()
  const wish = engine.state.wish
  const reason = engine.reminder(Date.now(), save.settings.quiet)
  if (!wish || !reason) return
  saveLife()
  void say(reason, ['看看旅行计划'], [openTravel]).catch(() => {
    if (engine.state.wish !== wish || engine.state.phase !== 'waiting') return
    engine.state.phase = 'wish'
    wish.remindAt = Date.now() + 3600_000
    saveLife()
  })
}

function grow(): void {
  const now = Date.now()
  syncTrip(now)
  advanceLife(now)
  if (settleWriting(now) && !save.settings.quiet) {
    speak({ s: '[host]，我给你写信啦。', b: '读信', ai: false }, 'speak', { ok: openEmail, animation: 'write' })
  }
  // Let the entrance and offline-return messages finish their five-second bubble first.
  if (life().state.phase === 'wish' && !save.settings.quiet) window.setTimeout(notifyTravelWish, 8000)
  if (save.settings.paused) {
    lastTick = null
    return
  }
  tick()
  refreshTray()
}

/** At start-up and at 06:00: the holiday greeting, weather and mail. */
const weatherTalk = (launch: boolean): Promise<void> => weatherNews(launch).then((s) => void (s && speak({ s }, noticePose)))

/** Day daily() last ran for; a launch on a new day reaches it from both startPet and tick. */
let dailyDay = 0

async function daily(): Promise<void> {
  if (dailyDay === dayStart()) return
  dailyDay = dayStart()
  const today = await loadCalendar()
  const f = festival()
  if (f) speak({ s: f }, noticePose)
  void weatherTalk(true)
  if (deliverMails(today)) speak({ s: '[host]，邮箱里来了新邮件，快去看看吧~', b: '这就去' }, noticePose, { ok: openEmail })
}

let growthTimer: ReturnType<typeof setInterval> | null = null

function startGrowth(): void {
  if (growthTimer !== null) return
  grow()
  growthTimer = setInterval(grow, 60_000)
}

export function startPet(): void {
  refreshTray()
  const a = info.growth === 0 ? 'first' : 'enter'
  // Half the launches greet by the time of day instead of the original enter lines.
  const g = a === 'enter' && Math.random() < 0.5 ? greeting() : null
  machine.play({ a, s: () => speak(g ? { s: g.tolk, b: g.submitText } : { c: a }) })
  if (info.growth === 0) addInfo('growth', 1)
  void daily()
  // Bad weather can turn up later in the day.
  if (growthTimer === null) setInterval(() => void weatherTalk(false), 3600_000)
  // Visual poses can be replaced before they run, especially when a mobile
  // host resumes. Accounting must not depend on an animation's exit callback.
  startGrowth()
  machine.start()
}
