import { spacePolicy } from '../../src/shared/space-manager.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import { applyPatch, startSave } from '../../src/shared/save-logic.ts'

const source = (file) => readFileSync(new URL('../../src/renderer/pet/' + file, import.meta.url), 'utf8')
const data = (file) => JSON.parse(source('data/' + file + '.json'))

function tripAfterRestart(minutesAway, city = '北京市') {
  let now = Date.now()
  const initial = startSave(null)
  Object.assign(initial, { havePet: true, isBury: true, nowTimeLine: Date.now() / 1000 - minutesAway * 60 })
  Object.assign(initial.petInfo, { name: '旧企鹅', health: 0, mood: 0, hunger: 0, clean: 0, yb: 19 })
  Object.assign(initial.activeOption, { trip: city, work: 'old', ill: '1-' })
  initial.saveJsonData.activity = '12'
  initial.saveJsonData.email = '{"101":{"d":101,"l":"旧邮件","glb":[]}}'
  initial.settings.quiet = true
  return loadPet(initial, now)
}

function loadPet(initial, now) {
  const save = startSave(initial)
  const goods = data('goods')
  const context = vm.createContext({
    spaces: undefined,
    spacePolicy, unlockOutfits() {},
    Math: Object.create(Math),
    Date: class extends Date { static now() { return now } },
    save, info: save.petInfo, PROVINCES: data('travel'), POOLS: data('pool'), DATA: data('album'),
    update: (key, value) => applyPatch(save, { [key]: value }),
    activity: key => save.activeOption[key],
    setActivity: (key, value) => { save.activeOption[key] = value },
    setInfo: (key, value) => { save.petInfo[key] = value },
    rand: min => min, luck: () => 1,
    aiOn: () => false, findGood: id => Object.values(goods).find(tab => tab['_' + id])['_' + id],
    parseGood: code => Object.values(goods).find(tab => tab[code])[code],
    refreshTray() {}, speak() {}, floatMood() {}, tripBack() {}, openEmail() {},
  })
  for (const file of ['life-engine', 'life', 'activity', 'goods', 'album', 'mail', 'memory', 'writing', 'jobs']) {
    const script = source(file + '.ts').replace(/^import .*|^export \{ PROVINCES \}/gm, '').replace(/^export /gm, '')
    vm.runInContext(stripTypeScriptTypes(script), context)
  }
  context.resumeTask()
  return { context, save, restart(minutesAway) { return loadPet(structuredClone(save), now + minutesAway * 60_000) }, advance(minutes) { now += minutes * 60_000; context.syncTrip(now); context.advanceLife(now) } }
}

test('legacy care flags clear without discarding the pet or interrupting a partly completed trip', () => {
  const { save } = tripAfterRestart(10)
  assert.equal(save.petInfo.name, '旧企鹅')
  assert.equal(save.petInfo.health, 5)
  assert.equal(save.isBury, false)
  assert.equal(save.activeOption.work, null)
  assert.equal(save.activeOption.ill, null)
  assert.equal(save.activeOption.trip, '北京市')
  assert.ok(Math.abs(Number(save.saveJsonData.activity) - 22) < 0.01)
})

test('an overdue trip settles once with a souvenir, album photo and postcard in quiet mode', () => {
  const { context, save } = tripAfterRestart(7 * 1440)
  const before = JSON.stringify(save.selfGoodDatas)
  context.advanceTask(0)
  context.resumeTask()
  context.advanceTask(0)
  assert.equal(save.activeOption.trip, null)
  assert.equal(save.gameSaveDatas.travel_china[0].value, 1)
  const shots = JSON.parse(save.saveJsonData.album)
  assert.equal(shots.length, 1)
  assert.equal(shots[0].city, '北京市')
  const mails = Object.values(JSON.parse(save.saveJsonData.email))
  assert.equal(mails.length, 2)
  assert.equal(mails[0].l, '旧邮件')
  assert.equal(mails[1].p, shots[0].id)
  assert.match(mails[1].body, /北京市/)
  assert.equal(mails[1].souvenirs.length, 1)
  assert.equal(mails[1].glb.length, 0)
  context.travelLetter(mails[1].at, '北京市', shots[0].id)
  assert.equal(Object.keys(JSON.parse(save.saveJsonData.email)).length, 2)
  assert.notEqual(JSON.stringify(save.selfGoodDatas), before)
  assert.equal(save.petInfo.yb, 19)
  const events = context.lifeEvents(0, Date.now())
  assert.equal(events.filter(e => e.type === 'return').length, 1)
  assert.equal(events.find(e => e.type === 'encounter').items.length, 1)
  assert.ok(Date.now() - events.at(-1).end > 6 * 86400_000)
})

test('manual departure draws once from the full list and keeps the same place through settlement', () => {
  const { context, save, advance } = tripAfterRestart(0, null)
  context.advanceLife(context.Date.now())
  let draws = 0
  context.Math.random = () => { draws++; return 0.999999 }
  const city = data('travel').at(-1).name
  context.travel()
  context.travel()
  assert.equal(draws, 1)
  assert.equal(save.activeOption.trip, city)
  advance(20)
  assert.equal(Number(save.saveJsonData.activity), 20)
  assert.equal(context.life().state.current, null)
  save.settings.paused = true
  advance(90)
  assert.equal(Number(save.saveJsonData.activity), 20)
  save.settings.paused = false
  advance(-5)
  assert.equal(Number(save.saveJsonData.activity), 20)
  advance(40)
  assert.equal(save.activeOption.trip, null)
  assert.ok(context.life().state.current)
  const events = context.lifeEvents(0, Date.now() + 86400_000)
  assert.equal(events.filter(e => e.type === 'confirm').length, 1)
  assert.equal(events.filter(e => e.type === 'depart').length, 1)
  assert.equal(events.filter(e => e.type === 'return').length, 1)
  assert.equal(context.lifeEvents(0, Date.now() + 86400_000, 'return')[0].place, city)
})

test('manual early return closes a trip once without awarding the completed trip rewards', () => {
  const { context, save, advance } = tripAfterRestart(0, null)
  context.travel()
  advance(5)
  context.cancelTrip()
  context.cancelTrip()
  assert.equal(save.activeOption.trip, null)
  assert.ok(context.life().state.current)
  assert.equal(save.gameSaveDatas.travel_china.length, 0)
  assert.equal(context.lifeEvents(0, Date.now() + 86400_000, 'return').length, 1)
})

test('accepting a legacy wish draws a fresh destination; offline restart resumes the chosen place and minutes', () => {
  const app = tripAfterRestart(0, null)
  const now = app.context.Date.now()
  app.context.advanceLife(now)
  const state = app.context.life().state
  state.phase = 'wish'
  state.wish = { city: '上海市', reason: '我想去上海市。', remindAt: now, expires: now + 86400000 }
  assert.doesNotMatch(app.context.life().reminder(now, false), /上海/)
  let draws = 0
  app.context.Math.random = () => { draws++; return 0 }
  app.context.travel()
  assert.equal(draws, 1)
  const city = data('travel')[0].name
  assert.equal(app.save.activeOption.trip, city)
  app.advance(14)
  const resumed = app.restart(7)
  assert.equal(resumed.save.activeOption.trip, city)
  assert.equal(Number(resumed.save.saveJsonData.activity), 21)
  assert.equal(resumed.context.lifeEvents(now, now, 'depart').length, 1)
  resumed.advance(39)
  assert.equal(resumed.save.activeOption.trip, null)
  assert.equal(resumed.save.gameSaveDatas.travel_china[0].name, city)
})
