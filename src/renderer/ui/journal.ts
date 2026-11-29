import { life, lifeEvents } from '../pet/life'
import { eventLine, localDay, midnight } from '../pet/memory'
import { save } from '../pet/store'
import { readDiary } from '../pet/writing'
import { openBox } from './box'
import { button, div } from './dom'
import { openTravel } from './travel'
import './css/writing.css'

export function openJournal(trips = false, selected?: string): void {
  const today = localDay(Date.now())
  const day = document.createElement('select')
  day.setAttribute('aria-label', '记录日期')
  const events = lifeEvents(0, Date.now()).filter(e => e.source === 'user-trip')
  const days = trips ? events.map(e => localDay(e.end)) :
    [today, ...Object.keys(save.saveJsonData).filter(k => k.startsWith('diary.')).map(k => k.slice(6))]
  for (const d of [...new Set(days)].sort().reverse()) day.add(new Option(d, d))
  const page = div('writingScroll')
  function render(): void {
    const d = day.value
    if (!d) { page.replaceChildren('还没有旅行记录。'); return }
    const records = trips ? events.filter(e => localDay(e.end) === d) : lifeEvents(midnight(d), midnight(d, 1) - 1)
    const diary = trips ? undefined : readDiary(d)
    page.replaceChildren(...(trips ? [] : [
      div('writingBody', diary?.body ?? '今天的日记会在这一天结束后写下。'), div('writingHeading', '当天活动'),
    ]), ...records.map(e => div('writingRow', new Date(e.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '　' + eventLine(e))),
    ...(records.length ? [] : ['还没有已结束的活动。']))
    if (!trips) {
      const start = midnight(d)
      const next = midnight(d, 1)
      const related = events.find(e => e.type === 'return' && e.start < next && e.end >= start)
      if (related) {
        page.append(button('writingButton', () => openJournal(true, localDay(related.end)), related.place + ' · 查看旅行记录'))
      } else if (records.some(e => e.source === 'user-trip') || (life().state.phase === 'traveling' && life().state.tripStart < next)) {
        page.append(button('writingButton', () => openJournal(true, d), '查看旅行记录'))
      }
    }
  }
  if (selected && days.includes(selected)) day.value = selected
  day.onchange = render
  render()
  openBox(div('writingPanel journal-panel', day, page,
    ...(trips ? [button('writingButton', openTravel, '打开旅行地图与相簿')] : [])), { title: trips ? '旅行记录' : '生活日记' })
}

