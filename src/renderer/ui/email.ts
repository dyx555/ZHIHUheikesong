import { give } from '../pet/items'
import { personalMemories, replyTo } from '../pet/memory'
import { findGood } from '../pet/data/goods'
import './css/writing.css'
import { onMailChange, readMails, writeMails, type Live } from '../pet/mail'
import { photoUrl } from '../pet/album'
import { openPhoto } from './album'
import { openBox, openFrame } from './box'
import './css/email.css'
import { formatDate } from './date'
import { button, div, img, typeable } from './dom'
import { frame } from './frame'

const BG = ['bg_01.png', 'bg_02.bmp', 'bg_03.png', 'bg_04.bmp', 'bg_05.bmp', 'bg_06.bmp', 'bg_8.png', 'bg_09.png', 'bg_10.png']

const PAGE = 3

let open = false

function readLetter(id: number): void {
  const mails = readMails()
  const m = mails[id]
  if (!m || m.e || !m.body) return
  m.read = true
  writeMails(mails)
  const favorite = button('writingButton', () => {
    const latest = readMails()
    const entry = latest[id]
    if (!entry || entry.e) return
    entry.favorite = !entry.favorite
    favorite.textContent = entry.favorite ? '取消收藏' : '收藏'
    writeMails(latest)
  }, m.favorite ? '取消收藏' : '收藏')
  const replies = div('replies')
  const refresh = (): void => replies.replaceChildren(...personalMemories().filter(r => r.mail === id)
    .map(r => div('writingRow', '我的回信 · ' + formatDate(r.at / 1000, 'YYYY-MM-DD HH:mm') + '\n' + r.text)))
  refresh()
  const input = typeable(Object.assign(document.createElement('input'), { placeholder: '给我写封回信', maxLength: 500 }))
  const send = (): void => {
    if (replyTo(id, input.value)) { input.value = ''; refresh(); replies.scrollIntoView({ block: 'nearest' }) }
  }
  input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) send() }
  openBox(div('writingPanel', div('writingHeading', m.l), div('writingScroll', div('writingBody', m.body),
    ...(m.p ? [button('', () => openPhoto(m.p!), img('e_photoImg', photoUrl(m.p)))] : []),
    ...(m.souvenirs ?? []).map(id => { const g = findGood(id); return div('writingRow', img('souvenir', g.url), ' 带回的纪念品 · ' + g.name) }),
    replies), favorite, input, button('writingButton', send, '寄出')), { onClose: () => window.qqpet.setFocusable(false) })
}

/** Mail from the save: the original's, and the welcome, birthday and holiday mails. */
export function openEmail(): void {
  if (open) return
  open = true
  // Newest first: keys are send times, and new mail must not land on the last page.
  let favorites = false
  const live = (): Live[] => Object.values(readMails()).filter((m): m is Live => !m.e && (!favorites || !!m.favorite)).sort((a, b) => (b.at ?? b.d * 1000) - (a.at ?? a.d * 1000))
  const act = (list: Live[]): void => {
    const mails = readMails()
    for (const entry of list) {
      const m = mails[entry.d]
      if (!m || m.e || m.body || m.r !== entry.r) continue
      if (m.r) mails[m.d] = { d: m.d, e: true, k: m.k }
      else {
        give(m.glb, m.m || '邮箱领取成功！')
        m.r = true
      }
    }
    writeMails(mails)
  }

  let page = 0
  const emails = div('emails f1')
  const at = div('e_at tc')
  const prev = button('e_prev', () => render(page - 1))
  const next = button('e_next', () => render(page + 1))
  const render = (to = page): void => {
    const all = live()
    const last = Math.max(0, Math.ceil(all.length / PAGE) - 1)
    page = Math.min(Math.max(to, 0), last)
    prev.classList.toggle('off', page === 0)
    next.classList.toggle('off', page === last)
    at.textContent = `${page + 1}/${last + 1}`
    emails.replaceChildren(
      ...all.slice(page * PAGE, (page + 1) * PAGE).map((m) =>
        div(
          'email fc',
          div((m.body ? m.read : m.r) ? 'leftType yjImg' : 'leftType uyjImg'),
          div(
            'rightMain f1 fC w0',
            div('e_title', (m.favorite ? '★ ' : '') + m.l),
            div('e_time', formatDate(m.at !== undefined ? m.at / 1000 : m.d, 'YYYY-MM-DD HH:mm')),
            div(
              'e_icons f1 mt2',
              m.p
                ? button('e_photo', () => openPhoto(m.p!), img('e_photoImg', photoUrl(m.p)))
                : div('e_goodImgsBox', ...m.glb.map((g) => Object.assign(img('e_goodImgs', g.url), { title: `${g.name}*${g.num}` }))),
            ),
          ),
          m.body ? button('fcc getEmail', () => readLetter(m.d), m.read ? '查看' : '读信') : button(m.r ? 'fcc rgetEmail' : 'fcc getEmail', () => act([m]), m.r ? '删除' : '领取'),
        ),
      ),
    )
  }
  render()

  const unsubscribe = onMailChange(render)
  const close = (): void => {
    unsubscribe()
    closeFrame()
    open = false
  }
  const filter = button('writingButton', () => {
    favorites = !favorites
    filter.textContent = favorites ? '查看全部' : '查看收藏'
    render(0)
  }, '查看收藏')
  const content = div(
    'Email fC',
    div('titleBox por fcc', div('title fcc', '我的信箱'), button('close', close)),
    filter,
    emails,
    div(
      'e_foot fcc',
      div('e_pager fcc', prev, at, next),
      button('fcc wsnw getEmail getEmails', () => act(live().filter((m) => !m.body && !m.r)), ' 一键领取 '),
      button('fcc wsnw rgetEmail rgetEmails', () => act(live().filter((m) => !m.body && m.r)), ' 一键删除 '),
    ),
  )
  const closeFrame = openFrame(
    div(
      'ui-email',
      frame(content, (n) => `pet/email/${BG[n - 1]}`, [12, 12]),
    ),
  )
}
