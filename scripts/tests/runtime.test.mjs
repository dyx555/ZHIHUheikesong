import assert from 'node:assert/strict'
import test from 'node:test'
import { findLast, withTimeoutSignal } from '../../src/shared/compat.ts'
import { createPetInput } from '../../src/renderer/pet/input.ts'

test('greeting search preserves its source', () => {
  const hours = [0, 6, 12, 18]
  assert.equal(findLast(hours, value => value <= 15), 12)
  assert.equal(findLast(hours, value => value < 0), undefined)
  assert.deepEqual(hours, [0, 6, 12, 18])
})

test('movie replacement releases retired GPU contexts without losing the live renderer', async () => {
  const saved = Object.fromEntries(['window', 'document', 'location', 'MutationObserver'].map(key => [key, globalThis[key]]))
  const canvases = []
  let current = null
  let finishBuild
  let loads = 0
  const canvas = connected => {
    const value = { isConnected: connected, losses: 0, getContext: type => type === 'webgl2' ? gl : null }
    const gl = { isContextLost: () => value.losses > 0, getExtension: () => ({ loseContext: () => value.losses++ }) }
    canvases.push(value)
    return value
  }
  const doc = { documentElement: {}, createElement: () => ({}) }
  const api = {
    metadata: { width: 100, height: 100, frameRate: 12, numFrames: 24 },
    load() {
      if (current) current.isConnected = false
      current = canvas(element.isConnected)
      if (++loads === 1) return Promise.resolve()
      return new Promise(resolve => { finishBuild = () => {
        // A timed-out or detached async builder can still finish constructing a renderer.
        if (!element.isConnected) current = canvas(false)
        resolve()
      } })
    },
    suspend() {}, resume() {}, isPlaying: true,
  }
  const element = {
    style: {}, dataset: {}, ownerDocument: doc, isConnected: true,
    shadowRoot: { getElementById: () => null, querySelector: () => current, appendChild() {} },
    ruffle: () => api,
    remove() { this.isConnected = false; if (current) current.isConnected = false },
    disconnectedCallback() {},
  }
  doc.defaultView = { RufflePlayer: { newest: () => ({ createPlayer: () => element }) } }
  globalThis.window = {}
  globalThis.document = doc
  globalThis.location = { href: 'http://127.0.0.1/index.html' }
  globalThis.MutationObserver = class { observe() {} }
  let player
  try {
    const { SwfPlayer } = await import('../../src/renderer/swf/player.ts')
    player = new SwfPlayer({ ownerDocument: doc, appendChild() {} })
    await player.load('first.swf')
    const replacement = player.load('second.swf')
    const rejected = assert.rejects(replacement, /destroyed|cancelled/)
    assert.equal(canvases[0].losses, 1, 'release the old context before the next async renderer finishes')
    assert.equal(canvases[1].losses, 0, 'the new renderer remains live')
    player.destroy()
    assert.equal(canvases[1].losses, 1)
    finishBuild()
    await rejected
    assert.deepEqual(canvases.map(value => value.losses), [1, 1, 1], 'a late detached renderer also releases its context once')
  } finally {
    finishBuild?.()
    player?.destroy()
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value }
  }
})

test('network deadline aborts decoding and is disposed after completion', async () => {
  let completedSignal
  assert.equal(await withTimeoutSignal(5, async signal => { completedSignal = signal; return 7 }), 7)
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(completedSignal.aborted, false)
  await assert.rejects(withTimeoutSignal(5, signal => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
  })), { name: 'AbortError' })
})

test('young pet keeps its grab point and long press is cancelled by movement', async () => {
  let box = { x: 10, y: 10, size: 100 }, held = 0
  const input = createPetInput({
    position: () => box, begin() {}, active() {}, lift: () => null,
    move: (x, y) => { box = { ...box, x, y } }, end() {}, hold: () => held++,
  }, 5)
  input.send({ phase: 'begin', id: 1, x: 25, y: 25 })
  input.send({ phase: 'move', id: 1, x: 45, y: 45 })
  assert.deepEqual(box, { x: 30, y: 30, size: 100 })
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(held, 0)
  input.cancel()
})

