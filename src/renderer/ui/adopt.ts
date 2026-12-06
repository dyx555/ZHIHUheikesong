import { setInfo, update } from '../pet/store'
import { portrait, useTaitai } from '../character/catalog'
import { SwfPlayer } from '../swf/player'
import { openBox } from './box'
import { button, div, img, panelButton } from './dom'
import { windowView } from './window-view'

let open = false

/** Egg selection (reset/Adopt.swf). Closing the box leaves no pet; the tray reopens it. */
export function adopt(done: () => void): void {
  if (open) return
  open = true
  // No pet to replace yet, so unlike the setup page's import this needs no confirmation.
  const themed = useTaitai()
  const importSave = (): void => void window.qqpet.importSave().catch(() => windowView({ title: '导入苔苔存档', msg: '请选择有效的苔苔存档或原版 config.json。' }))
  const host = div(themed ? 'taitai-adopt' : 'adopt', themed ? panelButton('panel-button', importSave, '导入苔苔存档') : button('but_small import', importSave, '导入苔苔存档'))
  const close = openBox(host, { title: themed ? '领养桌面伙伴' : '选择宠物', onClose: () => (open = false) })
  if (themed) {
    host.prepend(div('taitai-preview', img('', portrait())),
      panelButton('panel-button primary', () => {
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
