import { spaces } from '../pet/spaces'
import { windowView } from './window-view'
import { syncTrip } from '../pet/jobs'
import { machine, rest, speak, taitai } from '../pet/pet'
import type { TrayMenuItem } from '../../shared/ipc'
import { save, setPaused, setTray, update } from '../pet/store'
import { openChat } from './chat'
import { backpackChoices } from './control'
import './css/menu.css'
import { button, div } from './dom'
import { frame } from './frame'
import { openPetInfo } from './petinfo'
import { openSetup } from './setup'
import { openTravel } from './travel'
import { openJournal } from './journal'
import { openEmail } from './email'
import { openState } from './state'
import { visitFriend } from './visit'

const WIDTH = 110

interface Item {
  label: string
  run?: () => void
  children?: Item[]
  /** Shows the check mark. */
  on?: boolean
  title?: string
}

let current: HTMLElement | null = null
let trayActions: (() => void)[] = []
window.qqpet.onTrayMenuAction?.((action) => {
  const run = trayActions[action]
  trayActions = []
  run?.()
})

export function closeMenu(): void {
  current?.remove()
  current = null
}

function quit(): void {
  closeMenu()
  if (!save.havePet) return window.qqpet.quit()
  machine.play({ a: 'exit', s: () => setTray('leave'), e: () => window.qqpet.quit() })
}

export function setHidden(on: boolean): void {
  document.body.classList.toggle('petHidden', on)
  update('settings', { hidden: on })
}
document.body.classList.toggle('petHidden', save.settings.hidden)

function toggleHidden(): void {
  if (save.settings.hidden) speak({ s: '[host],我出来啦~~有没有想我啊', now: true }, 'appear', { start: () => setHidden(false) })
  else speak({ s: '[host],我隐身啦~~', now: true }, 'hide', { end: () => setHidden(true) })
}

function togglePaused(): void {
  syncTrip(Date.now())
  setPaused(!save.settings.paused)
  speak({ c: 'state', s: save.settings.paused ? 'stopGrowth' : 'startGrowth', now: true }, 'speak')
}

function items(adopt: () => void): Item[] {
  const manager = spaces
  const leave = { label: '退出宠物', run: quit }
  if (!save.havePet) return [{ label: '选择宠物', run: adopt }, leave]
  const help = {
    label: '设置帮助',
    children: [
      { label: '宠物资料', run: openPetInfo },
      { label: '系统设置', run: openSetup },
    ],
  }
  const state = { label: '宠物状态', run: () => openState(innerWidth / 2, innerHeight / 2) }
  return [
    ...(manager ? [
      {label: '回家', run: () => void manager.move('home','user').catch(e => windowView({title:'回家', msg:String(e)}))},
      {label: '召唤苔苔', run: () => void manager.move('desktop','user').then(() => setHidden(false)).catch(e => windowView({title:'召唤苔苔', msg:String(e)}))},
      {label: '苔苔在哪里', run: () => windowView({title:'苔苔在哪里', msg: manager.pending ? '正在切换空间' :
        manager.settled ? {desktop:'电脑桌面', home:'实体苔藓小屋', travel:'旅行世界'}[manager.space] : '正在确认小屋显示状态'})},
    ] : []),
    { label: '聊一聊', run: openChat },
    { label: '旅行与相簿', run: openTravel },
    { label: '我的信箱', run: openEmail },
    { label: '背包', children: backpackChoices },
    { label: save.settings.hidden ? '显示宠物' : '隐藏宠物', run: toggleHidden },
    help,
    { ...state, label: '我的生活' },
    { label: '生活日记', run: () => openJournal() },
    { label: '旅行记录', run: () => openJournal(true) },
    { label: '个人档案', run: openPetInfo },
    { label: save.settings.paused ? '开始成长' : '停止成长', on: save.settings.paused, run: togglePaused },
    {
      label: '一起玩耍',
      children: [
        ...(taitai ? [{ label: '给苔藓浇水', run: () => taitai?.water() }] : []),
        { label: '休息一下', run: () => void (rest() || speak({ s: '[host]，我现在还不想躺下呢~', now: true }, 'speak')) },
        { label: '找朋友玩', run: visitFriend },
      ],
    },
    leave,
  ]
}

const pick = (it: Item) => (): void => {
  if (it.children) return
  closeMenu()
  it.run!()
}

function list(entries: Item[], toLeft: boolean): HTMLElement {
  return div(
    'menuList fC py6',
    ...entries.map((it) => {
      const sub = it.children && div(`r_cMain${toLeft ? ' toLeft' : ''}`, frame(div('CMenuList fC', ...it.children.map(child))))
      if (sub) sub.style.width = `${WIDTH}px`
      const row = button(
        'menu fc',
        pick(it),
        div(it.on ? 'chooseDo py2' : 'choose py2'),
        div('centent f1 py2', it.label),
        sub ? div('right py2', sub) : div('rightNormal py2'),
      )
      row.title = it.title ?? ''
      return row
    }),
  )
}

const child = (it: Item): HTMLElement => button('menuC fc', pick(it), div('chooseC py2'), div('cententC f1 py2', it.label), div('rightNormalC py2'))

/**
 * Opens the context menu at window point (x, y), toward the screen's middle:
 * from the pet its corner sits at the cursor, from the tray it is centered on x.
 */
export function openMenu(at: { x: number; y: number; pet: boolean }, adopt: () => void): void {
  closeMenu()
  const entries = items(adopt)
  if (!at.pet && window.qqpet.popupTrayMenu) {
    trayActions = []
    const nativeItems = (list: Item[]): TrayMenuItem[] => list.map((item) => ({
      label: item.label,
      checked: item.on,
      toolTip: item.title,
      ...(item.children ? { children: nativeItems(item.children) } : { action: trayActions.push(pick(item)) - 1 }),
    }))
    window.qqpet.popupTrayMenu(nativeItems(entries))
    return
  }
  const { x, y } = at
  const left = Math.min(Math.max(at.pet ? x : x - WIDTH / 2, 0), innerWidth - WIDTH)
  const menu = div('rightMenu', frame(list(entries, left + 2 * WIDTH > innerWidth)))
  menu.dataset.hit = ''
  menu.style.width = `${WIDTH}px`
  menu.style.left = `${left}px`
  if (y < innerHeight / 2) menu.style.top = `${Math.max(y, 0)}px`
  // Reach one row past y so a cursor at (x, y) is on the menu, or the hover check closes it at once.
  else menu.style.bottom = `${Math.max(innerHeight - y - 1, 0)}px`
  current = div('ui-menu', menu)
  document.body.appendChild(current)
}
