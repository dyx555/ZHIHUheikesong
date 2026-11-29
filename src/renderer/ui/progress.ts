import './css/progress.css'
import { div } from './dom'

interface Options {
  /** Use a warm warning color at low levels. */
  graded?: boolean
  /** Numbers only on hover. */
  hover?: boolean
  /** Replaces the `n / m` text. */
  text?: string
}

/** A stat bar filled to `n / m`. */
export function progress(n: number, m: number, o: Options = {}): HTMLElement {
  const r = m > 0 ? Math.min(1, Math.max(0, n / m)) : 0
  const line = div(o.graded && r < .2 ? 'stat-fill low' : 'stat-fill')
  line.style.width = `${r * 100}%`
  const num = div(o.hover ? 'seeNum fs10 z30 wsnw hoverNum' : 'seeNum fs10 z30 wsnw', o.text ?? `${n | 0} / ${m}`)
  const root = div('ui-progress', div('progress por fcc', line, num))
  root.style.height = '100%'
  return root
}
