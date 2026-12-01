import { portrait, character, useTaitai } from '../character/catalog'
import type { TrayState } from '../../shared/ipc'
import type { PetInfo, SaveData, SavePatch } from '../../shared/save'
import { petSizeFor } from '../../shared/layout'
import { goodOf, type TimedType } from './data/goods'
import { levelOf, stageOf, type Stage } from './level'
import type { Mood } from './router'
import { touch } from '../ui/dom'
import { pageZoom, viewportSize } from '../ui/viewport'

if (!window.__qqpetInitialSave) throw new Error('QQPet store must be loaded through bootstrap.ts')
export const save: SaveData = window.__qqpetInitialSave
export const info: PetInfo = save.petInfo

let patch: Record<string, unknown> = {}
let flushTimer = 0
const settlers = new Set<() => void>()

/** Farm and other embedded state can settle immediately before the renderer/file barrier. */
export function onSaveFlush(settle: () => void): () => void {
  settlers.add(settle)
  return () => settlers.delete(settle)
}

export function flushPatch(): void {
  if (flushTimer) window.clearTimeout(flushTimer)
  flushTimer = 0
  if (!Object.keys(patch).length) return
  window.qqpet.save(patch as SavePatch)
  patch = {}
}

export async function flushSave(): Promise<void> {
  for (const settle of settlers) settle()
  flushPatch()
  await window.qqpet.flush?.()
}
window.__qqpetFlush = flushSave
addEventListener('pagehide', () => { void flushSave().catch((error: unknown) => console.error('Save flush failed:', error)) })

/** Applies a change to `save` and writes it to disk, batched like the original (200 ms). */
export function update<K extends keyof SaveData>(key: K, value: SavePatch[K]): void {
  const target = save as unknown as Record<string, unknown>
  const isGroup = typeof value === 'object' && value !== null && !Array.isArray(value)
  if (isGroup) {
    Object.assign(target[key] as object, value)
    patch[key] = { ...(patch[key] as object), ...value }
  } else {
    target[key] = value
    patch[key] = value
  }
  flushTimer ||= window.setTimeout(flushPatch, 200)
}

type NumKey = { [K in keyof PetInfo]: PetInfo[K] extends number ? K : never }[keyof PetInfo]
type Listener = (key: keyof PetInfo, prev: unknown) => void
const listeners: Listener[] = []

export const onInfoChange = (l: Listener): void => void listeners.push(l)

export function setInfo<K extends keyof PetInfo>(key: K, value: PetInfo[K]): void {
  const prev = info[key]
  if (prev === value) return
  update('petInfo', { [key]: value })
  for (const l of listeners) l(key, prev)
}

export const addInfo = (key: NumKey, delta: number): void => setInfo(key, info[key] + delta)

type Activity = 'work' | 'study' | 'trip' | 'ill' | 'die'
export const activity = (k: Activity): string | null => save.activeOption[k] as string | null
export const setActivity = (k: Activity, v: string | null): void => update('activeOption', { [k]: v })

const MOODS: [number, Mood, number][] = [
  [800, 'happy', 1],
  [500, 'peaceful', 0.9],
  [200, 'upset', 0.7],
  [-Infinity, 'sad', 0.5],
]
export const mood = (): Mood => MOODS.find(([min]) => info.mood >= min)![1]
export const stage = (): Stage => stageOf(save.petComputedlInfo.level)
/** The first frame of the pet's Stand.swf, framed like the original pet/info/*.svg portraits. */
export const avatar = (): string => useTaitai() ? portrait() : `pet/avatar/${info.sex}${stage()}.png`

/**
 * Native iPad hosts keep the asset's 146–164 px size from level 1 onward.
 * Other touch hosts use the short side; desktop hosts use the active display width.
 */
export const petSize = (): number =>
  petSizeFor(save.petComputedlInfo.level, touch ? { width: innerWidth, height: innerHeight } : viewportSize(), touch, window.qqpet.deviceKind) *
  (pageZoom() ?? 1) * (useTaitai() ? Math.min(2, Math.max(0.25, character.size || 1)) : 1)

/** How close to a side counts as peeking. Hide_left/right SWFs assume the box sits on that edge. */
export const EDGE_NEAR = 36

export function edgeSide(): 'hideleft' | 'hideright' | null {
  const s = petSize()
  if (info.lastX <= EDGE_NEAR) return 'hideleft'
  if (info.lastX + s >= viewportSize().width - EDGE_NEAR) return 'hideright'
  return null
}

/** Snaps X onto the side it is already on. */
export function applyEdge(): 'hideleft' | 'hideright' | null {
  const edge = edgeSide()
  if (edge === 'hideleft') setInfo('lastX', 0)
  else if (edge === 'hideright') setInfo('lastX', viewportSize().width - petSize())
  return edge
}

export function growthPerMinute(): number {
  if (info.mood <= 0) return 10 / 60
  const rate = MOODS.find(([min]) => info.mood >= min)![2]
  let perHour = 80 * rate
  for (const [type, t] of Object.entries(save.selfGoodUseOption)) if (t) perHour += goodOf(type as TimedType, t.id).group ?? 0
  return perHour / 60
}

export const busy = (): boolean => Boolean(activity('trip'))

/** Session-only desktop minigame name. Not saved. */
let deskGame = ''
export const playingDesk = (): string => deskGame
export const setDeskGame = (name: string): void => {
  deskGame = name
}

export function luck(): number {
  let l = 1
  l += [500, 5000, 50000].filter((v) => info.charm > v).length + [800, 8000, 80000].filter((v) => info.intel > v).length
  return Math.min(Math.max(0, l), 20)
}

/** Recomputes level and stat caps from growth; returns the previous level. */
export function syncLevel(): number {
  const c = save.petComputedlInfo
  const prev = c.level
  const l = levelOf(info.growth)
  const max = 1000 + Math.min(l.level, 70) * 100
  if (l.level !== prev || max !== c.hungerMax) update('petComputedlInfo', { ...l, hungerMax: max, cleanMax: max })
  return prev
}

let tray: TrayState | null = null

export function setTray(s: TrayState): void {
  // Hunger and dirt never replace the more urgent ill/dead icons.
  if (s === tray || ((s === 'hungry' || s === 'dirty') && (tray === 'ill' || tray === 'dead'))) return
  tray = s
  window.qqpet.setTrayState(s)
}

export function setPaused(on: boolean): void {
  update('settings', { paused: on })
  refreshTray()
}

export function refreshTray(): void {
  if (save.settings.paused) setTray('pause')
  else if (activity('trip')) setTray('travel')
  else setTray('normal')
}

update('petInfo', { lastX: info.lastX | 0, lastY: info.lastY | 0 })
syncLevel()
