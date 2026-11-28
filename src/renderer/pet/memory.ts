import { findGood } from './data/goods'
import { routines, type LifeEvent } from './life-engine'
import { save, update } from './store'

export function localDay(time: number): string {
  const d = new Date(time)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

export function midnight(day: string, offset = 0): number {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date + offset).getTime()
}

export function eventLine(e: LifeEvent): string {
  if (e.type in routines) return `我在${e.place}${e.content}，${e.result}。`
  switch (e.type) {
    case 'wish': return e.place ? `我想去${e.place}看看。` : '我想出去旅行。'
    case 'confirm': return `主人同意我去${e.place}旅行。`
    case 'depart': return `我出发去${e.place}了。`
    case 'defer': return e.place ? `去${e.place}的计划，主人说稍后再聊。` : '旅行的事，主人说稍后再聊。'
    case 'decline': return e.place ? `这次我和主人决定先不去${e.place}。` : '这次我和主人决定先不出发。'
    case 'return': return `我${e.content.startsWith('提前') ? '提前' : ''}从${e.place}回来了。`
    case 'encounter': return `我在${e.place}的奇遇记录写着：“${e.content}”${e.items.length ? '我带回了' + e.items.map(id => findGood(id).name).join('、') + '。' : ''}`
    case 'offline': return '这段离线生活只留下了作息摘要。'
    default: return e.content
  }
}

export interface Memory { id: string; at: number; text: string; mail?: number }
export const personalMemories = (): Memory[] => JSON.parse(save.saveJsonData.personalMemories || '[]')

export function remember(memory: Memory): void {
  const list = personalMemories()
  if (!list.some(m => m.id === memory.id)) update('saveJsonData', { personalMemories: JSON.stringify([...list, memory]) })
}

export function replyTo(mail: number, input: string): boolean {
  const text = input.trim().slice(0, 500)
  if (!text) return false
  const at = Date.now()
  remember({ id: 'reply-' + at + '-' + personalMemories().length, at, text, mail })
  return true
}

// The event log itself is the durable index for trips and user decisions.
const importantPages = new Map<string, { source: string; memories: Memory[] }>()
export function memoryList(until: number): Memory[] {
  const list = personalMemories()
  for (const [key, source] of Object.entries(save.saveJsonData)) {
    if (!key.startsWith('lifeEvents.')) continue
    let page = importantPages.get(key)
    if (page?.source !== source) {
      const events: LifeEvent[] = JSON.parse(source)
      const memories = events.filter(e => e.importance >= 2 || e.source === 'user' || e.items.length)
        .map(e => ({ id: e.id, at: e.end, text: eventLine(e) }))
      importantPages.set(key, page = { source, memories })
    }
    list.push(...page.memories)
  }
  return list.filter(m => m.at <= until)
}

export function recall(query: string, until: number, list = memoryList(until), limit = 3): Memory[] {
  const terms = new Set(query.match(/[\p{L}\d]/gu) || [])
  const score = (m: Memory): number => [...terms].filter(c => (m.mail !== undefined ? '主人回信' + m.text : m.text).includes(c)).length
  return list.filter(m => m.at <= until).map(m => ({ m, score: score(m) }))
    .sort((a, b) => b.score - a.score || b.m.at - a.m.at).slice(0, limit).map(x => x.m)
}

export const memoryLine = (m: Memory): string =>
  `${localDay(m.at)}，${m.mail !== undefined ? '主人给我的回信写着：“' + m.text + '”' : m.text}`

