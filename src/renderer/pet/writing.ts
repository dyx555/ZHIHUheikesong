import { aiOn, chat } from './ai'
import { life, lifeEvents } from './life'
import { personalities, routines, type LifeEvent } from './life-engine'
import { insertLetter, readMails, writeMails, type Live } from './mail'
import { eventLine, localDay, memoryLine, memoryList, midnight, recall, remember, type Memory } from './memory'
import { info, save, update } from './store'

const openings = {
  letter: ['有件事想说给你听。', '把这几行悄悄寄给你。', '展信好呀！'],
  diary: ['我想记住这一页。', '我把今天留在这里。', '我来理一理今天的思绪。'],
}
type Form = keyof typeof openings

function draft(form: Form, facts: string[], memories: Memory[], useAI: boolean, replace: (body: string) => void): string {
  const profile = life().state.profile
  const lines = [...new Set(facts)].slice(0, 8)
  if (!lines.length) lines.push('我还没有可以细说的活动记录。')
  const compose = (voice: number, selected: number[]): string => [
    form === 'letter' ? info.host + '：' : '', openings[form][voice],
    ...selected.map(i => lines[i]),
    ...memories.map(m => '我还记得，' + memoryLine(m)),
    form === 'letter' ? '——' + info.name : '',
  ].filter(Boolean).join('\n')
  const basic = compose(profile, lines.slice(0, 3).map((_, i) => i))
  if (useAI && aiOn()) {
    // Constrained generation: the model edits tone, emphasis and ordering using source-backed clauses.
    void chat('你在编写' + (form === 'letter' ? '寄给主人分享经历的信' : '写给自己看的第一人称日记') +
      '。根据人格、事实和回忆编排正文。只返回 JSON {"voice":开头索引,"lines":[一至三个不重复的事实索引]}，索引从0开始。',
      [{ role: 'user', content: JSON.stringify({ persona: personalities[profile].name, openings: openings[form], facts: lines, memories: memories.map(memoryLine) }) }])
      .then(raw => {
        if (!raw) return
        try {
          const plan = JSON.parse(raw)
          if (!Number.isInteger(plan.voice) || !openings[form][plan.voice] || !Array.isArray(plan.lines) ||
              !plan.lines.length || plan.lines.length > 3 || new Set(plan.lines).size !== plan.lines.length ||
              !plan.lines.every((i: number) => Number.isInteger(i) && i >= 0 && i < lines.length)) return
          replace(compose(plan.voice, plan.lines))
        } catch { /* Keep the delivered local edition for invalid output. */ }
      })
  }
  return basic
}

function revise(letter: Live, body: string): void {
  const mails = readMails()
  const m = mails[letter.d]
  if (m && !m.e && m.k === letter.k && !m.read) {
    m.body = body
    writeMails(mails)
  }
}

/** Called in the same synchronous settlement as the trip, even when the album is full. */
export function travelLetter(at: number, city: string, photo?: string): void {
  const events = lifeEvents(at, at).filter(e => e.place === city)
  const returned = events.filter(e => e.type === 'return').at(-1)
  if (!returned) return
  const key = 'trip-' + returned.id
  const mails = readMails()
  if (Object.values(mails).some(m => m.k === key)) return
  const index = events.indexOf(returned)
  const encounter = events[index - 1]?.type === 'encounter' ? events[index - 1] : undefined
  const facts = [eventLine(returned), ...(encounter ? [eventLine(encounter)] : [])]
  const past = recall(city, returned.start - 1, undefined, 1)
  const body = draft('letter', facts, past, localDay(at) === localDay(Date.now()), text => revise(letter, text))
  const letter = insertLetter(mails, key, at, photo ? '来自' + city + '的明信片' : city + '旅行来信', body, photo, encounter?.items)
  writeMails(mails)
}

export interface Diary { day: string; body: string }
export const readDiary = (day: string): Diary | undefined => JSON.parse(save.saveJsonData['diary.' + day] || 'null') ?? undefined

/** Called after trip and life catch-up. The watermark is the open (not yet journaled) local day. */
export function settleWriting(now: number): boolean {
  const today = localDay(now)
  const cursor = save.saveJsonData.writingDay
  if (cursor && cursor >= today) return false
  const mails = readMails()
  const sent = new Set(Object.values(mails).map(m => m.k))
  const events = lifeEvents(cursor ? midnight(cursor) : 0, now)
  let day = cursor || localDay(events.reduce((first, e) => Math.min(first, e.start), now))
  const memories = memoryList(now)
  const offline = events.filter(e => e.type === 'offline')
  const buckets = new Map<string, LifeEvent[]>()
  for (const e of events) {
    const key = localDay(e.end)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(e)
  }
  const fields: Record<string, string> = {}
  const born = new Date(info.birthDay * 1000)
  let arrived = false
  while (day <= today) {
    const start = midnight(day)
    const next = midnight(day, 1)
    const date = new Date(start)
    const years = date.getFullYear() - born.getFullYear()
    if (years > 0 && date.getMonth() === born.getMonth() && date.getDate() === born.getDate()) {
      const anniversary = { id: 'anniversary-' + day, at: start, text: `我和主人已经共同生活${years}周年了。` }
      remember(anniversary)
      if (!memories.some(m => m.id === anniversary.id)) memories.push(anniversary)
    }
    const todays = buckets.get(day) ?? []
    const facts = [...todays].sort((a, b) => b.importance - a.importance || b.end - a.end).map(eventLine)
    if (!facts.length && offline.some(e => e.start < next && e.end >= start)) facts.push('我这一天只留下了离线作息摘要。')
    const personal = memories.filter(m => !m.id.startsWith('life-') && m.at >= start && m.at < next)
    facts.unshift(...personal.map(memoryLine))
    const past = recall(todays.map(e => e.place).join(''), start - 1, memories, 1)
    if (day === today && !facts.length) {
      const current = life().state.current
      if (current && current.start <= now && current.end > now) facts.push('我现在正在' + routines[current.kind].label + '。')
    }
    const key = 'daily-' + day
    if (!sent.has(key)) {
      const body = draft('letter', facts, past, day === today, text => revise(letter, text))
      const letter = insertLetter(mails, key, day === today ? now : next - 1, day + ' 的来信', body)
      arrived = true
    }
    const diaryKey = 'diary.' + day
    if (day < today && !save.saveJsonData[diaryKey]) {
      const entry: Diary = { day, body: '' }
      entry.body = draft('diary', facts, past, localDay(next) === today, body => {
        update('saveJsonData', { [diaryKey]: JSON.stringify({ ...entry, body }) })
      })
      fields[diaryKey] = JSON.stringify(entry)
    }
    day = localDay(next)
  }
  if (arrived) writeMails(mails)
  update('saveJsonData', { ...fields, writingDay: today })
  return arrived
}

