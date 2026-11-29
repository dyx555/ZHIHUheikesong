import { spacePolicy } from '../../shared/space-manager'
import { LifeEngine, newLife, type LifeEvent, type LifeState } from './life-engine'
import { save, update } from './store'

import { unlockOutfits } from '../character/wardrobe'

const pending: LifeEvent[] = []
let engine: LifeEngine | undefined

export function life(now = Date.now()): LifeEngine {
  if (!engine) {
    const stored = save.saveJsonData.life
    const state: LifeState = stored ? JSON.parse(stored) : newLife(now)
    if (!stored && save.saveJsonData['damaged.life']) {
      for (const event of lifeEvents(0, now)) {
        const serial = Number(event.id?.split('-')[1])
        if (Number.isSafeInteger(serial)) state.serial = Math.max(state.serial, serial)
      }
    }
    state.tripPausedMs ??= 0
    engine = new LifeEngine(state, e => pending.push(e))
  }
  return engine
}

/** A checkpoint and its events enter the same existing save patch as travel rewards. */
export function saveLife(): void {
  const fields: Record<string, string> = { life: JSON.stringify(life().state) }
  const pages = new Map<string, LifeEvent[]>()
  for (const e of pending) {
    const key = 'lifeEvents.' + new Date(e.end).toISOString().slice(0, 10)
    if (!pages.has(key)) pages.set(key, JSON.parse(save.saveJsonData[key] || '[]'))
    pages.get(key)!.push(e)
  }
  for (const [key, events] of pages) fields[key] = JSON.stringify(events)
  update('saveJsonData', fields)
  unlockOutfits(pending)
  pending.length = 0
}

/** Inclusive UTC-day pages, ordered by event completion time. */
export function lifeEvents(from: number, to: number, type?: LifeEvent['type']): LifeEvent[] {
  const first = 'lifeEvents.' + new Date(from).toISOString().slice(0, 10)
  const last = 'lifeEvents.' + new Date(to).toISOString().slice(0, 10)
  return Object.keys(save.saveJsonData).filter(k => k.startsWith('lifeEvents.') && k >= first && k <= last).sort()
    .flatMap(k => JSON.parse(save.saveJsonData[k]) as LifeEvent[])
    .filter(e => e.end >= from && e.end <= to && (!type || type === e.type)).sort((a, b) => a.end - b.end)
}

export function advanceLife(now = Date.now()): void {
  const goodWeather = Number(save.saveJsonData.indoorUntil || 0) <= now
  life(now).advance(now, { outdoor: goodWeather, visits: save.gameSaveDatas.travel_china,
    allowedHere: kind => spacePolicy.activities[kind]?.allowed.includes(save.saveJsonData.space === 'home' ? 'home' : 'desktop') ?? true })
  saveLife()
}

export function answerWish(action: 'defer' | 'decline'): void {
  const now = Date.now()
  advanceLife(now)
  life().respond(action, now)
  saveLife()
}
