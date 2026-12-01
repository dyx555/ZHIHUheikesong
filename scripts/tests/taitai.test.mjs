import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import test from 'node:test'
import { routines } from '../../src/renderer/pet/life-engine.ts'
import { motions } from '../../src/renderer/character/taitai-motion.ts'

const root = new URL('../../resources/taitai/', import.meta.url)
const character = JSON.parse(readFileSync(new URL('character.json', root)))
const source = name => stripTypeScriptTypes(readFileSync(new URL('../../src/renderer/character/' + name + '.ts', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export /gm, ''), { mode: 'transform' })

test('activities have ordered motion cues and each outfit and rig part is an RGBA PNG', () => {
  assert.deepEqual(Object.keys(character.activities).sort(), Object.keys(routines).sort())
  for (const action of [...Object.values(character.activities), ...'idle blink greet happy shy sleep hug drink walk read write paint gardening travel_ready travel_return'.split(' ')]) {
    const { beats } = motions[action]
    assert.equal(beats[0][0], 0)
    assert.ok(beats.length > 1 && beats.every(([time], i) => i === 0 || time > beats[i - 1][0]), action)
  }
  assert.equal(new Set(character.outfits.map(i => i.slot)).size, 6)
  const images = [...character.outfits.map(item => item.path), ...['body', 'leaves', 'hand', 'foot', 'portrait'].map(part => `rig/${part}.png`)]
  for (const file of images) {
    const bytes = readFileSync(new URL(file, root))
    assert.equal(bytes.toString('ascii', 1, 4), 'PNG', file)
    assert.equal(bytes[25], 6, file)
  }
})

test('outfit unlocks follow completed events, are idempotent, and persist by slot', () => {
  const owned = new Set()
  let grants = 0
  const savedOutfits = []
  const save = { saveJsonData: {} }
  const ctx = vm.createContext({ character, save, useTaitai: () => true, hasGood: (_, id) => owned.has(id),
    addGood: (_, id) => { grants++; owned.add(id) }, update: (k, patch) => Object.assign(save[k], patch),
    flushPatch: () => savedOutfits.push(save.saveJsonData['wear.bag']), Event, window: new EventTarget() })
  vm.runInContext(source('wardrobe'), ctx)
  ctx.unlockOutfits([{ type: 'wish', items: [] }, { type: 'encounter', items: [] }])
  assert.equal(owned.size, 3)
  const bag = character.outfits.find(i => i.slot === 'bag')
  ctx.toggle(bag)
  assert.equal(ctx.wearing().length, 0)
  const events = ['read','garden','encounter'].map(type => ({ type, items: ['souvenir'] }))
  ctx.unlockOutfits(events)
  ctx.unlockOutfits(events)
  assert.equal(grants, 6)
  ctx.toggle(bag)
  assert.equal(ctx.wearing()[0].id, bag.id)
  ctx.toggle(bag)
  assert.equal(ctx.wearing().length, 0)
  assert.deepEqual(savedOutfits, [bag.id, ''])
})

function renderer() {
  class El {
    children = []; isConnected = true
    style = {}; dataset = {}; classList = { add() {}, remove() {} }
    append() {} prepend() {} replaceChildren() {} getAttribute() { return this.src }
  }
  let now = 0
  let frame
  const events = []
  const state = { phase: 'wish', current: {kind:'read'} }
  const art = class {
    canvas = new El()
    wearScarf() {}
    paint(shape, action) { this.shape = shape; this.action = action }
  }
  const ctx = vm.createContext({ character, Image: El, wearing: () => [], asset: f => f, life: () => ({ state }),
    TaitaiArt: art, CustomEvent, requestAnimationFrame(fn) { frame = fn }, document: {createElement: () => new El()}, performance: { now: () => now },
    window: { addEventListener() {}, dispatchEvent: e => events.push(e.detail) } })
  vm.runInContext(source('taitai-motion'), ctx)
  const r = vm.runInContext(source('taitai') + '\nnew TaitaiRenderer(document.createElement())',ctx)
  const run = ms => { for (let i = 0; i < ms; i += 16) frame(now += 16) }
  return { r, state, events, run }
}

test('travel wishes select a visual only, unknown motions settle, and pose callbacks fire once', async () => {
  const { r, state, events, run } = renderer()
  run(30)
  assert.equal(r.currentFrame, 0)
  assert.equal(r.wrapper.dataset.action, 'travel_ready')
  assert.equal(state.phase,'wish')
  state.phase = 'none'
  run(30)
  assert.equal(r.currentFrame, 0)
  assert.equal(r.wrapper.dataset.action, 'read')
  await r.loadPose({ a:'speak', animation:'write' })
  run(3000)
  assert.equal(r.currentFrame, 1)
  await r.loadPose({ a:'enter' })
  run(3000)
  assert.equal(r.currentFrame, 1)
  assert.equal(r.currentFrame, 1)
  assert.equal(events.length, 1)
  await r.loadPose({ a:'unknown' })
  run(1100)
  assert.equal(r.currentFrame, 1)
  assert.equal(r.wrapper.dataset.action, 'idle')
})

test('standing idly or waiting to roam changes only breathing height', async () => {
  const { r, state, run } = renderer()
  state.phase = 'none'
  state.current = null
  run(350)
  const { height: firstHeight, ...still } = r.art.shape
  const heights = new Set([firstHeight])
  for (const kind of ['idle', 'explore', 'walk']) {
    state.current = { kind }
    for (let i = 0; i < 24; i++) {
      run(1000)
      assert.equal(r.wrapper.dataset.action, 'idle')
      const { height, ...shape } = r.art.shape
      heights.add(height)
      assert.deepEqual(shape, still)
      assert.ok(Math.abs(height - 1) <= .0081)
    }
  }
  assert.ok(heights.size > 8)
  await r.loadPose({ a: 'walk' })
  run(220)
  assert.equal(r.wrapper.dataset.action, 'walk')
  assert.ok(r.art.shape.feet > .5)
})

test('click springs and drag owns the pose until its landing', () => {
  const { r, state, run } = renderer()
  state.phase = 'none'
  state.current = null
  run(200)
  assert.equal(r.wrapper.dataset.action, 'idle')
  r.tap()
  run(245)
  assert.equal(r.wrapper.dataset.action, 'click')
  assert.ok(r.art.shape.lift > 10)
  r.pickup()
  for (let n = 0; n < 9; n++) { r.move(18); run(32) }
  assert.equal(r.wrapper.dataset.action, 'drag')
  assert.ok(r.art.shape.lean < -9 && r.art.shape.lift > 10)
  r.drop(false)
  run(160)
  assert.equal(r.wrapper.dataset.action, 'land')
  assert.ok(r.art.shape.height < .94 && r.art.shape.leaves < 6)
  run(64)
  assert.ok(r.art.shape.leaves > 8)
  run(445)
  assert.equal(r.wrapper.dataset.action, 'idle')
})

test('watering leans and pours, reading turns a page, painting pauses, and gifts are lifted', async () => {
  const { r, state, run } = renderer()
  state.phase = 'none'
  state.current = null
  run(50)
  r.water()
  run(1450)
  assert.equal(r.wrapper.dataset.action, 'gardening')
  assert.ok(r.art.shape.propTurn >= 29 && r.art.shape.lean >= 11 && r.art.shape.gazeY >= 3)
  run(2250)
  assert.equal(r.art.shape.prop, 0)
  for (const [action, ms, check] of [
    ['read', 2900, s => s.detail > .8 && s.gazeY >= 2],
    ['paint', 3100, s => s.lean < -6 && s.detail < .1],
    ['write', 1130, s => s.prop > .9 && s.left > .6],
    ['travel_return', 1000, s => s.prop > .9 && s.lift > 4],
  ]) {
    await r.loadPose({ a: 'speak', animation: action })
    run(ms)
    assert.equal(r.art.action, action)
    assert.ok(check(r.art.shape), action)
  }
})
