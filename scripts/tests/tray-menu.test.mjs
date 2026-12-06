import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

function load(path, services) {
  const source = stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), 'utf8'))
    .replace(/^import .*$/gm, '').replace(/^export /gm, '')
  return runInNewContext(source + '\n' + (path.includes('/main/') ? 'createPetTray' : 'openMenu'), services)
}

function fixture() {
  const clicks = []
  let tray
  const create = load('../../src/main/tray.ts', {
    Tray: class extends EventEmitter {
      constructor() { super(); tray = this }
      setToolTip() {}
    },
    nativeImage: {
      createFromPath(path) {
        assert.equal(path, '/resources/taitai/rig/portrait.png')
        return { resize: ({ width }) => { assert.equal(width, 32); return {} } }
      },
    },
    join: (...parts) => parts.join('/'), resourcesRoot: '/resources',
    screen: { getCursorScreenPoint: () => ({ x: -1200, y: -1400 }) },
  })
  create(click => clicks.push(click))
  const actions = []
  const appended = []
  const element = (className, ...children) => ({ className, children, style: {}, dataset: {}, remove() {} })
  const save = { havePet: true, isBury: false, settings: { hidden: false, paused: false } }
  const open = load('../../src/renderer/ui/menu.ts', {
    taitai: null,
    window: { qqpet: { quit: () => actions.push('quit') } },
    document: { body: { classList: { toggle() {} }, appendChild: menu => appended.push(menu) } },
    innerWidth: 1920, innerHeight: 1080,
    save, info: { health: 5 },
    div: element, button: (cls, run, ...children) => element(cls, ...children), frame: content => content,
    spaces: undefined, openJournal: () => actions.push('journal'), openChat: () => actions.push('chat'), openTravel: () => actions.push('travel'), openEmail: () => actions.push('email'), rest: () => actions.push('rest'), visitFriend: () => actions.push('visit'),
    backpackChoices: ['装饰', '背景'].map(label => ({ label, run: () => actions.push(label) })),
    openPetInfo: () => actions.push('info'),
    openState: () => actions.push('state'), openSetup: () => actions.push('setup'),
    update: (key, patch) => Object.assign(save[key], patch),
    setPaused: on => { save.settings.paused = on },
    speak: () => {},
  })
  return { open, save, tray, clicks, actions, appended }
}

test('toolbar backpack waits for a category and dispatches each choice', () => {
  const source = readFileSync(new URL('../../src/renderer/ui/control.ts', import.meta.url), 'utf8')
  const entries = stripTypeScriptTypes(source.slice(0, source.indexOf('const control = div('))).replace(/^import .*$/gm, '')
  const good = { name: '背景1', num: 2 }
  let initial, used
  const categories = runInNewContext(entries.replace(/^export /gm, '') + `
    MENU.find(item => item.name === '背包').run()
    backpackChoices`, {
    open: null, control: { classList: { add() {} } },
    touch: false, openTravel() {}, openEmail() {}, openSetup() {}, openPetInfo() {}, showControl() {},
    openPanel: category => { initial = category },
    listDecorations: () => ({ list: [], totalPage: 0 }),
    listGoods: type => { assert.equal(type, 'background'); return { list: [good], totalPage: 1 } },
    describe: () => [], useItem: g => { used = g },
  })
  assert.deepEqual(Array.from(categories, c => c.label), ['装饰', '背景'])
  assert.equal(initial, undefined)
  categories[0].run()
  assert.equal(initial.label, '装饰')
  categories[1].run()
  assert.equal(initial.label, '背景')
  const card = initial.list(1, 4).list[0]
  assert.equal(card.name, good.name)
  card.use()
  assert.equal(used, good)
})

test('Windows keeps its HTML tray menu at the cursor, including an overflow flyout', () => {
  const f = fixture()
  f.tray.emit('right-click')
  assert.equal(f.clicks[0].kind, 'menu')
  assert.equal(f.clicks[0].x, -1200)
  assert.equal(f.clicks[0].y, -1400)
  f.open({ x: 1000, y: 900, pet: false }, () => {})
  assert.equal(f.appended[0].children[0].style.left, '945px')
  assert.equal(f.appended[0].children[0].style.bottom, '179px')
  f.tray.emit('click')
  assert.equal(f.clicks[1].kind, 'state')
  assert.equal(f.clicks[1].x, -1200)
  assert.equal(f.clicks[1].y, -1400)
})
