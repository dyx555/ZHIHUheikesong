import { character, useTaitai, type Outfit } from './catalog'
import { addGood, hasGood } from '../pet/goods'
import { flushPatch, save, update } from '../pet/store'
import type { LifeEvent } from '../pet/life-engine'

export function unlockOutfits(events: readonly LifeEvent[]): void {
  if (!useTaitai()) return
  for (const item of character.outfits) {
    if (hasGood('decoration', item.id)) continue
    if (item.unlock === 'starter' || events.some(e => e.type === item.unlock ||
      (item.unlock === 'souvenir' && e.type === 'encounter' && e.items.length > 0))) addGood('decoration', item.id, 1)
  }
}
export function wearing(): Outfit[] {
  return character.outfits.filter(i => hasGood('decoration', i.id) && save.saveJsonData['wear.' + i.slot] === i.id)
}
export function toggle(item: Outfit): void {
  if (!hasGood('decoration', item.id)) return
  const key = 'wear.' + item.slot
  update('saveJsonData', { [key]: save.saveJsonData[key] === item.id ? '' : item.id })
  flushPatch()
  window.dispatchEvent(new Event('taitai-outfit'))
}