test('Ruffle wrapper tracks its frame clock, keeps first-load callbacks, and cancels destroyed waits', async () => {
  const saved = Object.fromEntries(['window', 'document', 'location', 'MutationObserver', 'performance'].map(key => [key, globalThis[key]]))
  let now = 0
  const doc = { documentElement: {}, createElement: () => ({}) }
  const api = { metadata: null, load: async () => { api.metadata = { width: 100, height: 100, frameRate: 10, numFrames: 100 }; element.initial = () => 1 }, suspend() {}, resume() {}, isPlaying: true }
  const element = { style: {}, dataset: {}, ownerDocument: doc, isConnected: true, shadowRoot: { getElementById: () => null, querySelector: () => null, appendChild() {} }, ruffle: () => api, remove() { this.isConnected = false } }
  doc.defaultView = { RufflePlayer: { newest: () => ({ createPlayer: () => element }) } }
  globalThis.window = {}
  globalThis.document = doc
  globalThis.location = { href: 'http://127.0.0.1/index.html' }
  globalThis.MutationObserver = class { observe() {} }
  globalThis.performance = { now: () => now }
  try {
    const { SwfPlayer } = await import('../../src/renderer/swf/player.ts')
    const player = new SwfPlayer({ ownerDocument: doc, appendChild() {} })
    const initial = player.callback('initial')
    await player.load('test.swf')
    assert.equal((await initial)(), 1)
    now = 1000
    assert.equal(player.currentFrame, 10)
    now = 1500
    assert.equal(player.currentFrame, 15)
    const pending = player.callback('neverRegistered')
    player.destroy()
    await assert.rejects(pending, /destroyed/)
  } finally {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value }
  }
})

test('timed-out Ruffle generation is retired and a late build cannot replace its retry', async () => {
  const saved = Object.fromEntries(['window', 'document', 'location', 'MutationObserver', 'performance', 'setTimeout', 'clearTimeout'].map(key => [key, globalThis[key]]))
  const deadlines = new Set()
  globalThis.setTimeout = (run, milliseconds, ...args) => {
    if (milliseconds !== 30_000) return saved.setTimeout(run, milliseconds, ...args)
    const timer = { run }
    deadlines.add(timer)
    return timer
  }
  globalThis.clearTimeout = timer => {
    if (!deadlines.delete(timer)) saved.clearTimeout(timer)
  }
  let completeOld
  const oldOperation = new Promise(resolve => { completeOld = resolve })
  const elements = []
  const errors = []
  const doc = { documentElement: {}, createElement: () => ({}) }
  const createPlayer = () => {
    const index = elements.length
    const api = {
      metadata: null, options: null, suspended: false,
      load(options) {
        this.options = options
        if (!index) return oldOperation
        this.metadata = { width: 120, height: 100, frameRate: 20, numFrames: 80 }
        return Promise.resolve()
      },
      suspend() { this.suspended = true }, resume() { this.suspended = false }, isPlaying: true,
    }
    const element = {
      style: {}, dataset: {}, ownerDocument: doc, isConnected: true, volume: 1, released: 0,
      shadowRoot: { getElementById: () => null, querySelector: () => null, appendChild() {} },
      ruffle: () => api,
      disconnectedCallback() { this.released++ },
      remove() { this.isConnected = false; this.disconnectedCallback() },
    }
    elements.push(element)
    return element
  }
  doc.defaultView = { RufflePlayer: { newest: () => ({ createPlayer }) } }
  globalThis.window = { dispatchEvent: event => errors.push(event) }
  globalThis.document = doc
  globalThis.location = { href: 'http://127.0.0.1/index.html' }
  globalThis.MutationObserver = class { observe() {} }
  globalThis.performance = { now: () => 0 }
  const parent = { ownerDocument: doc, appendChild() {} }
  let retry
  try {
    const { SwfPlayer } = await import('../../src/renderer/swf/player.ts')
    const original = new SwfPlayer(parent)
    const failed = original.load('old.swf')
    const rejected = assert.rejects(failed, /timed out/)
    deadlines.values().next().value.run()
    await rejected
    assert.equal(original.el.isConnected, false)
    assert.equal(errors[0].type, 'qqpet-swf-error')
    assert.deepEqual(errors[0].detail, { url: 'old.swf', message: 'SWF load timed out' })
    await assert.rejects(original.load('new.swf'), /destroyed/)

    retry = new SwfPlayer(parent)
    await retry.load('new.swf', './replacement/', { wmode: 'opaque', parameters: { mode: 'new' } })
    const active = retry.el
    assert.notEqual(active, original.el)
    assert.equal(active.ruffle().options.wmode, 'opaque')
    assert.deepEqual(active.ruffle().options.parameters, { mode: 'new' })
    assert.equal(active.ruffle().options.base, 'http://127.0.0.1/replacement/')
    assert.equal(active.ruffle().options.fontSources[0], 'http://127.0.0.1/pet/qqfont.ttf')

    original.el.ruffle().metadata = { width: 1, height: 1, frameRate: 1, numFrames: 1 }
    completeOld()
    await oldOperation
    await Promise.resolve()
    assert.equal(original.el.volume, 0)
    assert.equal(original.el.ruffle().suspended, true)
    assert.equal(original.el.released, 2, 'release the instance created after its first disconnect')
    assert.equal(retry.el, active)
    assert.equal(retry.totalFrames, 80)
    assert.equal(active.isConnected, true)
  } finally {
    completeOld()
    retry?.destroy()
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value }
  }
})
