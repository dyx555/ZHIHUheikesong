import { portrait, character, type Outfit } from '../character/catalog'
import { wearing, toggle } from '../character/wardrobe'
import { drawLayers } from '../character/taitai'
import { listGoods } from '../pet/goods'
import { openFrame } from './box'
import { div, img } from './dom'

/** An inventory card supplies its own action, independent of the save format. */
export interface BackpackItem {
  name: string
  url: string
  lines: string[]
  use(): void
}

let dismiss: (() => void) | undefined

function preview(item: Outfit): void {
  dismiss?.()
  const current = wearing()
  const equipped = current.some(i => i.id === item.id)
  const layers = div('')
  const next = current.filter(i => i.slot !== item.slot)
  if (!equipped) next.push(item)
  drawLayers(layers, character.outfits.filter(i => next.includes(i)), 'idle', 0)
  const model = div('taitai-preview', img('', portrait()), layers)
  const panel = div('taitai-wardrobe', div('', '苔苔的衣柜'), model, div('', item.name))
  dismiss = openFrame(panel)
  for (const label of [equipped ? '确认卸下' : '确认穿戴', '取消']) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = () => {
      if (label !== '取消') toggle(item)
      dismiss?.()
      dismiss = undefined
    }
    panel.append(button)
  }
}

export function listDecorations(page: number, size: number): { list: BackpackItem[]; totalPage: number } {
  const { list, totalPage } = listGoods('decoration', page, size)
  const equipped = wearing()
  return { totalPage, list: list.flatMap(g => {
    const item = character.outfits.find(i => i.id === g.id)
    return item ? [{ name: item.name, url: g.url, lines: [equipped.includes(item) ? '已穿戴 · 点击预览卸下' : '点击试穿'], use: () => preview(item) }] : []
  }) }
}
