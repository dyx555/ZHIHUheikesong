import { asset, type Outfit } from './catalog'
import { clamp, type Shape } from './taitai-motion'

const UNIT = 160
export const GROUND = 143
const HEIGHT = 208
const ink = '#394b23'

function image(file: string): HTMLImageElement {
  const img = new Image()
  img.src = asset(`rig/${file}.png`)
  return img
}

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string | CanvasGradient, angle = 0): void {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function stroke(ctx: CanvasRenderingContext2D, points: Path2D, color: string, width: number): void {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke(points)
}

function path(ctx: CanvasRenderingContext2D, color: string, data: string): void {
  ctx.fillStyle = color
  ctx.fill(new Path2D(data))
}

function face(ctx: CanvasRenderingContext2D, s: Shape): void {
  ctx.save()
  ctx.translate(s.gazeX, s.gazeY)
  oval(ctx, 50, 99, 10, 6, 'rgba(255,169,137,.70)', -.15)
  oval(ctx, 113, 99, 10, 6, 'rgba(255,169,137,.70)', .15)
  for (const x of [63, 100]) {
    if (s.eyes < .38 && s.smile > .25) {
      const eye = new Path2D()
      eye.moveTo(x - 4, 88)
      eye.quadraticCurveTo(x, 80, x + 4, 88)
      stroke(ctx, eye, ink, 2.7)
    } else oval(ctx, x, 87, 2.85 + Math.abs(s.mouth) * .35, Math.max(1, 6.4 * s.eyes), ink)
  }
  if (s.mouth < -.22) oval(ctx, 81.5, 94, 2 + Math.abs(s.mouth) * 1.6, 2 + Math.abs(s.mouth) * 2.7, '#9b5542')
  else if (s.mouth > .25) {
    const smile = new Path2D()
    smile.moveTo(74, 91)
    smile.quadraticCurveTo(81, 93, 89, 91)
    smile.quadraticCurveTo(81, 92 + 17 * s.mouth, 74, 91)
    ctx.fillStyle = '#864437'
    ctx.fill(smile)
    if (s.mouth > .55) oval(ctx, 81.5, 94 + 4 * s.mouth, 3.3, 1.8, '#ec8f79')
  } else {
    const smile = new Path2D()
    smile.moveTo(76, 92)
    smile.bezierCurveTo(78, 97 + s.smile * 2, 85, 97 + s.smile * 2, 87, 92)
    stroke(ctx, smile, ink, 2.3)
  }
  ctx.restore()
}

function prop(ctx: CanvasRenderingContext2D, action: string, s: Shape): void {
  if (s.prop < .02) return
  ctx.save()
  ctx.globalAlpha = s.prop
  const raised = (s.left + s.right) * 8
  ctx.translate(action === 'gardening' ? 88 : 81, 122 - raised + (1 - s.prop) * 12)
  ctx.rotate(s.propTurn * Math.PI / 180)

  if (action === 'gardening') {
    stroke(ctx, new Path2D('M -14 -9 C -36 -18 -35 11 -16 9'), '#74a7aa', 4.5)
    path(ctx, '#a8d9dc', 'M 15 -2 L 33 -12 L 36 -7 L 16 8Z')
    oval(ctx, 37, -10, 5, 7, '#77a9b5', -.4)
    oval(ctx, 39, -11, 3, 5, '#c8e9eb', -.4)
    path(ctx, '#a0cfd1', 'M -18 -13 Q 0 -17 18 -13 L 21 12 Q 1 23 -21 12Z')
    path(ctx, '#82b6be', 'M -19 4 Q -7 16 20 7 L 21 12 Q 0 23 -21 12Z')
    oval(ctx, 0, -13, 18, 5.4, '#c8e8e6')
    oval(ctx, 0, -13, 15, 3.6, '#4f8797')
    for (let n = 0; n < 5; n++) {
      const angle = n * 2 * Math.PI / 5
      oval(ctx, -1 + 4.7 * Math.cos(angle), 4 + 4.7 * Math.sin(angle), 1.8, 2.5, '#ecf4db', angle + Math.PI / 2)
    }
    oval(ctx, -1, 4, 1.65, 1.65, '#e5ac57')
  } else if (action === 'read') {
    path(ctx, '#63795a', 'M -23 -12 Q -10 -18 0 -10 Q 10 -18 23 -12 L 23 10 Q 11 7 0 15 Q -11 7 -23 10Z')
    path(ctx, '#fff2cf', 'M -21 -14 Q -9 -18 0 -10 Q 10 -18 21 -14 L 21 7 Q 9 4 0 12 Q -10 4 -21 7Z')
    stroke(ctx, new Path2D('M 0 -9 L 0 10 M -16 -7 Q -9 -8 -4 -3 M -16 -2 Q -9 -3 -4 2 M 5 -3 Q 11 -8 16 -7'), '#ae9868', 1)
    if (s.detail > .025) {
      const edge = 20 * Math.cos(s.detail * Math.PI)
      const page = new Path2D()
      page.moveTo(0, -10); page.quadraticCurveTo(edge * .5, -23, edge, -15)
      page.lineTo(edge, 7); page.quadraticCurveTo(edge * .5, 1, 0, 12)
      ctx.fillStyle = '#fcf8e1'; ctx.fill(page)
    }
  } else if (action === 'paint') {
    path(ctx, '#dcac70', 'M -18 -7 C -27 5 -13 13 1 13 C 15 13 25 4 22 -5 C 18 -16 -9 -17 -18 -7Z')
    for (const [x, y, color] of [[-13, -1, '#a36450'], [-4, -6, '#eacf66'], [7, -6, '#739a65'], [15, -1, '#6ca3aa']] as const) oval(ctx, x, y, 3, 2, color)
    const brush = new Path2D()
    brush.moveTo(5 + 4 * s.detail, 7); brush.lineTo(16 - 4 * s.detail, -22)
    stroke(ctx, brush, '#864f33', 3)
    oval(ctx, 4 + 4 * s.detail, 8, 2.3, 4, '#5e855d', .45)
  } else if (action === 'write') {
    path(ctx, '#ecbe83', 'M -19 -10 Q 0 -14 18 -10 L 20 12 Q 0 15 -20 12Z')
    path(ctx, '#fbe0a5', 'M -19 -10 Q 0 -14 18 -10 L 0 3Z')
    oval(ctx, 0, 3, 3.6, 3.2, '#b96f5e')
  } else if (action === 'travel_return') {
    path(ctx, '#bb9877', 'M -17 -10 L 18 -13 L 20 12 L -14 15Z')
    path(ctx, '#f9e8bc', 'M -15 -12 L 17 -14 L 19 9 L -13 12Z')
    path(ctx, '#87a579', 'M -11 7 L -4 -6 L 3 1 L 9 -7 L 16 6Z')
    oval(ctx, 5, -8, 2.4, 2.4, '#e3ad59')
  } else {
    path(ctx, '#98c7c4', 'M -10 -10 L 10 -10 L 7 12 Q 0 15 -7 12Z')
    oval(ctx, 0, -10, 10, 3, '#cde3d5')
    oval(ctx, 0, -10, 7, 1.7, '#6b9f9b')
  }
  ctx.restore()
}

function water(ctx: CanvasRenderingContext2D, s: Shape, time: number): void {
  const flow = clamp((s.propTurn - 16) / 12)
  if (!flow) return
  // Keep the source attached to the spout, then drop in screen space below the pet.
  const from = new DOMPoint(39, -11).matrixTransform(ctx.getTransform())
  ctx.save()
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  for (let n = 0; n < 9; n++) {
    const t = (time / 680 + n * .14) % 1
    if (t > flow) continue
    const x = from.x / 2 + (7 + n % 3 * 3) * t
    const y = from.y / 2 + 9 * t + 58 * t * t
    oval(ctx, x, y, 1.15, 2.0 + 1.3 * t, `rgba(108,190,218,${(.82 - .48 * t) * flow})`, -.13)
    oval(ctx, x - .32, y - .8, .42, 1, `rgba(216,246,246,${.7 * flow})`, -.13)
  }
  ctx.restore()
}

export class TaitaiArt {
  readonly canvas = document.createElement('canvas')
  private readonly ctx = this.canvas.getContext('2d')!
  private readonly body = image('body')
  private readonly leaves = image('leaves')
  private readonly hand = image('hand')
  private readonly foot = image('foot')
  private scarf?: { item: Outfit; image: HTMLImageElement }

  constructor() {
    this.canvas.width = UNIT * 2
    this.canvas.height = HEIGHT * 2
    this.canvas.setAttribute('role', 'img')
    this.canvas.setAttribute('aria-label', '苔苔')
  }

  wearScarf(item: Outfit | undefined): void {
    if (item === this.scarf?.item) return
    this.scarf = undefined
    if (!item) return
    const img = new Image()
    img.src = asset(item.path)
    this.scarf = { item, image: img }
  }

  async ready(): Promise<void> {
    const parts = [this.body, this.leaves, this.hand, this.foot]
    if (this.scarf) parts.push(this.scarf.image)
    await Promise.allSettled(parts.map(img => img.decode()))
  }

  paint(s: Shape, action: string, time: number): void {
    if (!this.body.naturalWidth) return
    const ctx = this.ctx
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.clearRect(0, 0, UNIT, HEIGHT)
    ctx.save()
    ctx.translate(81, GROUND + 2)
    ctx.scale(62 - s.lift * .5, 8)
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    shadow.addColorStop(0, `rgba(49,69,30,${.2 - clamp(s.lift / 28) * .12})`)
    shadow.addColorStop(1, 'rgba(49,69,30,0)')
    oval(ctx, 0, 0, 1, 1, shadow)
    ctx.restore()

    if (this.foot.naturalWidth) for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(80 + side * 30 + s.x * .6, 137 - s.lift - s.feet * (action === 'walk' ? side * 5 : 3))
      ctx.rotate((side * 7 - s.lean * .45) * Math.PI / 180)
      ctx.drawImage(this.foot, -13, -6, 26, 13)
      ctx.restore()
    }
    ctx.save()
    ctx.translate(80 + s.x, GROUND - s.lift)
    ctx.rotate(s.lean * Math.PI / 180)
    ctx.scale(s.width, s.height)
    ctx.translate(-80, -GROUND)
    ctx.drawImage(this.body, 12, 34, 136, 106)
    for (const [x, y, w, h, a] of [[127, 108, 2.6, 4.8, .34], [136, 112, 2.1, 4, .38], [130, 119, 2.5, 4.3, .5]]) oval(ctx, x, y, w, h, '#749b3b99', a)
    if (this.scarf?.image.naturalWidth) {
      const { item, image } = this.scarf
      const width = item.width * UNIT / 100
      const height = width * image.naturalHeight / image.naturalWidth
      ctx.drawImage(image, item.x * UNIT / 100 - width / 2, item.y * UNIT / 100 - height / 2, width, height)
    }
    if (this.leaves.naturalWidth) {
      ctx.save()
      ctx.translate(53, 48)
      ctx.rotate(s.leaves * Math.PI / 180)
      ctx.drawImage(this.leaves, -34, -29, 66, 50)
      ctx.restore()
    }
    face(ctx, s)
    prop(ctx, action, s)
    if (this.hand.naturalWidth) for (const side of [-1, 1]) {
      const rise = side === -1 ? s.left : s.right
      ctx.save()
      ctx.translate(81 + side * (30 - 8 * s.prop + rise * (1 - s.prop) * 4), 122 - rise * 23 + s.prop * 2)
      ctx.rotate(side * (.14 + rise * .6))
      ctx.scale(-side, 1)
      ctx.drawImage(this.hand, -10, -9, 20, 18)
      ctx.restore()
    }
    if (action === 'gardening' && s.propTurn > 16) {
      ctx.translate(88, 122 - (s.left + s.right) * 8 + (1 - s.prop) * 12)
      ctx.rotate(s.propTurn * Math.PI / 180)
      water(ctx, s, time)
    }
    ctx.restore()
  }
}
