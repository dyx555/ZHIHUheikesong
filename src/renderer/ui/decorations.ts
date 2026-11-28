import { portrait, character, type Outfit } from '../character/catalog'
import { wearing, toggle } from '../character/wardrobe'
import { drawLayers } from '../character/taitai'
import { TaitaiArt } from '../character/taitai-art'
import { restShape } from '../character/taitai-motion'
import { listGoods } from '../pet/goods'
import { openFrame } from './box'
import { div, img } from './dom'
import './css/taitai-wardrobe.css'

/** An inventory card supplies its own action, independent of the save format. */
export interface BackpackItem {
  name: string
  url: string
  lines: string[]
  equipped?: boolean
  use(): void
}

let dismiss: (() => void) | undefined

function action(label: string, className: string, run: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.textContent = label
  button.onclick = run
  return button
}

function preview(item: Outfit): void {
  dismiss?.()
  const current = wearing()
  const equipped = current.some(i => i.id === item.id)
  const layers = div('')
  const next = current.filter(i => i.slot !== item.slot)
  if (!equipped) next.push(item)
  const clothes = character.outfits.filter(i => next.includes(i))
  const scarf = clothes.find(i => i.slot === 'scarf')
  drawLayers(layers, clothes.filter(i => i !== scarf), 'idle', 0)
  const close = (): void => {
    dismiss?.()
    dismiss = undefined
  }
  let portraitLayer: HTMLElement = img('', portrait())
  if (scarf) {
    // Draw with the desktop rig so the scarf fits behind the hands in the preview too.
    const art = new TaitaiArt()
    art.wearScarf(scarf)
    portraitLayer = art.canvas
    void art.ready().then(() => art.paint(restShape, 'idle', 0))
  }
  const model = div('taitai-preview', portraitLayer, layers)
  const closeButton = action('×', 'wardrobe-close', close)
  closeButton.setAttribute('aria-label', '关闭试穿预览')
  const panel = div('taitai-fitting', div('wardrobe-heading', equipped ? '卸下预览' : '试穿预览', closeButton),
    div('wardrobe-stage', model), div('wardrobe-piece', item.name),
    div('wardrobe-actions', action('取消', '', close), action(equipped ? '确认卸下' : '确认穿戴', 'wardrobe-confirm', () => {
      toggle(item)
      close()
    })))
  dismiss = openFrame(panel)
}

export function wardrobePanel(goods: BackpackItem[], page: number, total: number, turn: (delta: number) => void, close: () => void): HTMLElement {
  const cards = goods.map(good => {
    const art = img('goodItemIcon', good.url)
    art.alt = ''
    const card = action('', 'wardrobe-card', good.use)
    card.append(art, div('wardrobe-card-label', good.name))
    card.setAttribute('aria-label', `${good.name}，${good.lines[0]}`)
    if (good.equipped) card.append(div('wardrobe-equipped', '已穿戴'))
    return card
  })
  const closeButton = action('×', 'wardrobe-close', close)
  closeButton.setAttribute('aria-label', '关闭苔苔衣柜')
  const grid = div('wardrobe-grid', ...(cards.length ? cards : [div('wardrobe-empty', '还没有装扮')]))
  const panel = div('goodList wardrobe-list focusPress', div('wardrobe-heading', '苔苔衣柜', closeButton), grid)
  if (total > 1) {
    const back = action('‹', '', () => turn(-1))
    const next = action('›', '', () => turn(1))
    back.setAttribute('aria-label', '上一页')
    next.setAttribute('aria-label', '下一页')
    back.disabled = page === 1
    next.disabled = page === total
    panel.append(div('wardrobe-pages', back, `${page} / ${total}`, next))
  }
  return panel
}

export function listDecorations(page: number, size: number): { list: BackpackItem[]; totalPage: number } {
  const { list, totalPage } = listGoods('decoration', page, size)
  const equipped = wearing()
  return { totalPage, list: list.flatMap(g => {
    const item = character.outfits.find(i => i.id === g.id)
    return item ? [{ name: item.name, url: g.url, equipped: equipped.includes(item), lines: [equipped.includes(item) ? '已穿戴 · 点击预览卸下' : '点击试穿'], use: () => preview(item) }] : []
  }) }
}
