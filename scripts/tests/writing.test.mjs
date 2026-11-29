import { spacePolicy } from '../../src/shared/space-manager.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import { portableSave, startSave } from '../../src/shared/save-logic.ts'

const source = file => readFileSync(new URL('../../src/renderer/pet/' + file + '.ts', import.meta.url), 'utf8')
const start = new Date(2026, 10, 28, 23, 55).getTime()
function app(save = startSave(null), api) {
  let now = start
  save.settings.aiModel = api ? 'test' : ''
  const ctx = vm.createContext({
    spacePolicy, unlockOutfits() {},
    info: save.petInfo, save, window: { qqpet: { aiChat: api } }, PROVINCES: [],
    Date: class extends Date { static now() { return now } },
    performance: { now: () => now - start }, setTimeout: fn => fn(),
    update: (key, patch) => Object.assign(save[key], patch),
  })
  for (const file of ['life-engine', 'life', 'mail', 'memory', 'ai', 'writing']) {
    vm.runInContext(stripTypeScriptTypes(source(file).replace(/^import .*$/gm, '').replace(/^export /gm, '')), ctx)
  }
  ctx.readDiary = vm.runInContext("readDiary", ctx)
  return { save, ctx, time(t) { now = t }, mails: () => Object.values(JSON.parse(save.saveJsonData.email)) }
}

test('local dates close once after a multi-day absence; diary, reply and retrospective use only then-known facts', () => {
  const { ctx, save, mails, time } = app()
  save.petInfo.birthDay = new Date(2025, 10, 29).getTime() / 1000
  ctx.life(start).depart('上海市', start)
  ctx.saveLife()
  assert.equal(ctx.settleWriting(start), true)
  const daily = mails()[0]
  assert.match(daily.body, /上海市/)
  assert.equal(ctx.replyTo(daily.d, '  想再聊聊上海  '), true)
  assert.equal(ctx.replyTo(daily.d, '   '), false)
  const end = new Date(2026, 11, 1, 9).getTime()
  time(end)
  ctx.life().arrive('上海市', end, null, [])
  ctx.saveLife()
  ctx.advanceLife(end)
  ctx.settleWriting(end)
  assert.deepEqual(mails().map(m => m.k), ['daily-2026-11-28', 'daily-2026-11-29', 'daily-2026-11-30', 'daily-2026-12-01'])
  assert.match(ctx.readDiary('2026-11-28').body, /主人给我的回信/)
  assert.doesNotMatch(ctx.readDiary('2026-11-28').body, /回来了/)
  assert.match(ctx.readDiary('2026-11-29').body, /共同生活1周年/)
  assert.ok(ctx.readDiary('2026-11-30'))
  assert.equal(ctx.readDiary('2026-12-01'), undefined)
  const reloaded = app(structuredClone(save))
  const before = JSON.stringify(reloaded.save.saveJsonData)
  assert.equal(reloaded.ctx.settleWriting(end), false)
  assert.equal(reloaded.ctx.settleWriting(start), false)
  assert.equal(JSON.stringify(reloaded.save.saveJsonData), before)
  assert.equal(reloaded.ctx.recall('回信上海', end).some(m => m.mail === daily.d), true)
})

test('valid model selections compose a letter; invented facts and late results after reading cannot change it', async () => {
  for (const [reply, read, changed] of [
    ['{"voice":1,"lines":[0]}', false, true], ['{"voice":1,"lines":[0]}', true, false],
    ['从北京带回了蛋糕', false, false], ['{"voice":2,"lines":[55]}', false, false],
  ]) {
    let finish
    const { ctx, save, mails } = app(undefined, () => new Promise(resolve => { finish = resolve }))
    ctx.life(start).state.profile = 0
    ctx.settleWriting(start)
    const entry = mails()[0]
    if (read) save.saveJsonData.email = JSON.stringify({ [entry.d]: { ...entry, read: true, favorite: true } })
    finish(reply)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(mails()[0].body !== entry.body, changed)
    assert.doesNotMatch(mails()[0].body, /北京|蛋糕/)
    if (read) assert.ok(mails()[0].favorite)
  }
})

