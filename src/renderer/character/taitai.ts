import { anchor, asset, character, type Outfit } from './catalog'
import type { PetRenderer } from './renderer'
import type { Pose } from '../pet/machine'
import { life } from '../pet/life'
import { wearing } from './wardrobe'
import { TaitaiArt } from './taitai-art'
import { blend, clamp, duration, ease, motions, restShape, sample, type Shape } from './taitai-motion'

export function drawLayers(parent: HTMLElement, clothes: Outfit[], action: string, frame: number): void {
  if (parent.children?.length === clothes.length && clothes.every((item,i) => (parent.children[i] as HTMLElement).dataset.item === item.id)) {
    clothes.forEach((item,i) => {
      const [x,y] = anchor(action, frame, item)
      const img = parent.children[i] as HTMLElement
      img.dataset.x = String(x)
      img.dataset.y = String(y)
      img.style.left = x+'%'
      img.style.top = y+'%'
    })
    return
  }
  parent.replaceChildren(...clothes.map(item => {
    const img = new Image()
    const [x,y] = anchor(action, frame, item)
    img.dataset.slot = item.slot
    img.dataset.x = String(x)
    img.dataset.y = String(y)
    Object.assign(img.style, { left: x+'%', top: y+'%', width: item.width+'%' })
    img.dataset.item = item.id
    img.alt = ''
    img.onerror = () => img.remove()
    img.src = asset(item.path)
    return img
  }))
}

export class TaitaiRenderer implements PetRenderer {
  readonly front = this
  readonly totalFrames = 2
  private readonly art = new TaitaiArt()
  private readonly wrapper = document.createElement('div')
  private readonly layers = document.createElement('div')
  private pose: Pose = { a: 'normal' }
  private base = 'idle'
  private baseStarted = performance.now()
  private ended = false
  private action = 'idle'
  private started = -1000
  private shape = restShape
  private from = restShape
  private time = 0
  private dragging = false
  // Fraction of the pet box shifted past the work-area boundary.
  peekOffset = 0
  private peekTime = 0
  peekHeld = false
  onPeekMove?: () => void
  private dragLean = 0
  private dragTarget = 0
  private lastDrag = 0
  private reaction: { action: string; until: number } | null = null
  private nextBlink = 2200 + Math.random() * 1300
  private blinkAt = -1000

  constructor(parent: HTMLElement) {
    this.wrapper.className = 'taitai-sprite'
    const [x, y] = character.anchor
    Object.assign(this.wrapper.style, { left: x + '%', top: y + '%', width: '100%' })
    this.layers.className = 'taitai-outfits'
    this.wrapper.append(this.art.canvas, this.layers)
    parent.prepend(this.wrapper)
    parent.classList.add('taitai')
    const refreshOutfit = () => this.dress()
    window.addEventListener('taitai-outfit', refreshOutfit)
    this.dress()
    let previous = performance.now()
    const animate = (now: number): void => {
      if (!parent.isConnected) {
        window.removeEventListener('taitai-outfit', refreshOutfit)
        return
      }
      const elapsed = clamp(now - previous, 0, 50)
      previous = now
      if (!parent.hidden && !window.__qqpetHostPaused) this.paint(elapsed)
      requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)
  }

  transition(action: 'greet' | 'travel_return'): void { this.react(action) }
  tap(): void { if (!this.reaction) this.react('click') }
  water(): void { if (this.reaction?.action !== 'gardening') this.react('gardening', 3400) }

  pickup(): void {
    this.dragging = true
    this.setPeek(0)
    this.dragTarget = 0
    this.reaction = null
  }

  move(dx: number): void {
    if (!this.dragging) return
    this.dragTarget = clamp(-dx * .75, -14, 14)
    this.lastDrag = this.time
  }

  drop(cancelled: boolean): void {
    this.dragging = false
    if (!cancelled) this.react('land')
  }

  private react(action: string, milliseconds = duration(action)): void {
    this.reaction = { action, until: this.time + milliseconds }
    if (action === this.action) {
      this.from = this.shape
      this.started = this.time
    }
  }

  private state(): string {
    if (this.pose.animation) return this.pose.animation
    if (this.peekOffset) return 'idle'
    if (this.pose.a === 'normal') {
      const state = life().state
      if (state.phase === 'waiting' || state.phase === 'wish') return 'travel_ready'
      const activity = character.activities[state.current?.kind ?? 'idle']
      // A walk routine may be active while roaming is off. Only step during a real walk pose.
      return activity && activity !== 'walk' ? activity : 'idle'
    }
    return character.poses[this.pose.a] ?? this.pose.a
  }

  private updateBase(reset = false): void {
    const now = performance.now()
    const state = this.state()
    const base = Object.hasOwn(motions, state) ? state : 'idle'
    if (base !== this.base || reset) {
      this.base = base
      this.baseStarted = now
      this.ended = false
    }
    const limit = this.pose.a === 'normal' ? Math.min(duration(base), 1100) : duration(base)
    if (!this.ended && now - this.baseStarted >= limit) {
      this.ended = true
      const clip = character.animations[base]
      if (clip && !clip.loop && clip.onEnd) window.dispatchEvent(new CustomEvent('taitai-animation-end', { detail: { action: base, callback: clip.onEnd } }))
    }
  }

  private chooseAction(): string {
    if (this.reaction && this.time >= this.reaction.until) this.reaction = null
    if (this.dragging) return 'drag'
    return this.reaction?.action ?? this.base
  }

