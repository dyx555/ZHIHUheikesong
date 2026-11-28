import { cancelTrip } from '../pet/jobs'
import { life } from '../pet/life'
import { routines } from '../pet/life-engine'
import { elapsed } from '../pet/activity'
import { goodOf, type TimedType } from '../pet/data/goods'
import { speak } from '../pet/pet'
import { activity, growthPerMinute, info, onInfoChange, save } from '../pet/store'
import { openBackpack } from './control'
import './css/state.css'
import { button, div, img } from './dom'
import { frame } from './frame'
import { openPetInfo } from './petinfo'
import { progress } from './progress'

const WIDTH = 190
const BUSY = [
  { key: 'trip', name: '旅游中', stop: 'overTripUp' },
] as const

let panel: HTMLElement | null = null
/** Bars show their numbers always instead of on hover; toggled by clicking the growth bar. */
let showNums = false

/** Level badges: one per 5 levels written in binary (128s down to 2s), then one or two plain bones. */
function bones(level: number): string[] {
  let n = (level / 5) | 0
  const out: string[] = []
  for (let unit = 128, i = 7; unit >= 2; unit /= 2, i--) for (; n >= unit; n -= unit) out.push(`dengji${i}`)
  return [...out, ...Array<string>(n + 1).fill('dengji')]
}

export function age(minutes: number): string {
  const h = minutes > 59 ? (minutes / 60) | 0 : 0
  const m = minutes - h * 60
  return (h ? `${h}小时` : '') + (m || !h ? `${m}分钟` : '')
}

function stop(): void {
  const k = activity('trip') ? 'trip' : null
  cancelTrip()
  const b = BUSY.find((x) => x.key === k)
  if (b) speak({ c: 'state', s: b.stop, now: true }, 'speak')
  render()
}

/** What the pet is doing; busy states come with a stop button. */
export function status(): (Node | string)[] {
  if (save.settings.paused) return ['暂停成长']
  const b = BUSY.find((x) => activity(x.key))
  if (!b) {
    const current = life().state.current
    return [current ? '正在' + routines[current.kind].label : '正在成长']
  }
  return [`${b.name} `, div('fc', ` (${elapsed() | 0}分钟) `, button('stopDoActive butDo', stop, ' 停止 '))]
}

const row = (label: string, ...value: (Node | string)[]): HTMLElement => div('onceInfo fc', div('label', label), ...value)

function bar(label: string, n: number, m: number, onClick: () => void, text?: string): HTMLElement {
  const r = row(label, div('valueLine f1', progress(n, m, { graded: !text, hover: !showNums, text })))
  r.addEventListener('click', onClick)
  return r
}

function render(): void {
  if (!panel) return
  const c = save.petComputedlInfo
  const timed = Object.entries(save.selfGoodUseOption).flatMap(([type, t]) => {
    if (!t) return []
    const g = goodOf(type as TimedType, t.id)
    return [Object.assign(img('groupIcons', g.url), { title: `${g.name}：${g.group}*${t.left | 0}分钟` })]
  })
  const toggleNums = (): void => {
    showNums = !showNums
    render()
  }

  const content = div(
    '',
    div('head fcb', button('openPetInfo', () => {
      closeState()
      openPetInfo()
    }), button('close', closeState)),
    div(
      'infos px8',
      row('昵称：', div('value wsnw', info.name)),
      row(
        '等级：',
        div('value', String(c.level)),
        div('bones fcc ml4', ...bones(c.level).map((b) => div('bone fcc', img('boneImg', `pet/stateInfo/${b}.png`)))),
      ),
      row('年龄：', div('value', age(info.onLineTime | 0))),
      bar('成长：', info.growth - c.upGrowth, c.nextGrowth - c.upGrowth, toggleNums, `${Math.round(info.growth)} / ${c.nextGrowth}`),
      bar('心情：', info.mood, 1000, () => {
        closeState()
        openBackpack()
      }),
      row('成长速度：', div('value', `${Math.round(growthPerMinute() * 60)}/小时`), div('icons fcw', ...timed)),
      row('状态：', div('value fc', ...status())),
      row('在线时间：', div('value', `${info.onlineDataTime | 0}分钟`)),
    ),
  )
  panel.replaceChildren(frame(content, (n) => `pet/stateInfo/ditu0${n}.png`, [32, 32]))
}

// Only release the focus this panel took; chat, setup, community... may still need the window as a key target.
let ownsFocus = false

export function closeState(): void {
  if (!panel) return
  panel.parentElement!.remove()
  panel = null
  if (ownsFocus) window.qqpet.setFocusable(false)
  ownsFocus = false
}

window.addEventListener('blur', closeState)

/** Opens the status panel from tray point (x, y), toward the screen's middle. */
export function openState(x: number, y: number): void {
  closeState()
  panel = div('PetStateInfo focusPress')
  panel.dataset.hit = ''
  panel.style.width = `${WIDTH}px`
  panel.style.left = `${Math.min(Math.max(x - WIDTH / 2, 0), innerWidth - WIDTH)}px`
  if (y < innerHeight / 2) panel.style.top = `${Math.max(y, 0)}px`
  else panel.style.bottom = `${Math.max(innerHeight - y, 0)}px`
  document.body.appendChild(div('ui-state', panel))
  render()
  // Focus lets a click elsewhere blur the window and close the panel.
  if (!document.hasFocus()) {
    ownsFocus = true
    window.qqpet.setFocusable(true)
  }
}

let queued = 0
// Position is not shown, and a walk moves it 12 times a second: redrawing then replaces a button between press and release, eating the click.
onInfoChange((key) => {
  if (panel && !queued && key !== 'lastX' && key !== 'lastY')
    queued = requestAnimationFrame(() => {
      queued = 0
      render()
    })
})
