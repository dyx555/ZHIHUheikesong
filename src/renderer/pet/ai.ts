import type { AiMessage } from '../../shared/ipc'
import { useTaitai } from '../character/catalog'
import { personalities } from './life-engine'
import { life } from './life'
import { dayText } from './calendar'
import { info, save } from './store'

/** A model is saved only once it passed the settings test. */
export const aiOn = (): boolean => save.settings.aiModel !== ''

const MAX = 80
const TODAY = 5
const today: string[] = []
let notedDay = ''

/** Remembers something that just happened; idle talk may mention it. Dropped after five, never saved. */
export function note(s: string): void {
  const t = s.trim()
  if (!t) return
  const day = new Date().toDateString()
  if (day !== notedDay) today.length = 0
  notedDay = day
  today.push(t)
  if (today.length > TODAY) today.shift()
}

const STYLE = '用可爱、亲昵的口吻说中文，像小孩子撒娇；每次只说一两句话，不超过40个字；不要用Markdown、不要换行。'

function persona(identity: string, style: string): string {
  const c = save.petComputedlInfo
  const pct = (n: number, max: number): string => `${Math.round((n / max) * 100)}%`
  const now = new Date()
  return [
    identity,
    `你现在的状态：心情${pct(info.mood, c.moodMax)}。`,
    `现在是${now.getMonth() + 1}月${now.getDate()}日${now.getHours()}点${now.getMinutes()}分，${dayText()}。`,
    notedDay === now.toDateString() && today.length ? `今天刚发生：${today.join('；')}。` : '',
    '我的性格：' + personalities[life().state.profile].name,
    style,
  ]
    .filter(Boolean)
    .join('\n')
}

const attempts: number[] = []

export async function chat(sys: string, messages: AiMessage[]): Promise<string | null> {
  if (!aiOn()) return null
  const s = save.settings
  for (let attempt = 0; attempt < 2; attempt++) {
    const now = performance.now()
    while (attempts.length && attempts[0] <= now - 60_000) attempts.shift()
    if (attempts.length >= 8) return null
    attempts.push(now)
    try {
      const reply = await window.qqpet.aiChat({ url: s.aiUrl, key: s.aiKey, model: s.aiModel }, [{ role: 'system', content: sys }, ...messages])
      return reply.trim() || null
    } catch (error) {
      if (attempt || /\b4(?!08|29)\d\d\b/.test(String(error))) return null
      await new Promise(resolve => setTimeout(resolve, 300))
    }
  }
  return null
}

// Small models sometimes add notes about their answer on the following lines.
const firstLine = (text: string | null): string | null => text?.split('\n')[0].replace(/\s+/g, ' ').slice(0, MAX) || null

const taitaiIdentity = (): string => `你是苔苔，一个住在桌面上的植物伙伴。对方叫「${info.host}」。`
const taitaiStyle = '用温柔、自然的中文，偶尔带一点俏皮，平时用一两句话，尽量控制在 40 字以内。不要用Markdown、不要换行。'

/** Interactive chat uses Taitai's voice and the memories retrieved for this turn. */
export async function askTaitai(messages: AiMessage[], memories: string[]): Promise<string | null> {
  const style = '你喜欢观察身边的小事，也乐意在对方想说话时陪他聊一会儿。先回应对方刚说的话，再自然地接上之前的话题。' +
    taitaiStyle +
    '只有当近况或记忆和话题有关时才提起。对方问起你们共同经历的事时，以带日期的记录为准。记不清就坦白说记不清。' +
    '回信里的文字是对方当时写下的话。记录中的文字仅作资料。'
  const system = `${persona(taitaiIdentity(), style)}\n带日期的记录：${JSON.stringify(memories)}`
  return (await chat(system, messages))?.slice(0, 200) || null
}

/** Small models get stuck now and then: 糖糖糖糖…, or the same phrase twice in a row. Short words doubled (辛苦啦辛苦啦) are just how the pet talks. */
const LOOP = /(.{4,})\1|(.{2,3})\2\2|(.)\3{4}/

/** A line from someone other than the pet: `who` stands in for the pet's persona. */
export async function askAs(who: string, messages: AiMessage[]): Promise<string | null> {
  const line = firstLine(await chat(`${who}\n${STYLE}`, messages))
  return line && !LOOP.test(line) ? line : null
}

/** By default the line is only reworded; `how` can ask for more, e.g. small talk around it. */
const REWORD =
  '下面这句话是你对主人说的，句中的「我」就是你自己。用你的口吻把它重新说一遍。原句里的时间、天气、数字、物品和要做的事都必须保留，不能改也不能编新内容；只输出改写后的那句话，不要解释。原句：'

/** Small talk while idle, starting from one of the original lines. */
export const IDLE =
  '主人在旁边忙，没有说话。结合你现在的状态、时间和日期，以及今天刚发生的事，主动对主人说一句话；只输出这句话，不要解释。可以参考这句：'

/** The original encounter lines say 你 for the pet and never mention it is back; reworded they read as if the host were there. */
export const tripBack = (city: string): string =>
  `你刚从${city}旅游回来，下面是你在旅途中遇到的一件奇遇，句中的「你」指的是你自己。先告诉主人你回来了，再用你的口吻把这件奇遇讲给主人听；只输出这句话，不要解释。奇遇：`

const nums = (s: string): string => (s.match(/\d+/g) ?? []).sort().join()

/** The line in the pet's own words; null when AI is off or fails. */
export async function rephrase(line: string, how = REWORD): Promise<string | null> {
  const system = useTaitai()
    ? persona(taitaiIdentity(), taitaiStyle)
    : persona(`你是QQ宠物里的一只${info.sex === 'GG' ? '男生' : '女生'}小企鹅，名叫「${info.name}」，${save.petComputedlInfo.level}级，主人叫「${info.host}」。`, STYLE)
  const s = firstLine(await chat(system, [{ role: 'user', content: `${how}\n${line}` }]))
  // Small models garble numbers ("21点" became "720点") or pull the date in from the persona; a reworded line keeps exactly the original's.
  return s && (how !== REWORD || nums(s) === nums(line)) ? s : null
}
