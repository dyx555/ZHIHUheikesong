import data from '../../../resources/taitai/character.json'

export interface Clip { frames: string[]; fps: number; loop: boolean; onEnd?: string; prop?: { path: string; x: number; y: number; width: number } }
export interface Outfit { id: string; slot: string; name: string; path: string; x: number; y: number; width: number; unlock: string }
type Point = number[]
interface Anchors { [key: string]: Point | Record<string, Point> }
export const character: {
  renderer: string; portrait?: string; size: number; anchor: Point; animations: Record<string, Clip>; activities: Record<string, string>
  poses: Record<string, string>; outfits: Outfit[]; anchors: Record<string, Anchors>
} = data
export const asset = (file: string): string => '/taitai/' + file
export const portrait = (): string => asset(character.portrait ?? character.animations.idle?.frames[0] ?? 'animations/idle/idle-00.png')
export const useTaitai = (): boolean => Boolean(window.qqpet.setDragging && character.renderer === 'taitai')

export function anchor(action: string, frame: number, item: Outfit): Point {
  const map = character.anchors[action]
  const key = map?.[frame]
  const pos = key && !Array.isArray(key) && key[item.slot] || map?.[item.slot]
  return Array.isArray(pos) ? pos : [item.x, item.y]
}
