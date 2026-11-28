export const restShape = {
  x: 0, lift: 0, width: 1, height: 1, lean: 0, leaves: 0,
  left: 0, right: 0, feet: 0, gazeX: 0, gazeY: 0,
  eyes: 1, smile: 0, mouth: 0, prop: 0, propTurn: 0, detail: 0,
}

export type Shape = typeof restShape
type Beat = [time: number, shape?: Partial<Shape>]
interface Motion { beats: Beat[]; loop?: boolean }

const holding = { left: 0.35, right: 0.35, prop: 1 }
const reading = { ...holding, lean: 4, height: 0.98, gazeY: 3 }
const painting = { ...holding, lean: 3, gazeY: 3, right: 0.55 }
const pouring = { ...holding, lean: 12, x: 4, height: 0.97, gazeX: 4, gazeY: 4, propTurn: 30, smile: 0.35 }

export const motions: Record<string, Motion> = {
  idle: { beats: [[0], [1000]], loop: true },
  blink: { beats: [[0], [120, { eyes: 0.05 }], [250]] },
  greet: { beats: [[0], [250, { lean: -4, right: 1, smile: 0.8 }], [445, { lean: -3, right: 0.8, smile: 0.8, leaves: -5 }], [640, { lean: -4, right: 1, smile: 0.8 }], [1050]] },
  click: { beats: [[0], [105, { width: 1.09, height: 0.89, mouth: -1, eyes: 1.15, left: 0.2, right: 0.2 }], [240, { lift: 15, width: 0.97, height: 1.055, feet: 0.8, mouth: 1, smile: 0.7, leaves: -9 }], [365, { lift: 7, height: 1.03, feet: 0.5, mouth: 0.7, leaves: 8 }], [445, { width: 1.11, height: 0.88, smile: 0.75, leaves: 11 }], [560, { height: 1.045, width: 0.98, leaves: -12, eyes: 0.1 }], [680, { leaves: 5, smile: 0.3 }], [820]] },
  land: { beats: [[0, { lift: 10, feet: 0.7 }], [145, { width: 1.12, height: 0.88, eyes: 0.62 }], [205, { width: 1.05, height: 0.96, leaves: 11, smile: 0.54 }], [305, { height: 1.04, width: 0.98, leaves: -12, smile: 0.65 }], [405, { leaves: 6, smile: 0.3 }], [485, { leaves: -2 }], [570]] },
  happy: { beats: [[0], [270, { lift: 7, right: 0.6, left: 0.6, mouth: 0.7, smile: 0.9 }], [550, { width: 1.045, height: 0.94, leaves: 7, smile: 0.7 }], [965]] },
  shy: { beats: [[0], [360, { lean: -5, eyes: 0.3, smile: 0.9, left: 0.5, gazeX: -2 }], [800, { lean: -5, leaves: -4, eyes: 0.2, smile: 0.8, left: 0.5 }], [1260]] },
  hug: { beats: [[0], [350, { width: 1.04, height: 0.95, left: 0.6, right: 0.6, eyes: 0.15, smile: 1 }], [840, { height: 0.95, left: 0.6, right: 0.6, eyes: 0.15, smile: 1 }], [1310]] },
  drink: { beats: [[0], [400, { ...holding, left: 0.65, right: 0.65, propTurn: -10, gazeY: 2 }], [850, { ...holding, left: 0.85, right: 0.85, propTurn: -25, eyes: 0.4 }], [1380]] },
  sleep: { beats: [[0, { height: 0.925, width: 1.05, eyes: 0.12, smile: 0.6, lean: -4 }], [3700, { height: 0.925, width: 1.05, eyes: 0.12, smile: 0.6, lean: -4 }]], loop: true },
  walk: { beats: [[0], [210, { lift: 2, feet: 0.7, lean: 4, right: 0.24 }], [430], [630, { lift: 2, feet: -0.7, lean: -4, left: 0.24 }], [840]], loop: true },
  read: { beats: [[0, reading], [2410, reading], [2620, { ...reading, right: 0.68, detail: 0.2 }], [2870, { ...reading, right: 0.54, detail: 0.98 }], [3100, reading], [4800, reading]], loop: true },
  paint: { beats: [[0, painting], [700, { ...painting, right: 0.7, detail: 0.85 }], [1260, painting], [1860, { ...painting, right: 0.73, detail: 0.7 }], [2400, painting], [2870, { ...painting, lean: -8, gazeY: 1, gazeX: -3, right: 0.15 }], [3690, { ...painting, lean: -7, gazeY: 2, gazeX: -2, right: 0.15, leaves: -6 }], [4200, painting], [4900, painting]], loop: true },
  write: { beats: [[0], [470, { ...holding, lean: 3, gazeY: 3 }], [960, { ...holding, left: 0.7, right: 0.7, lift: 3, smile: 0.9 }], [1650, { ...holding, left: 0.65, right: 0.65, eyes: 0.28, smile: 0.9 }], [2240]] },
  travel_ready: { beats: [[0], [510, { lean: 4, right: 0.23, gazeX: 3 }], [1520], [3550]], loop: true },
  travel_return: { beats: [[0], [400, { ...holding, gazeY: 2 }], [870, { ...holding, left: 0.83, right: 0.83, lift: 5, mouth: 0.45, smile: 0.9 }], [1570, { ...holding, left: 0.65, right: 0.65, smile: 0.85 }], [2290]] },
  gardening: { beats: [[0], [530, { ...holding, gazeY: 2 }], [1120, pouring], [2250, pouring], [2750, { ...holding, gazeY: 2, smile: 0.5 }], [3370], [8350]], loop: true },
}

const fields = Object.keys(restShape) as (keyof Shape)[]
export const clamp = (n: number, min = 0, max = 1): number => Math.min(max, Math.max(min, n))
export const ease = (n: number): number => { const t = clamp(n); return t * t * (3 - 2 * t) }

export function blend(from: Shape, to: Shape, amount: number): Shape {
  const next = { ...from }
  for (const key of fields) next[key] += (to[key] - from[key]) * amount
  return next
}

export function duration(action: string): number {
  const { beats } = motions[action]
  return beats[beats.length - 1][0]
}

export function sample(action: string, elapsed: number): Shape {
  const motion = motions[action]
  const end = duration(action)
  const time = motion.loop ? Math.max(0, elapsed) % end : clamp(elapsed, 0, end)
  const index = motion.beats.findIndex(([at]) => at >= time)
  const [at, to] = motion.beats[index]
  if (!index) return { ...restShape, ...to }
  const [since, from] = motion.beats[index - 1]
  return blend({ ...restShape, ...from }, { ...restShape, ...to }, ease((time - since) / (at - since)))
}