  private target(action: string, elapsed: number): Shape {
    if (action === 'drag') return { ...restShape, lift: 12, height: 1.045, width: .97, lean: this.dragLean, leaves: this.dragLean * -.65, feet: .9, eyes: 1.07, mouth: -.7 }
    return sample(action, elapsed)
  }

  private dress(): void {
    const clothes = wearing()
    this.art.wearScarf(clothes.find(item => item.slot === 'scarf'))
    drawLayers(this.layers, clothes.filter(item => item.slot !== 'scarf'), 'idle', 0)
  }

  private paint(dt: number): void {
    this.time += dt
    this.updateBase()
    if (this.time - this.lastDrag > 120) this.dragTarget = 0
    this.dragLean += (this.dragTarget - this.dragLean) * (1 - Math.exp(-dt / 105))
    const action = this.chooseAction()
    if (action !== this.action) {
      this.from = this.shape
      this.action = action
      this.started = this.time
      this.wrapper.dataset.action = action
    }
    if (!this.wrapper.dataset.action) this.wrapper.dataset.action = action
    const elapsed = this.time - this.started
    const target = this.target(action, elapsed)
    const s = blend(this.from, target, ease(elapsed / (action === 'land' ? 85 : 155)))
    this.shape = s
    const frame = { ...s }
    const previousOffset = this.peekOffset
    if (this.peekOffset) {
      if (!this.peekHeld) this.peekTime += dt
      // The original Hide_left1 / Hide_right1 clips run for 91 frames at 12 fps.
      const beat = (this.peekTime * 12 / 1000) % 91
      const glance = ease((beat - 10) / 8) * ease((36 - beat) / 9)
      const inward = -Math.sign(this.peekOffset)
      this.setPeek(-inward * (.64 - .11 * glance))
      frame.lean += inward * 14 * glance
      frame.gazeX += inward * 3 * glance
    }
    frame.height += Math.sin(this.time / 720) * (action === 'idle' ? .008 : action === 'sleep' ? .012 : .004)
    if (action !== 'idle') {
      frame.leaves += Math.sin(this.time / 870 + .9) * 1.3 + Math.sin(this.time / 1630) * .9
      if (this.time >= this.nextBlink) {
        if (s.eyes > .75 && ['read', 'paint', 'travel_ready'].includes(action)) this.blinkAt = this.time
        this.nextBlink = this.time + 2750 + Math.random() * 2900
      }
      frame.eyes *= 1 - .94 * Math.max(0, 1 - Math.abs((this.time - this.blinkAt - 88) / 88))
    }
    const propAction = s.prop > .03 && !target.prop && elapsed < 155 ? this.previousProp : action
    if (s.prop > .03) this.previousProp = propAction
    this.art.paint(frame, propAction, elapsed)
    if (previousOffset !== this.peekOffset) this.onPeekMove?.()
    this.layers.style.transform = 'translate(' + frame.x / 1.6 + '%,' + -frame.lift / 1.6 + '%) rotate(' + frame.lean + 'deg) scale(' + frame.width + ',' + frame.height + ')'
    for (const item of this.layers.children) {
      const img = item as HTMLImageElement
      const slot = img.dataset.slot
      if (slot === 'hat' || slot === 'head') {
        const angle = frame.leaves * Math.PI / 180
        const dx = Number(img.dataset.x) - 33.125, dy = Number(img.dataset.y) - 30
        img.style.left = 33.125 + dx * Math.cos(angle) - dy * Math.sin(angle) + '%'
        img.style.top = 30 + dx * Math.sin(angle) + dy * Math.cos(angle) + '%'
        img.style.rotate = frame.leaves + 'deg'
      } else if (slot === 'hand') {
        img.style.left = Number(img.dataset.x) + (frame.right * 4 * (1 - frame.prop) - 8 * frame.prop) / 1.6 + '%'
        img.style.top = Number(img.dataset.y) + (-23 * frame.right + 2 * frame.prop) / 1.6 + '%'
      }
    }
  }

  private previousProp = 'idle'
  private setPeek(offset: number): void {
    if (offset === this.peekOffset) return
    this.peekOffset = offset
    this.wrapper.style.transform = offset ? `translateX(${offset * 100}%)` : ''
    this.wrapper.parentElement?.classList.toggle('peeking', Boolean(offset))
  }

  /** The OS can pass clicks through clear pixels of the exposed canvas. */
  hitsPixel(target: Element | null | undefined, x: number, y: number): boolean {
    const canvas = this.art.canvas
    if (!this.peekOffset || target !== canvas) return true
    const rect = canvas.getBoundingClientRect()
    const px = Math.floor((x - rect.left) * canvas.width / rect.width)
    const py = Math.floor((y - rect.top) * canvas.height / rect.height)
    return canvas.getContext('2d')!.getImageData(px, py, 1, 1).data[3] > 0
  }
  get currentFrame(): number { this.updateBase(); return this.ended ? 1 : 0 }
  get isPlaying(): boolean { return !this.ended }
  stop(): void {}
  applySound(): void {}

  async loadPose(pose: Pose): Promise<undefined> {
    this.pose = pose
    this.peekTime = 0
    this.setPeek(this.dragging ? 0 : pose.a === 'hideleft' ? -.64 : pose.a === 'hideright' ? .64 : 0)
    this.updateBase(true)
    return undefined
  }
}
