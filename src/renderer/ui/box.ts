import { div, panelButton, touch } from './dom'

/** Space kept between a frame shrunk to fit and the screen edges. */
const MARGIN = 16

/** The system bars along one screen edge, set by the Android bridge; none on the desktop. */
const inset = (side: string): number => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--safe-${side}`)) || 0

const scrolls = (el: HTMLElement): boolean =>
  /auto|scroll/.test(getComputedStyle(el).overflow) && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)

/**
 * Shows a frame centered by `translate(-50%, -50%)` in the screen clear of system bars. Returns a function that removes it.
 *
 * The frame is scaled down when the screen is too small for it. With a mouse it is
 * dragged unless the press starts in an input or inside `keep` (content that needs
 * its own mouse input, e.g. a SWF). No pointer capture: it would retarget clicks on buttons inside the frame.
 *
 * On touch screens it opens over a backdrop, turned a quarter when that shrinks it
 * less (a wide panel on a portrait phone).
 */
function show(frame: HTMLElement, keep?: HTMLElement): () => void {
  const root = touch ? div('modal', frame) : frame
  root.dataset.hit = ''
  document.body.appendChild(root)
  let dx = 0
  let dy = 0
  let cx = 0
  let cy = 0
  let fit = ''
  /** The scale of a frame turned a quarter, 0 when it is not turned. */
  let spin = 0
  const place = (): void => void (frame.style.transform = `translate(calc(-50% + ${cx + dx}px), calc(-50% + ${cy + dy}px)) ${fit}`)
  const refit = new ResizeObserver(() => {
    if (!frame.isConnected) return refit.disconnect()
    const w = frame.offsetWidth
    const h = frame.offsetHeight
    const [left, top, right, bottom] = ['left', 'top', 'right', 'bottom'].map(inset)
    const room = { w: innerWidth - left - right - MARGIN, h: innerHeight - top - bottom - MARGIN }
    // Never above 1: the page's own scale sizes windows for the screen, and blowing one up breaks its proportions to the rest.
    const flat = Math.min(1, room.w / w, room.h / h)
    const turned = Math.min(1, room.w / h, room.h / w)
    cx = (left - right) / 2
    cy = (top - bottom) / 2
    spin = touch && turned > flat ? turned : 0
    fit = spin ? `rotate(90deg) scale(${spin})` : `scale(${flat})`
    frame.style.touchAction = spin ? 'none' : ''
    place()
  })
  // Browsers don't pan a scroller turned by a transform: pan it by hand, turning the finger's path back.
  frame.addEventListener('pointerdown', (e) => {
    let el = spin ? (e.target as HTMLElement | null) : null
    while (el && el !== frame && !scrolls(el)) el = el.parentElement
    if (!el || el === frame) return
    const box = el
    let { clientX: x, clientY: y } = e
    let moved = 0
    const move = (m: PointerEvent): void => {
      box.scrollTop += (m.clientX - x) / spin
      box.scrollLeft -= (m.clientY - y) / spin
      moved += Math.abs(m.clientX - x) + Math.abs(m.clientY - y)
      x = m.clientX
      y = m.clientY
    }
    // A pan is not a tap on the button it ends on.
    const eat = (c: MouseEvent): void => c.stopPropagation()
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', () => {
      document.removeEventListener('pointermove', move)
      if (moved < 10) return
      document.addEventListener('click', eat, true)
      setTimeout(() => document.removeEventListener('click', eat, true))
    }, { once: true })
  })
  // The page itself resizes when a phone rotates.
  refit.observe(frame)
  refit.observe(document.documentElement)
  frame.addEventListener('pointerdown', (e) => {
    if (touch || e.button !== 0 || keep?.contains(e.target as Node) || (e.target as Element).closest('button, input, select, textarea')) return
    const sx = e.clientX - dx
    const sy = e.clientY - dy
    const move = (m: PointerEvent): void => {
      dx = m.clientX - sx
      dy = m.clientY - sy
      place()
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', () => document.removeEventListener('pointermove', move), { once: true })
  })
  return () => root.remove()
}

/**
 * Centered, draggable panel with a close button. Returns a function that removes it.
 */
export function openBox(content: HTMLElement, opts: { title?: string; onClose?: () => void } = {}): () => void {
  const closeBtn = panelButton('panel-close', () => close(), '×')
  closeBtn.setAttribute('aria-label', '关闭')
  const heading = document.createElement('h2')
  heading.textContent = opts.title ?? ''
  const frame = div('box theme-panel', div('panel-header', heading, closeBtn), content)
  frame.setAttribute('role', 'dialog')
  if (opts.title) frame.setAttribute('aria-label', opts.title)

  const hide = show(frame, content)
  let closed = false
  const close = (): void => {
    if (closed) return
    closed = true
    hide()
    opts.onClose?.()
  }
  return close
}

/**
 * Center a panel that provides its own heading and actions.
 */
export function openFrame(content: HTMLElement): () => void {
  return show(div('boxFrame', content))
}
