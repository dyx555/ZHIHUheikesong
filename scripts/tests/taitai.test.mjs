import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import test from 'node:test'
import { routines } from '../../src/renderer/pet/life-engine.ts'

const root = new URL('../../resources/taitai/', import.meta.url)
const character = JSON.parse(readFileSync(new URL('character.json', root)))
const source = name => stripTypeScriptTypes(readFileSync(new URL('../../src/renderer/character/' + name + '.ts', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export /gm, ''), { mode: 'transform' })

test('all activities and fifteen actions resolve to local RGBA PNGs', () => {
  assert.deepEqual(Object.keys(character.activities).sort(), Object.keys(routines).sort())
  for (const action of [...Object.values(character.activities), ...'idle blink greet happy shy sleep hug drink walk read write paint gardening travel_ready travel_return'.split(' ')]) {
    const clip = character.animations[action]
    assert.ok(clip.fps > 0 && clip.frames.length > 0)
    for (const file of clip.frames) {
      const bytes = readFileSync(new URL(file, root))
      assert.equal(bytes.toString('ascii', 1, 4), 'PNG')
      assert.equal(bytes[25], 6)
    }
  }
  assert.equal(new Set(character.outfits.map(i => i.slot)).size, 6)
  for (const item of character.outfits) assert.equal(readFileSync(new URL(item.path, root))[25], 6)
})

test('outfit unlocks follow completed events, are idempotent, and persist by slot', () => {
  const owned = new Set()
  let grants = 0
  const save = { saveJsonData: {} }
  const ctx = vm.createContext({ character, save, useTaitai: () => true, hasGood: (_, id) => owned.has(id),
    addGood: (_, id) => { grants++; owned.add(id) }, update: (k, patch) => Object.assign(save[k], patch),
    Event, window: new EventTarget() })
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
})

test('travel wishes only select a visual, missing frames finish, and callbacks fire once', async () => {
  class El {
    style = {}; dataset = {}; classList = { add() {}, remove() {} }
    append() {} prepend() {} replaceChildren() {} getAttribute() { return this.src }
  }
  let now = 0
  const events = []
  const state = { phase: 'wish', current: {kind:'read'} }
  const ctx = vm.createContext({ character, Image: El, wearing: () => [], asset: f => f, life: () => ({ state }),
    CustomEvent, requestAnimationFrame() {}, document: {createElement: () => new El()}, performance: { now: () => now },
    window: { addEventListener() {}, dispatchEvent: e => events.push(e.detail) } })
  const r = vm.runInContext(source('taitai') + '\nnew TaitaiRenderer(document.createElement())',ctx)
  assert.equal(r.currentFrame, 0)
  assert.equal(r.wrapper.dataset.action, 'travel_ready')
  assert.equal(state.phase,'wish')
  state.phase = 'none'
  assert.equal(r.currentFrame, 0)
  assert.equal(r.wrapper.dataset.action, 'read')
  r.body.onerror()
  assert.equal(r.wrapper.dataset.action, 'idle')
  await r.loadPose({ a:'speak', animation:'write' })
  // A looping writing clip completes its first cycle for the pose scheduler.
  now += 3000
  assert.equal(r.currentFrame, 1)
  await r.loadPose({ a:'enter' })
  now += 3000
  assert.equal(r.currentFrame, 1)
  assert.equal(r.currentFrame, 1)
  assert.equal(events.length, 1)
  await r.loadPose({ a:'unknown' })
  r.body.onerror()
  assert.equal(r.currentFrame, 1)
  assert.equal(r.body.hidden, true)
})
