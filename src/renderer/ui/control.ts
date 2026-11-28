import { describe } from '../pet/data/goods'
import { toolbarScaleFor } from '../../shared/layout'
import { listGoods, onGoodsChange } from '../pet/goods'
import { useItem } from '../pet/items'
import { info, onInfoChange, petSize, save } from '../pet/store'
import { listDecorations, wardrobePanel, type BackpackItem } from './decorations'
import { useTaitai } from '../character/catalog'
import './css/control.css'
import { button, div, img, touch } from './dom'
import { openEmail } from './email'
import { openPetInfo } from './petinfo'
import { openSetup } from './setup'
import { setBubbleLift } from './talk'
import { openTravel } from './travel'

const ICONS = 'pet/control/icons/'
const BAR_HEIGHT = 180
/** The goods panel, the bar's widest part. */
const BAR_WIDTH = 314
const EDGE = 10
/** Where the penguin's head and feet sit in the pet box; the swf leaves the rest transparent. */
const HEAD = 0.4
const FEET = 0.95
/** A finger needs longer than a mouse to find the next button. */
const HIDE_MS = touch ? 5000 : 1500
const PAGE = 4

const decorations = { label: '装饰', icon: 'wanshua.png', list: listDecorations }
const backgrounds = {
  label: '背景',
  icon: 'dangan.png',
  list(page: number, size: number) {
    const { list, totalPage } = listGoods('background', page, size)
    return {
      totalPage,
      list: list.map(g => ({
        name: g.name, url: g.url, lines: [...describe(g), `数量：${g.num}`], use: () => useItem(g),
      })),
    }
  },
}
const categories = [decorations, backgrounds]

export const backpackChoices = categories.map(category => ({
  label: category.label,
  icon: category.icon,
  run: () => {
    showControl()
    openPanel(category)
  },
}))

const MENU = [
  { name: '背包', icon: 'richang.png', run: openBackpack },
  { name: '旅行', icon: 'lvyou.png', run: openTravel },
  { name: '邮箱', icon: 'haoyou.png', run: openEmail },
  { name: '设置', icon: 'guanli.png', run: openSetup },
  { name: '档案', icon: 'dangan.png', run: openPetInfo },
]

export function openBackpack(): void {
  if (open) closePanel()
  showControl()
  control.classList.add('choosingBackpack')
}

const control = div('control')
control.dataset.hit = ''
document.body.appendChild(div('ui-control', control))

let shown = false
let hideTimer = 0
let introTimer = 0
let open: { category: typeof categories[number]; page: number } | null = null

/**
 * Centered under the pet's feet; when there is no room below, mirrored above its head. Kept on screen.
 * Native iPads use the original toolbar size; other touch hosts grow it with the pet.
 */
function place(): void {
  const size = petSize()
  const scale = toolbarScaleFor(size, (innerWidth - 2 * EDGE) / BAR_WIDTH, touch, window.qqpet.deviceKind)
  const height = BAR_HEIGHT * scale
  const half = (BAR_WIDTH * scale) / 2 + EDGE
  const feet = info.lastY + size * FEET
  const onTop = feet > innerHeight - EDGE - height
  control.classList.toggle('up', onTop)
  control.style.left = `${Math.min(Math.max(info.lastX + size / 2, half), innerWidth - half)}px`
  control.style.top = `${onTop ? info.lastY + size * HEAD : feet}px`
  control.style.transform = `scale(${scale})`
  setBubbleLift(shown && onTop ? Math.max(height - size * HEAD, 0) : 0)
}

const icons: HTMLElement[] = []
const menus = div(
  'menus fcc',
  ...MENU.map((g) => {
    const icon = div('menuItemIconBox', img('menuItemIcon', ICONS + g.icon))
    icons.push(icon)
    const item = div(
      'menuItem fcc focusPress',
      div('menuTip', g.name),
      icon,
    )
    if (g.run === openBackpack) {
      item.append(div('childrenMenu', ...backpackChoices.map(choice =>
        button('childrenMenuItem fc', choice.run, img('childrenMenuItemIcon', ICONS + choice.icon), choice.label),
      )))
      item.addEventListener('click', event => {
        if (!(event.target as Element).closest('.childrenMenu')) openBackpack()
      })
    } else {
      item.addEventListener('click', g.run)
      item.addEventListener('mouseenter', () => control.classList.remove('choosingBackpack'))
    }
    item.addEventListener('mouseenter', () => {
      clearTimeout(introTimer)
      highlight(-1)
      clearTimeout(hideTimer)
    })
    item.addEventListener('mouseleave', scheduleHide)
    return item
  }),
)
control.appendChild(menus)

