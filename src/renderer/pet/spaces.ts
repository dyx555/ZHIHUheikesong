import { SpaceManager } from '../../shared/space-manager'
import { flushSave, save, update } from './store'
import { life } from './life'
import { taitai } from './pet'

const stored = save.activeOption.trip ? 'travel' : save.saveJsonData.space
export const spaces = window.qqpet.hardware && new SpaceManager(stored === 'home' || stored === 'travel' ? stored : 'desktop', {
  hardware: window.qqpet.hardware,
  traveling: () => Boolean(save.activeOption.trip || life().state.phase === 'traveling'),
  now: () => performance.now(),
  async render(visible, animate) {
    const root = document.documentElement
    const pet = document.getElementById('pet')!
    if (!visible && animate && !root.hasAttribute('data-away')) {
      taitai?.transition('greet')
      await Promise.race([new Promise(ok => setTimeout(ok, 1100)), pet.animate([{opacity:1, offset:0}, {opacity:1, offset:0.7}, {opacity:0, translate:'30px 0'}], 950).finished])
    }
    root.toggleAttribute('data-away', !visible)
    if (visible && animate) taitai?.transition('travel_return')
    if (!visible) {
      // Wait for a hidden frame to reach the compositor before granting the panel a lease.
      await new Promise<void>((ok, fail) => {
        const timeout = setTimeout(() => fail(Error('桌面渲染确认超时')), 2000)
        requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timeout); ok() }))
      })
      if (getComputedStyle(pet).display !== 'none') throw Error('桌面隐藏未确认')
    }
  },
  async commit(from, to, tx, reason) {
    const at = Date.now()
    const key = 'spaceEvents.' + new Date(at).toISOString().slice(0,10)
    const events = JSON.parse(save.saveJsonData[key] || '[]')
    update('saveJsonData', {space: to, [key]: JSON.stringify([...events, {from,to,tx,reason,at}])})
    await flushSave()
  },
})

let started = false
export function startSpaces() {
  if (!spaces || started) return
  started = true
  const manager = spaces
  async function tick() {
    if (!save.havePet) return
    const current = life().state.current
    const kind = save.activeOption.work ? 'work' : save.activeOption.study ? 'study' : current?.kind || ''
    try { await manager.tick(kind, kind + ':' + current?.start) }
    catch (e) { console.warn('空间恢复', String(e)) }
  }
  void tick()
  setInterval(() => void tick(), 1500)
}
