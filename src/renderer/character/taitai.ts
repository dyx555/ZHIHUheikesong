import { anchor, asset, character, type Outfit } from './catalog'
import type { PetRenderer } from './renderer'
import type { Pose } from '../pet/machine'
import { life } from '../pet/life'
import { wearing } from './wardrobe'

export function drawLayers(parent: HTMLElement, clothes: Outfit[], action: string, frame: number): void {
  parent.replaceChildren(...clothes.map(item => {
    const img = new Image()
    const [x,y] = anchor(action, frame, item)
    Object.assign(img.style, { left: x+'%', top: y+'%', width: item.width+'%' })
    img.alt = ''
    img.onerror = () => img.remove()
    img.src = asset(item.path)
    return img
  }))
}

export class TaitaiRenderer implements PetRenderer {
  readonly front = this
  readonly totalFrames = 2
  private body = new Image()
  private prop = new Image()
  private layers = document.createElement('div')
  private pose: Pose = { a: 'normal' }
  private action = ''
  private started = 0
  private index = -1
  private ended = false
  private failed = new Set<string>()
  private wrapper = document.createElement('div')

  constructor(parent: HTMLElement) {
    this.wrapper.className = 'taitai-sprite'
    const [x,y] = character.anchor
    Object.assign(this.wrapper.style, {left:x+'%',top:y+'%',width:'100%'})
    this.body.alt = '苔苔'
    this.prop.className = 'taitai-prop'
    this.prop.hidden = true
    this.prop.onerror = () => { this.prop.hidden = true }
    this.wrapper.append(this.body, this.prop, this.layers)
    parent.prepend(this.wrapper)
    parent.classList.add('taitai')
    this.body.onerror = () => {
      if (!this.action) return
      this.failed.add(this.action)
      this.paint()
    }
    window.addEventListener('taitai-outfit', () => drawLayers(this.layers, wearing(), this.action, this.index))
    const animate = () => {
      if (!parent.isConnected) return
      if (!parent.hidden && !window.__qqpetHostPaused) this.paint()
      requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)
  }
  private state(): string {
    if (this.pose.animation) return this.pose.animation
    if (['normal','hideleft','hideright'].includes(this.pose.a)) {
      const state = life().state
      if (state.phase === 'waiting' || state.phase === 'wish') return 'travel_ready'
      return character.activities[state.current?.kind ?? 'idle'] ?? 'idle'
    }
    return character.poses[this.pose.a] ?? this.pose.a
  }
  private paint(): void {
    let action = this.state()
    if (!character.animations[action]?.frames.length || this.failed.has(action)) action = 'idle'
    if (action !== this.action) {
      this.action = action
      this.started = performance.now()
      this.index = -1
      this.ended = false
      this.wrapper.dataset.action = action
      const prop = character.animations[action]?.prop
      this.prop.hidden = !prop
      if (prop) {
        this.prop.src = asset(prop.path)
        Object.assign(this.prop.style, { left: prop.x+'%', top: prop.y+'%', width: prop.width+'%' })
      }
    }
    const clip = character.animations[action]
    if (!clip?.frames.length || this.failed.has(action)) {
      this.body.hidden = true
      this.wrapper.classList.add('missing-sprite')
      this.ended = true
      return
    }
    this.body.hidden = false
    this.wrapper.classList.remove('missing-sprite')
    const step = Math.floor((performance.now() - this.started) * (clip.fps > 0 ? clip.fps : 1) / 1000)
    if (step >= clip.frames.length && !this.ended) {
      this.ended = true
      if (!clip.loop && clip.onEnd) window.dispatchEvent(new CustomEvent('taitai-animation-end', { detail: { action, callback: clip.onEnd } }))
    }
    const i = clip.loop ? step % clip.frames.length : Math.min(step, clip.frames.length - 1)
    if (i === this.index) return
    this.index = i
    const url = asset(clip.frames[i])
    if (this.body.getAttribute('src') !== url) this.body.src = url
    drawLayers(this.layers, wearing(), action, i)
  }
  get currentFrame(): number { this.paint(); return this.ended ? 1 : 0 }
  get isPlaying(): boolean { return !this.ended }
  stop(): void {}
  applySound(): void {}
  async loadPose(pose: Pose): Promise<undefined> {
    this.pose = pose
    this.action = ''
    this.paint()
    return undefined
  }
}