document.addEventListener('pointerdown', event => {
  if (control.classList.contains('choosingBackpack') && !control.contains(event.target as Node)) {
    control.classList.remove('choosingBackpack')
    scheduleHide()
  }
})

const highlight = (n: number): void => icons.forEach((icon, i) => icon.classList.toggle('hoverMenuItemIcon', i === n))

/** Lights the menu icons up one after another when the bar appears. */
function intro(n = 0): void {
  highlight(n)
  if (n < icons.length) introTimer = window.setTimeout(() => intro(n + 1), 150)
}

/** Pressing the pet shows the bar. */
export function showControl(): void {
  if (save.isBury) return
  clearTimeout(hideTimer)
  if (shown) return
  shown = true
  control.classList.add('showControl')
  place()
  intro()
}

/** The bar hides 1.5 s (5 s on touch screens) after the pointer leaves it, unless an inventory panel is open. */
export function scheduleHide(): void {
  clearTimeout(hideTimer)
  if (open || control.classList.contains('choosingBackpack')) return
  hideTimer = window.setTimeout(hide, HIDE_MS)
}

function hide(): void {
  shown = false
  control.classList.remove('showControl', 'choosingBackpack')
  place()
}

let list: HTMLElement | null = null

function openPanel(category: typeof categories[number], page = 1): void {
  control.classList.remove('choosingBackpack')
  open = { category, page }
  menus.style.display = 'none'
  const { list: goods, totalPage } = category.list(page, PAGE)
  const turn = (d: number) => (): void => {
    if (page + d >= 1 && page + d <= totalPage) openPanel(category, page + d)
  }
  if (category === decorations && useTaitai()) {
    const next = wardrobePanel(goods, page, totalPage, (delta) => turn(delta)(), closePanel)
    if (list) list.replaceWith(next)
    else control.appendChild(next)
    list = next
    return
  }
  let picked: BackpackItem | null = null
  const items = goods.map((g) =>
    div(
      'goodItem',
      div(
        'goodItemIconBox fcc',
        div('goodInfo', div('goodName', g.name), ...g.lines.map((l) => div('goodDatas', l))),
        Object.assign(img('goodItemIcon', g.url), {
          onclick: () => {
            // A tap hovers what it touches: the first one shows the good's info, the next uses it.
            if (touch && picked !== g) return void (picked = g)
            g.use()
          },
        }),
      ),
    ),
  )
  const next = div(
    'goodList focusPress',
    div('goodCategoryName', category.label),
    button('goodClose', closePanel),
    div(
      'goodListMain fcc',
      button('toLeft', turn(-1)),
      div(
        'goods f1 fC h100',
        div('fc f1', ...(items.length ? items : [div('goodsNone tc w100', ' 空空如也~~ ')])),
      ),
      button('toRight', turn(1)),
    ),
  )
  if (list) list.replaceWith(next)
  else control.appendChild(next)
  list = next
}

function closePanel(): void {
  open = null
  list?.remove()
  list = null
  menus.style.display = ''
  scheduleHide()
}

onInfoChange((key) => {
  if (key === 'lastX' || key === 'lastY' || key === 'growth') place()
})
onGoodsChange((type) => {
  if (type === 'decoration' && open?.category === decorations) openPanel(decorations, open.page)
  if (type === 'background' && open?.category === backgrounds) {
    const pages = Math.ceil(save.selfGoodDatas.background.length / PAGE)
    openPanel(open.category, Math.min(open.page, Math.max(pages, 1)))
  }
})

window.addEventListener('taitai-outfit', () => {
  if (open?.category === decorations) openPanel(decorations, open.page)
})
