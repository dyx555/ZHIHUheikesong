import { floatMood } from '../ui/float'
import { windowView } from '../ui/window-view'
import { type Good, type TimedType } from './data/goods'
import { addGood, hasGood, startTimed, takeGood } from './goods'
import { speak } from './pet'
import { addInfo, info, save, setInfo } from './store'

/** Deducts 元宝; on shortage shows the original's alert and returns false. */
export function pay(price: number): boolean {
  if (info.yb < price) {
    windowView({ msg: '抱歉您的余额不足' })
    return false
  }
  setInfo('yb', info.yb - price)
  return true
}

/** Stat effects of a good; eating and cleaning come with `extra` mood. */
function apply(g: Good, extra = 0): void {
  const c = save.petComputedlInfo
  if (g.hunger) setInfo('hunger', Math.min(info.hunger + g.hunger, c.hungerMax))
  if (g.clean) setInfo('clean', Math.min(info.clean + g.clean, c.cleanMax))
  const mood = (g.mood ?? 0) + extra
  if (mood) {
    void floatMood(mood)
    setInfo('mood', Math.min(info.mood + mood, c.moodMax))
  }
  if (g.intel) addInfo('intel', g.intel)
  if (g.charm) addInfo('charm', g.charm)
  if (g.strong) addInfo('strong', g.strong)
}

/** Dialog category, pet action and bonus mood per everyday good type; `paused` names what a paused pet refuses. */
const DAILY: Record<TimedType, { c: string; action: string; extra: number; paused?: string }> = {
  food: { c: 'eat', action: 'eat', extra: 20, paused: '吃食物' },
  clean: { c: 'clean', action: 'clean', extra: 20, paused: '清洁' },
  toy: { c: 'toy', action: 'speak', extra: 0, paused: '玩玩具' },
  background: { c: 'pay', action: 'speak', extra: 0 },
}

// Consume the good when its animation starts. A preempted use costs nothing.
export function useItem(g: Good): void {
  if (g.type === 'medicine' || (g.type === 'nums' && g.id !== 'growth')) return
  if (!hasGood(g.type, g.id)) return

  if (g.type === 'nums') {
    return windowView({
      title: `使用-${g.name}`,
      msg: '选择使用数量',
      goods: [g],
      max: g.num,
      ok: (close, n) => {
        if (takeGood(g, n)) addInfo('growth', n * g.value!)
        close()
      },
    })
  }

  const d = DAILY[g.type as TimedType]
  if (save.settings.paused && d.paused) return speak({ s: `[host],我暂停成长拉！无法${d.paused}~~`, now: true }, 'speak')
  speak({ c: d.c, s: g.type, now: true }, d.action, {
    start: () => {
      if (!takeGood(g)) return
      if (g.useTimeing) startTimed(g as Good & { type: TimedType })
      apply(g, d.extra)
    },
  })
}

/** Puts won goods in the inventory and has the pet say `text`. */
export function give(goods: Good[], text: string): void {
  for (const g of goods) addGood(g.type, g.id, g.num)
  speak({ s: text, now: true }, 'speak')
}

/** Pink diamond price of `yb` 元宝: 20% off, whole 元宝. */
export const discount = (yb: number): number => Math.round(yb * 0.8)

/** Unit price; pink diamond members get 20% off. */
export const price = (g: Good): number => (info.pinkDiamond ? discount(g.price!) : g.price!)

/** Buys n of a good; `quiet` skips the thank-you line (cart checkout). */
export function buy(g: Good, n = 1, quiet = false): boolean {
  if (g.needLevel && save.petComputedlInfo.level < g.needLevel) {
    speak({ s: '[host],我现在没到购买年龄哦~~' }, 'speak')
    return false
  }
  if (g.PD && !info.pinkDiamond) {
    speak({ s: '[host],你要帮我开通粉钻贵族才能购买哦~~' }, 'speak')
    return false
  }
  if (!pay(price(g) * n)) return false
  addGood(g.type, g.id, n)
  if (!quiet) speak({ c: 'pay', s: g.type, now: true }, 'speak')
  return true
}
