import { setInfo, update } from '../pet/store'
import { portrait, useTaitai } from '../character/catalog'
import { SwfPlayer } from '../swf/player'
import { openBox } from './box'
import { button, div, img } from './dom'
import { windowView } from './window-view'

let open = false

/** Egg selection (reset/Adopt.swf). Closing the box leaves no pet; the tray reopens it. */
export function adopt(done: () => void): void {
  if (open) return
  open = true
  // No pet to replace yet, so unlike the setup page's import this needs no confirmation.
  const host = div('adopt', button('but_small import', () => void window.qqpet.importSave().catch(() => windowView({ title: '导入存档', msg: '这不是有效的QQ宠物存档~' })), '导入存档'))
  const close = openBox(host, { onClose: () => (open = false) })
  if (useTaitai()) {
    host.className = 'taitai-wardrobe'
    host.prepend(div('taitai-preview', img('', portrait())),
      button('', () => {
        update('havePet', true)
        close()
        done()
      }, '领养苔苔'))
    return
  }
  void new SwfPlayer(host).load('pet/reset/Adopt.swf')
  window.ChooseAPI = {
    ChooseSex: (n) => {
      setInfo('sex', n === 0 ? 'GG' : 'MM')
      update('havePet', true)
      close()
      open = false
      done()
    },
  }
}
