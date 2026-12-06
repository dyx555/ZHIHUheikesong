import { nativeImage, screen, Tray, type NativeImage } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TrayClick, TrayState } from '../shared/ipc'
import type { PetInfo, SaveData } from '../shared/save'
import { TRAY_STATES, trayTip } from '../shared/tray'
import { resourcesRoot } from './protocol'

const FRAME_MS = 300

/** createFromPath also loads a `@2x` sibling for HiDPI screens; a buffer is the file alone. */
function icon(sex: string, file: string, hd: boolean): NativeImage {
  const path = join(resourcesRoot, 'pet/img_res/Tray', sex, file)
  return hd ? nativeImage.createFromPath(path) : nativeImage.createFromBuffer(readFileSync(path))
}

export function createPetTray(onClick: (e: TrayClick) => void) {
  const tray = new Tray(icon('GG', 'leave.png', false))
  const brand = '植间 TaiTai 苔苔'
  tray.setToolTip(brand)
  tray.on('click', () => onClick({ kind: 'state', ...screen.getCursorScreenPoint() }))
  tray.on('right-click', () => onClick({ kind: 'menu', ...screen.getCursorScreenPoint() }))

  let timer: NodeJS.Timeout | undefined
  let current: TrayState = 'leave'
  const retip = (pet: PetInfo): void => {
    const tip = trayTip(current, pet)
    if (tip) tray.setToolTip(`${brand}\n${tip}`)
  }
  return {
    /** Re-renders the tooltip, e.g. after a rename. */
    retip,
    /** Without a state: redraws the current one, e.g. after the hd setting changed. */
    setState(s: SaveData, state = current): void {
      const pet = s.petInfo
      clearTimeout(timer)
      current = state
      retip(pet)
      const { frames } = TRAY_STATES[state]
      if (frames === 0) return tray.setImage(icon(pet.sex, `${state}.png`, s.settings.hd))
      const images = Array.from({ length: frames }, (_, i) => icon(pet.sex, `${state}/${i + 1}.png`, s.settings.hd))
      const show = (i: number): void => {
        tray.setImage(images[i])
        timer = setTimeout(() => show((i + 1) % frames), FRAME_MS)
      }
      show(0)
    },
    destroy(): void {
      clearTimeout(timer)
      tray.destroy()
    },
  }
}
