import { life, saveLife } from '../pet/life'
import { personalities, routines } from '../pet/life-engine'
import { goodOf } from '../pet/data/goods'
import { avatar, growthPerMinute, info, luck, save, setInfo } from '../pet/store'
import { openBox } from './box'
import './css/petinfo.css'
import { formatDate } from './date'
import { button, div, img, typeable } from './dom'
import { progress } from './progress'
import { age, status } from './state'

let close = (): void => {}

const small = (cls: string, label: string, value: string | number): HTMLElement =>
  div(`${cls} smallRow`, div('smallLabel', label), div('smallValue', String(value)))

const cell = (label: string, ...value: (Node | string)[]): HTMLElement => div('statCell fc', div('label', label), ...value)
const meter = (label: string, n: number, m: number, text?: string): HTMLElement => cell(label, div('statBar f1', progress(n, m, { graded: !text, text })))

/** The tray status panel's numbers. */
function fillStats(stats: HTMLElement): void {
  const c = save.petComputedlInfo
  stats.replaceChildren(
    meter('成长：', info.growth - c.upGrowth, c.nextGrowth - c.upGrowth, `${Math.round(info.growth)} / ${c.nextGrowth}`),
    meter('心情：', info.mood, 1000),
    cell('年龄：', age(info.onLineTime | 0)),
    cell('成长速度：', `${Math.round(growthPerMinute() * 60)}/小时`),
    cell('状态：', ...status()),
    cell('在线时间：', `${info.onlineDataTime | 0}分钟`),
  )
}

function achievement(src: string, title: string, n: number): HTMLElement[] {
  return n ? [div('cjbox', Object.assign(img('cjImg', src), { title: `${title}*${n}` }))] : []
}

function nameRow(cls: string, label: string, key: 'name' | 'host', saved: () => void): HTMLElement {
  const input = typeable(Object.assign(document.createElement('input'), { className: 'input', type: 'text', maxLength: 20, value: info[key] }))
  const commit = (): void => {
    const v = input.value.trim()
    if (!v) return void (input.value = info[key])
    setInfo(key, v)
    saved()
  }
  input.setAttribute('aria-label', label)
  return div(`${cls} rightRow fcb`, div('label', label), input, button('but panel-button', commit, '保存'))
}

export function openPetInfo(): void {
  close()
  const g = save.gameSaveDatas
  const portrait = img('img penguin_breathe', avatar())
  const head = div(
    'headImg fcc',
    div(
      'cjList fw',
      ...achievement('pet/achievement/travel.svg', '旅行成就', g.travel_china_num),
      ...achievement('pet/achievement/ddw.svg', '逗宠成就', g.ddw),
    ),
    portrait,
  )

  const lucky = Object.assign(document.createElement('span'), { title: '幸运值越高，旅游奇遇概率越高' })
  const birthday = small('birthDay', '生日：', formatDate(info.birthDay, 'YYYY-MM-DD'))
  const title = div('name toe fcc')
  const retitle = (): void => void (title.textContent = `${info.host}家的${info.name}`)
  const stats = div('stats')
  const readouts: [HTMLElement, () => string | number][] = []
  const liveSmall = (cls: string, label: string, value: () => string | number): HTMLElement => {
    const row = small(cls, label, value())
    readouts.push([row.lastElementChild as HTMLElement, value])
    return row
  }

  const state = life().state
  const preset = document.createElement('select')
  preset.setAttribute('aria-label', '性格与兴趣')
  personalities.forEach(({ name }, i) => preset.add(new Option(name, String(i))))
  preset.value = String(state.profile)
  preset.addEventListener('change', () => { state.profile = Number(preset.value); saveLife(); refresh() })
  const interests = div('interests')
  const traits = div('traits')
  const main = div(
    'petInfoMain',
    div('profile-summary', head, title, div('luckyFatigue toe fcc', lucky),
      liveSmall('together', '共同生活：', () => Math.max(1, 1 + Math.floor((Date.now() / 1000 - info.birthDay) / 86400)) + '天')),
    div('profile-details', nameRow('petName', '宠物昵称：', 'name', retitle), nameRow('hostName', '主人昵称：', 'host', retitle),
      div('profile-facts', small('sex', '性别：', info.sex), birthday, liveSmall('level', '等级：', () => save.petComputedlInfo.level)),
      div('personalProfile', div('profile-personality', '性格与兴趣', preset), interests, traits),
      div('profile-facts', liveSmall('intel', '智力：', () => info.intel), liveSmall('strong', '武力：', () => info.strong), liveSmall('charm', '魅力：', () => info.charm))),
    div('profile-status', div('label', '宠物状态'), stats),
  )
  // Update only readouts: rebuilding the panel would discard draft names and native input focus.
  const refresh = (): void => {
    const { profile } = personalities[state.profile]
    const t = profile.traits
    interests.textContent = '兴趣：' + profile.interests.map(k => routines[k].label).join('、')
    traits.textContent = `好奇 ${t.curiosity} · 活跃 ${t.activity} · 创造 ${t.creativity} · 社交 ${t.sociability} · 独处 ${t.solitude}`
    fillStats(stats)
    for (const [node, value] of readouts) node.textContent = String(value())
    retitle()
    lucky.textContent = `幸运值：${luck()}`
    const src = avatar()
    if (portrait.getAttribute('src') !== src) portrait.src = src
    const bg = save.selfGoodUseOption.background
    head.style.backgroundImage = bg ? `url(${goodOf('background', bg.id).url})` : ''

  }
  refresh()
  const timer = setInterval(refresh, 1000)
  close = openBox(div('ui-petinfo', main), {
    title: '个人档案',
    onClose: () => {
      clearInterval(timer)
      window.qqpet.setFocusable(false)
      close = () => {}
    },
  })
  // While the panel is open the window must be a key target, or the IME stays on the previous app
  // and Chinese input lands elsewhere ("goes to both sides").
  window.qqpet.setFocusable(true)
}
