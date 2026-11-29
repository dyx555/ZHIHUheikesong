import { isBuddy, photoUrl, PHOTOS, shots, type Shot } from '../pet/album'
import { openBox } from './box'
import './css/album.css'
import { formatDate } from './date'
import { div, img, panelButton } from './dom'

const caption = (s: Shot): string => `${s.city}${isBuddy(s.id) ? ' · 和旅游搭子' : ''} · ${formatDate(s.d, 'YYYY-MM-DD')}`

/** A photo at full size; `id` must be in the album. */
export function openPhoto(id: string): void {
  const s = shots().find((x) => x.id === id)!
  openBox(
    div(
      'ui-photo fC',
      Object.assign(img('photoImg', photoUrl(id)), { alt: `在${s.city}拍摄的旅行照片` }),
      div('photoBar', caption(s)),
    ), { title: '旅行照片' },
  )
}

/** Every photo brought back, newest first. */
export function albumView(): HTMLElement {
  const list = shots().reverse()
  const items = list.map(s => panelButton('albumItem fC', () => openPhoto(s.id),
    div('albumRatio', img('albumImg', photoUrl(s.id))),
    div('albumCap', s.city, div('albumDate', formatDate(s.d, 'YYYY-MM-DD') + (isBuddy(s.id) ? ' · 旅行搭子' : '')))))
  return div(
    'album fC',
    div('albumTip', `已收集 ${list.length} / ${PHOTOS.length} 张旅行照片`),
    items.length ? div('albumGrid f1 h0', ...items) : div('albumEmpty panel-empty f1', '旅行带回的照片会收在这里'),
  )
}
