import type { Good } from '../pet/data/goods'
import { openBox } from './box'
import './css/window.css'
import { div, img, panelButton } from './dom'

interface Dialog {
  title?: string
  msg: string
  goods?: Pick<Good, 'url' | 'name'>[]
  /** Shows a quantity picker from 1 to max (initially `init` or max). */
  max?: number
  init?: number
  /** OK button; without it OK just closes. `num` is the picked quantity. */
  ok?: (close: () => void, num: number) => void
  cancel?: () => void
  /** The sweetheart prompt. */
  sweet?: boolean
}

let closeCurrent = (): void => {}

/** The original's single "WindowView" alert: opening one replaces the previous. */
export function windowView(d: Dialog): void {
  closeCurrent()
  let num = d.init ?? d.max ?? 1
  const count = div('dialog-count', String(num))
  const step = (n: number): void => {
    num = Math.min(Math.max(num + n, 1), d.max!)
    count.textContent = String(num)
  }

  const main = div('dialog-main', div('dialog-message', d.msg))
  if (d.goods?.length)
    main.append(
      div(
        'dialog-goods',
        ...d.goods.map((g) =>
          Object.assign(div('dialog-good', img('', g.url)), {
            title: g.name,
          }),
        ),
      ),
    )
  if (d.max !== undefined) {
    const change = (name: string, n: number): HTMLButtonElement => panelButton('panel-button', () => step(n), name)
    main.append(div('dialog-quantity', change('最少', -Infinity), change('−10', -10), change('−1', -1), count,
      change('+1', 1), change('+10', 10), change('最多', Infinity)))
  }

  let notifyCancel = true
  const close = (): void => { notifyCancel = false; remove() }
  const cancel = (): void => remove()
  const actions = div('dialog-actions', ...(d.ok || d.cancel ? [panelButton('panel-button quiet', cancel, '取消')] : []),
    panelButton('panel-button primary', () => (d.ok ? d.ok(close, num) : close()), '确定'))
  const remove = openBox(div('ui-window', main, actions), {
    title: d.title ?? (d.sweet ? '苔苔的话' : '提示'),
    onClose: () => { if (notifyCancel) d.cancel?.() },
  })
  closeCurrent = close
}
