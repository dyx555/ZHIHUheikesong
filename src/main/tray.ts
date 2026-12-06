import { nativeImage, screen, Tray } from 'electron'
import { join } from 'node:path'
import type { TrayClick, TrayState } from '../shared/ipc'
import type { PetInfo } from '../shared/save'
import { trayTip } from '../shared/tray'
import { resourcesRoot } from './protocol'

export const taitaiIconPath = join(resourcesRoot, 'taitai/rig/portrait.png')

export function createPetTray(onClick: (e: TrayClick) => void) {
  const tray = new Tray(nativeImage.createFromPath(taitaiIconPath).resize({ width: 32 }))
  const brand = '植间 TaiTai 苔苔'
  tray.setToolTip(brand)
  tray.on('click', () => onClick({ kind: 'state', ...screen.getCursorScreenPoint() }))
  tray.on('right-click', () => onClick({ kind: 'menu', ...screen.getCursorScreenPoint() }))

  let current: TrayState = 'leave'
  const retip = (pet: PetInfo): void => {
    const tip = trayTip(current, pet)
    if (tip) tray.setToolTip(`${brand}\n${tip}`)
  }
  return {
    /** Re-renders the tooltip, e.g. after a rename. */
    retip,
    setState(pet: PetInfo, state: TrayState): void {
      current = state
      retip(pet)
    },
    destroy(): void {
      tray.destroy()
    },
  }
}
