import { give } from '../pet/items'
import { personalMemories, replyTo } from '../pet/memory'
import { findGood } from '../pet/data/goods'
import { onMailChange, readMails, writeMails, type Live } from '../pet/mail'
import { photoUrl } from '../pet/album'
import { openPhoto } from './album'
import { openBox } from './box'
import './css/email.css'
import './css/writing.css'
import { formatDate } from './date'
import { div, img, panelButton, typeable } from './dom'

const PAGE = 3
const dateOf = (mail: Live): string => formatDate(mail.at !== undefined ? mail.at / 1000 : mail.d, 'YYYY-MM-DD HH:mm')
const unread = (mail: Live): boolean => !(mail.body ? mail.read : mail.r)

let open = false

function readLetter(id: number): void {
  const mails = readMails()
  const m = mails[id]
  if (!m || m.e || !m.body) return
  m.read = true
  writeMails(mails)
  const favorite = panelButton('panel-button quiet', () => {
    const latest = readMails()
    const entry = latest[id]
    if (!entry || entry.e) return
    entry.favorite = !entry.favorite
    markFavorite(entry)
    writeMails(latest)
  })
  function markFavorite(entry: Live): void {
    favorite.textContent = entry.favorite ? '取消收藏' : '收藏'
    favorite.setAttribute('aria-pressed', String(Boolean(entry.favorite)))
  }
  markFavorite(m)

  const replies = div('letter-replies')
  const refresh = (): void => replies.replaceChildren(...personalMemories().filter(r => r.mail === id)
    .map(r => div('letter-reply', div('letter-date', '我的回信 · ' + formatDate(r.at / 1000, 'YYYY-MM-DD HH:mm')), div('writingBody', r.text))))
  refresh()
  const input = typeable(Object.assign(document.createElement('input'), { placeholder: '给苔苔写封回信', maxLength: 500 }))
  input.setAttribute('aria-label', '回信内容')
  const send = (): void => {
    if (replyTo(id, input.value)) {
      input.value = ''
      refresh()
      replies.lastElementChild?.scrollIntoView({ block: 'nearest' })
    }
  }
  input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) send() }
  const picture = m.p ? panelButton('letter-photo', () => openPhoto(m.p!), img('e_photoImg', photoUrl(m.p))) : null
  picture?.setAttribute('aria-label', '查看随信照片')
  openBox(div('writingPanel letter-panel',
    div('letter-meta', div('letter-date', dateOf(m)), favorite),
    div('writingScroll letter-scroll', div('letter-paper', div('writingBody', m.body), ...(picture ? [picture] : []),
      ...(m.souvenirs ?? []).map(id => {
        const g = findGood(id)
        return div('letter-souvenir', img('souvenir', g.url), '带回的纪念品 · ' + g.name)
      })), replies),
    div('letter-composer', input, panelButton('panel-button primary', send, '寄出'))),
  { title: m.l, onClose: () => window.qqpet.setFocusable(false) })
}

/** Mail from the save, including letters, travel photos and claimable gifts. */
export function openEmail(): void {
  if (open) return
  open = true
  let favorites = false
  let page = 0
  const live = (): Live[] => Object.values(readMails()).filter((m): m is Live => !m.e)
    .sort((a, b) => (b.at ?? b.d * 1000) - (a.at ?? a.d * 1000))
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

  const emails = div('emails')
  const at = div('e_at')
  const prev = panelButton('panel-icon-button', () => render(page - 1), '‹')
  const next = panelButton('panel-icon-button', () => render(page + 1), '›')
  prev.setAttribute('aria-label', '上一页')
  next.setAttribute('aria-label', '下一页')
  const summary = div('mail-summary')
  const tabAll = panelButton('panel-tab', () => show(false), '全部')
  const tabFavorites = panelButton('panel-tab', () => show(true), '收藏')
  const applicable = (claimed: boolean): Live[] =>
    live().filter(m => (!favorites || m.favorite) && !m.body && Boolean(m.r) === claimed)
  const claimAll = panelButton('panel-button quiet', () => act(applicable(false)), '一键领取')
  const deleteAll = panelButton('panel-button quiet', () => act(applicable(true)), '一键删除')

  function show(filter: boolean): void {
    favorites = filter
    render(0)
  }

  function render(to = page): void {
    const all = live().filter(m => !favorites || m.favorite)
    const last = Math.max(0, Math.ceil(all.length / PAGE) - 1)
    page = Math.min(Math.max(to, 0), last)
    prev.disabled = page === 0
    next.disabled = page === last
    at.textContent = `${page + 1} / ${last + 1}`
    const unreadCount = all.filter(m => m.body && !m.read).length
    const claimable = all.filter(m => !m.body && !m.r).length
    summary.textContent = `${all.length} 封${unreadCount ? ` · ${unreadCount} 未读` : ''}${claimable ? ` · ${claimable} 待领` : ''}`
    tabAll.setAttribute('aria-pressed', String(!favorites))
    tabFavorites.setAttribute('aria-pressed', String(favorites))
    claimAll.disabled = !claimable
    deleteAll.disabled = !all.some(m => !m.body && m.r)
    const cards = all.slice(page * PAGE, (page + 1) * PAGE).map(m => {
      const marker = div('mail-mark')
      marker.setAttribute('aria-hidden', 'true')
      const picture = m.p ? panelButton('e_photo', () => openPhoto(m.p!), img('e_photoImg', photoUrl(m.p))) : null
      picture?.setAttribute('aria-label', '查看随信照片')
      const extras = picture ?? (m.glb.length ? div('e_goodImgsBox',
        ...m.glb.map(g => Object.assign(img('e_goodImgs', g.url), { title: `${g.name} × ${g.num}` }))) : null)
      return div(`email${unread(m) ? ' is-unread' : ''}`, marker,
        div('mail-copy', div('e_title', (m.favorite ? '★ ' : '') + m.l), div('e_time', dateOf(m)), ...(extras ? [extras] : [])),
        m.body ? panelButton(`panel-button${m.read ? ' quiet' : ''}`, () => readLetter(m.d), m.read ? '查看' : '读信') :
          panelButton(`panel-button${m.r ? ' quiet' : ''}`, () => act([m]), m.r ? '删除' : '领取'))
    })
    emails.replaceChildren(...(cards.length ? cards : [div('panel-empty', favorites ? '还没有收藏的信' : '信箱里暂时没有来信')]))
  }
  render()

  const unsubscribe = onMailChange(() => render())
  openBox(div('ui-email',
    div('mail-tools', div('panel-tabs', tabAll, tabFavorites), summary),
    emails,
    div('mail-footer', div('mail-pager', prev, at, next), div('mail-actions', claimAll, deleteAll)),
  ), { title: '我的信箱', onClose: () => { unsubscribe(); open = false } })
}
