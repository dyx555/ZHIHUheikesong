import './css/frame.css'
import { div } from './dom'

/** Shared surface for anchored menus and status panels. */
export function frame(content: HTMLElement): HTMLElement {
  return div('surface-sheet', div('slotMain', content))
}
