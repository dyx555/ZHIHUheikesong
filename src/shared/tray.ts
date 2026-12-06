import type { TrayState } from './ipc'
import type { PetInfo } from './save'

// `[n]` is the pet name and `[h]` is the owner name.
export const TRAY_STATES: Record<TrayState, string | undefined> = {
  normal: '[h]家的[n]',
  leave: undefined,
  dirty: '[n]要清洁~',
  event: '[h]家的[n]',
  feast: undefined,
  game: '[n]游戏中~',
  hungry: '[n]要吃饭~',
  ill: '[n]生病了~',
  pause: '[n]暂停了~',
  study: '[n]学习中~',
  travel: '[n]旅游中~',
  work: '[n]工作中~',
  dead: '[n]死亡了~',
  bury: '[n]已埋葬~',
}

// A name that itself contains a placeholder would be substituted twice.
const label = (s: string, fallback: string): string => (!s || /\[[^\]]]/.test(s) ? fallback : s)

/** The state's tooltip for `pet`; undefined for states that keep the previous one. */
export function trayTip(state: TrayState, pet: PetInfo): string | undefined {
  return TRAY_STATES[state]?.replace(/\[n]/g, label(pet.name, '宠宝~')).replace(/\[h]/g, label(pet.host, '主人~'))
}
