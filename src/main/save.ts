import { debugPanel } from './debug-profile'
import { app } from 'electron'
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SaveData, SavePatch } from '../shared/save'
import { portableSave, applyPatch, petOf, startSave } from '../shared/save-logic'

const FILE = join(app.getPath('userData'), 'save.json')
// Arctic Penguin T800 kept the same data under `petInfoData` in electron-store.
const LEGACY_FILE = join(app.getPath('appData'), 'Arctic Penguin', 'config.json')

const readJson = (file: string): Record<string, any> => JSON.parse(readFileSync(file, 'utf8'))

function read(): Record<string, any> | null {
  if (existsSync(FILE)) {
    try {
      const data = readJson(FILE)
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid save root')
      return data
    } catch (e) {
      // Keep the broken file for manual recovery instead of silently losing the pet.
      const backup = `${FILE}.corrupt-${Date.now()}`
      renameSync(FILE, backup)
      console.error(`save file is corrupt, moved to ${backup}:`, e)
      return null
    }
  }
  if (!debugPanel && existsSync(LEGACY_FILE)) {
    console.log(`migrating save from ${LEGACY_FILE}`)
    try { return petOf(readJson(LEGACY_FILE)) }
    catch { console.warn('Legacy save could not be read'); return null }
  }
  return null
}

function write(data: Record<string, any>): void {
  const tmp = `${FILE}.tmp`
  writeFileSync(tmp, JSON.stringify(data))
  renameSync(tmp, FILE)
}

let save: SaveData

export function loadSave(): SaveData {
  save = startSave(read())
  write(save)
  return save
}

export function getSave(): SaveData {
  return save
}

export function patchSave(patch: SavePatch): void {
  applyPatch(save, patch)
  write(save)
}

export function exportSave(file: string): void {
  writeFileSync(file, portableSave(save))
}

/**
 * Replaces the save with the pet in `file`, keeping the current one as save.json.bak;
 * the next launch repairs it. Throws when the file holds no pet.
 */
export function importSave(file: string): void {
  const pet = petOf(readJson(file))
  if (pet.havePet !== true) throw new Error('no pet in this file')
  copyFileSync(FILE, `${FILE}.bak`)
  write(pet)
}