test('network failure keeps delivered content, retries once, and throttles individual API attempts', async () => {
  let calls = 0
  const { ctx, mails, time } = app(undefined, () => { calls++; throw new Error('network unavailable') })
  ctx.settleWriting(start)
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(mails()[0].body)
  assert.equal(calls, 2)
  for (let i = 0; i < 8; i++) assert.equal(await ctx.chat('test', []), null)
  assert.equal(calls, 8)
  time(start + 60001)
  assert.equal(await ctx.chat('test', []), null)
  assert.equal(calls, 10)
})


test('quiet and paused settings preserve the daily delivery while only quiet suppresses the notification', () => {
  const pet = source('pet')
  const grow = stripTypeScriptTypes(pet.slice(pet.indexOf('function grow()'), pet.indexOf('/** At start-up and at 06:00')))
  for (const quiet of [true, false]) {
    const { save, ctx, mails } = app()
    Object.assign(save.settings, { quiet, paused: true })
    let notifications = 0
    Object.assign(ctx, { syncTrip() {}, openEmail() {}, lastTick: 0, speak: () => notifications++ })
    vm.runInContext(grow + '\ngrow(); grow()', ctx)
    assert.equal(mails().length, 1)
    assert.equal(notifications, quiet ? 0 : 1)
  }
})

test('legacy photos open as correspondence and keep their original claim status; gift mail is preserved', () => {
  const { save, ctx } = app()
  save.saveJsonData.email = JSON.stringify({
    19: { d: 19, l: '明信片', p: 'photo', m: '[host]，寄给你。', glb: [], r: true },
    20: { d: 20, l: '旧礼物', glb: [{ id: 'test' }] },
  })
  const mail = ctx.readMails()
  assert.equal(mail[19].read, true)
  assert.equal(mail[19].body, save.petInfo.host + '，寄给你。')
  assert.equal(mail[20].body, undefined)
  assert.equal(mail[20].glb.length, 1)
})

test('shared completion transport aborts a stalled request at its configured deadline', async () => {
  const deadlines = []
  const ctx = vm.createContext({
    AbortController,
    setTimeout(fn, delay) { deadlines.push(delay); return setTimeout(fn, 1) },
    clearTimeout,
  })
  for (const file of ['compat', 'ai']) {
    const code = readFileSync(new URL('../../src/shared/' + file + '.ts', import.meta.url), 'utf8')
    vm.runInContext(stripTypeScriptTypes(code.replace(/^import .*$/gm, '').replace(/^export /gm, '')), ctx)
  }
  const stalled = (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  await assert.rejects(ctx.aiChat(stalled, { url: 'http://localhost', key: '', model: 'fixture' }, []), { name: 'AbortError' })
  assert.deepEqual(deadlines, [12000])
})

test('startup quarantines damaged writing blobs while preserving unaffected mail and settings', () => {
  const save = startSave(null)
  save.havePet = true
  save.saveJsonData.personalMemories = '['
  save.saveJsonData.life = '{"profile":99}'
  save.studyInfo = 'damaged'
  const restored = startSave(save)
  assert.equal(restored.saveJsonData['damaged.personalMemories'], '[')
  assert.equal(restored.saveJsonData.life, undefined)
  assert.equal(restored.saveJsonData.email, '{}')
  assert.equal(typeof restored.studyInfo, 'object')
})

test('portable backup strips the model credential without changing local settings', () => {
  const save = startSave(null)
  save.settings.aiKey = 'test-only'
  assert.equal(JSON.parse(portableSave(save)).settings.aiKey, '')
  assert.equal(save.settings.aiKey, 'test-only')
})

test('checkpoint recovery continues the serial sequence of retained events', () => {
  const {ctx,save} = app()
  ctx.life(start).depart('上海市',start)
  ctx.saveLife()
  save.saveJsonData['damaged.life'] = '{'
  delete save.saveJsonData.life
  const restored = app(save)
  assert.equal(restored.ctx.life(start).state.serial, 2)
})
