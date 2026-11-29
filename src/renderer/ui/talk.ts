import { info, petSize, save } from '../pet/store'
import { SwfPlayer } from '../swf/player'
import { useTaitai } from '../character/catalog'
import { div, panelButton } from './dom'

const W = 261
const H = 183
const SHOW_MS = 5000

const el = document.createElement('div')
el.id = 'talk'
el.dataset.hit = ''
el.style.visibility = 'hidden'
document.body.appendChild(el)
const themed = useTaitai()
const player = themed ? null : new SwfPlayer(el)
const message = div('talk-message')
const choices = div('talk-choices')
if (themed) {
  el.classList.add('theme-talk')
  message.setAttribute('role', 'status')
  el.append(message, choices)
}

let movie = ''
let actions: (() => void)[] = []
let shown = ''
let labels: string[] = []
let hideTimer = 0

const hide = (): void => {
  clearTimeout(hideTimer)
  el.style.visibility = 'hidden'
}

// From the cursor feed, not :hover: once the window turns click-through again it gets no mouseleave.
// Touch screens feed taps too, and a lifted finger never reports leaving, so they keep the timeout.
let over = false
if (matchMedia('(hover: hover)').matches)
  window.qqpet.onCursor((p) => {
    const r = el.getBoundingClientRect()
    over = p.x >= r.left && p.x < r.right && p.y >= r.top && p.y < r.bottom
  })

const expire = (): void => {
  if (over) hideTimer = window.setTimeout(expire, 1000)
  else hide()
}

/** Called by talk.swf; button i runs actions[i]. */
window.BubbleAPI = {
  OnButtonClick: (i) => {
    hide()
    actions[i]?.()
  },
}

/** Bubble skin follows the VIP flags: 1 plain, 2 pink diamond, 3 sweetheart, 4 both; hd uses the 2x redraw. */
const movieOf = (): string =>
  `pet/talk/${info.pinkDiamond ? (info.sweetHeart ? 4 : 2) : info.sweetHeart ? 3 : 1}/${save.settings.hd ? 'talk@2x' : 'talk'}.swf`

let lift = 0
/**
 * Room the action bar takes above the pet (0 when it is hidden or below).
 * The bar calls this whenever the pet moves or grows, so the bubble follows.
 */
export function setBubbleLift(px: number): void {
  lift = px
  place()
}

function place(): void {
  const size = petSize()
  const width = themed ? el.offsetWidth : W
  const height = themed ? el.offsetHeight + 8 : H
  const left = Math.min(Math.max(info.lastX + size / 2 - width / 2, 0), Math.max(0, innerWidth - width))
  // Above the pet; below it when there is no room at the top.
  const top = themed
    ? Math.max(0, info.lastY < height + lift ? Math.min(info.lastY + size, innerHeight - height) : info.lastY - height - lift)
    : info.lastY < H ? info.lastY + size : info.lastY - H - lift
  el.style.left = `${left}px`
  el.style.top = `${top}px`
}

export async function say(text: string, buttons: string[], onButton: (() => void)[] = []): Promise<void> {
  actions = onButton
  shown = text
  labels = buttons
  if (player) {
    if (movie !== movieOf()) {
      movie = movieOf()
      await player.load(movie)
    }
    const speak = await player.callback('speak')
    place()
    el.style.visibility = 'visible'
    speak(text, buttons)
  } else {
    message.textContent = text
    choices.replaceChildren(...buttons.map((label, i) => panelButton('panel-button', () => {
      hide()
      actions[i]?.()
    }, label)))
    place()
    el.style.visibility = 'visible'
  }
  clearTimeout(hideTimer)
  hideTimer = window.setTimeout(expire, SHOW_MS)
}

/** Swaps the text of a bubble still showing `from`, keeping its buttons; `say` must have finished. */
export async function retell(from: string, to: string): Promise<void> {
  if (shown !== from || el.style.visibility !== 'visible') return
  shown = to
  if (player) (await player.callback('speak'))(to, labels)
  else {
    message.textContent = to
    place()
  }
  clearTimeout(hideTimer)
  hideTimer = window.setTimeout(expire, SHOW_MS)
}
