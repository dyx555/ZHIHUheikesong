import { travelWishText } from '../pet/life-engine'
import { life, answerWish } from '../pet/life'
import { elapsed } from '../pet/activity'
import CHINA from '../pet/data/china.json'
import { cancelTrip, PROVINCES, travel } from '../pet/jobs'
import { speak } from '../pet/pet'
import { activity, save, update } from '../pet/store'
import { albumView } from './album'
import { windowView } from './window-view'
import { openBox } from './box'
import './css/travel.css'
import { div, img, panelButton } from './dom'

const SVG = 'http://www.w3.org/2000/svg'

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  return e
}

const shortName = (name: string): string => name.replace(/(?:维吾尔|回族|壮族)?自治区$|特别行政区$|[省市]$/, '')

function stopTravel(): void {
  if (!activity('trip')) return
  cancelTrip()
  speak({ c: 'state', s: 'overTripUp', now: true }, 'speak')
}

let open = false

/** The map and album share one window while their existing trip and collection data stay live. */
export function openTravel(): void {
  if (open) return
  open = true

  const map = svg('svg', { viewBox: `0 0 ${CHINA.w} ${CHINA.h}`, 'aria-label': '旅行地图' })
  const regionPicker = document.createElement('select')
  regionPicker.className = 'travel-region-name'
  regionPicker.setAttribute('aria-label', '查看地区记录')
  regionPicker.add(new Option('选一个地区', ''))
  for (const region of PROVINCES) regionPicker.add(new Option(region.name, region.name))
  const regionStatus = div('travel-caption')
  let selected = save.gameSaveDatas.travel_china[0]?.name ?? ''
  let pickerFocused = false
  regionPicker.addEventListener('pointerdown', () => {
    if (document.hasFocus()) return
    pickerFocused = true
    window.qqpet.setFocusable(true)
  })
  regionPicker.addEventListener('change', () => { selected = regionPicker.value; updateSelection() })
  const visits = (name: string): number => save.gameSaveDatas.travel_china.find(t => t.name === name)?.value ?? 0
  function updateSelection(): void {
    for (const region of regions) {
      const current = region.name === selected
      region.path.classList.toggle('is-selected', current)
      if (region.path.hasAttribute('tabindex')) region.path.setAttribute('aria-pressed', String(current))
    }
    regionPicker.value = selected
    regionStatus.textContent = !selected ? '查看该地区的旅行记录' : visits(selected) ? `到访 ${visits(selected)} 次` : '还没有到访'
  }
  const regions = CHINA.provinces.map((p) => {
    const path = svg('path', { d: p.d })
    const status = new Text()
    path.appendChild(svg('title', {})).append(status)
    const coast = p.name === '香港特别行政区' || p.name === '澳门特别行政区'
    const label = svg('text', { x: p.x + (coast ? 19 : 0), y: p.y + (p.name === '澳门特别行政区' ? 13 : 0) })
    label.textContent = shortName(p.name)
    if (PROVINCES.some(region => region.name === p.name)) {
      path.setAttribute('tabindex', '0')
      path.setAttribute('role', 'button')
      const pick = (): void => { selected = p.name; updateSelection() }
      path.addEventListener('click', pick)
      path.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() }
      })
    }
    map.append(path)
    return { name: p.name, path, status, label }
  })
  map.append(...regions.map(r => r.label))

  const total = PROVINCES.length
  const count = div('travel-count')
  const meter = document.createElement('progress')
  meter.className = 'travel-meter'
  meter.max = total
  meter.setAttribute('aria-label', '地区到访进度')
  const badge = img('travel-badge', 'pet/achievement/travel.svg')
  badge.alt = ''
  const progress = div('travel-side-card', div('travel-caption', '已到访地区'), div('travel-progress-line', count, badge), meter)
  const tripStatus = div('travel-caption', '每次旅行约 60 分钟')
  const go = panelButton('panel-button primary', () => { travel(); refresh() })
  const later = panelButton('panel-button quiet', () => { answerWish('defer'); refresh() }, '稍后提醒')
  const decline = panelButton('panel-button quiet', () => { answerWish('decline'); refresh() }, '这次不去')
  const stop = panelButton('panel-button', () => { stopTravel(); refresh() }, '结束旅行')
  const finish = panelButton('panel-button', () => windowView({
    title: '完成旅游成就',
    msg: '领取成就后，地图将重新点亮。相簿和背包中的收藏会保留。确认领取吗？',
    ok: (close) => {
      if (save.gameSaveDatas.travel_china.length === total) {
        update('gameSaveDatas', { travel_china: [], travel_china_num: save.gameSaveDatas.travel_china_num + 1 })
      }
      close()
      refresh()
    },
  }), '领取旅行成就')

  function refresh(): void {
    const visited = save.gameSaveDatas.travel_china.length
    for (const region of regions) {
      const n = visits(region.name)
      const status = n ? `${region.name} · 到访 ${n} 次` : `${region.name} · 还没有到访`
      region.path.classList.toggle('is-visited', Boolean(n))
      if (region.path.hasAttribute('tabindex')) region.path.setAttribute('aria-label', status)
      region.status.data = status
    }
    updateSelection()
    count.textContent = `${visited} / ${total}`
    meter.value = visited
    const earned = save.gameSaveDatas.travel_china_num
    badge.hidden = earned === 0
    badge.title = `旅行成就 × ${earned}`
    finish.hidden = visited !== total
    const city = activity('trip')
    const wish = !city && life().state.wish
    tripStatus.textContent = city ? `${city} · 已旅行 ${elapsed() | 0} 分钟` : wish ? travelWishText : '每次旅行约 60 分钟'
    go.textContent = wish ? '同意出发' : '随机出发'
    go.hidden = Boolean(city)
    stop.hidden = !city
    later.hidden = decline.hidden = !wish
  }

  const legend = div('travel-legend', div('visited', '已到访'), div('', '未到访'))
  const mapPane = div('travel-map-pane', div('travel-map', map, legend), div('travel-aside', progress,
    div('travel-side-card travel-region', div('travel-caption', '地区记录'), regionPicker, regionStatus),
    div('travel-depart', tripStatus, go, stop, later, decline, finish)))
  const albumPane = div('travel-album-pane')
  const tabs = ['旅行地图', '相簿'].map((label, i) => panelButton('panel-tab', () => pickTab(i), label))
  function pickTab(i: number): void {
    tabs.forEach((tab, j) => tab.setAttribute('aria-pressed', String(i === j)))
    mapPane.hidden = i !== 0
    albumPane.hidden = i !== 1
    if (i === 1) albumPane.replaceChildren(albumView())
  }
  pickTab(0)
  refresh()
  const timer = window.setInterval(refresh, 1000)
  openBox(div('ui-travel', div('panel-tabs', ...tabs), mapPane, albumPane), {
    title: '旅行与相簿',
    onClose: () => {
      clearInterval(timer)
      if (pickerFocused) window.qqpet.setFocusable(false)
      open = false
    },
  })
}
