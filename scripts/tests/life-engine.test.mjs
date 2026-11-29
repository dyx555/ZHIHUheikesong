import assert from 'node:assert/strict'
import test from 'node:test'
import { activityWeight, kinds, LifeEngine, MINUTE, newLife, routines } from '../../src/renderer/pet/life-engine.ts'

const noon = new Date(2026, 3, 12, 12).getTime()
const env = { outdoor: true, visits: [] }
const hour = 60 * MINUTE
function start(random = () => 0) {
  const state = newLife(noon, random)
  const events = []
  const engine = new LifeEngine(state, e => events.push(e), random)
  return { engine, state, events }
}

test('all ten routines have finite durations, a location, an animation and a result', () => {
  assert.equal(kinds.length, 10)
  for (const k of kinds) {
    const r = routines[k]
    assert.ok(r.minutes[0] > 0 && r.minutes[1] >= r.minutes[0] && r.place && r.pose && r.result)
  }
})

test('personality, schedule, energy, recent choices and weather change the draw weights', () => {
  const { state } = start()
  const w = (k, time = noon, weather = env) => activityWeight(k, state, time, weather)
  assert.ok(w('explore') > w('read'))
  state.profile = 1
  assert.ok(w('read') > w('explore'))
  const reading = w('read')
  state.recent = ['read']
  assert.ok(w('read') < reading / 5)
  assert.ok(w('sleep', noon + 12 * hour) > w('sleep') * 100)
  assert.ok(w('walk', noon, { ...env, outdoor: false }) < w('walk'))
  state.energy = 12
  assert.ok(w('rest') > w('walk'))
})

test('choice and travel desire are actually sampled from personality-dependent weights', () => {
  const sample = profile => {
    let seed = 31
    const rng = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32)
    let wishes = 0, reads = 0
    for (let i = 0; i < 500; i++) {
      const { engine, state } = start(rng)
      Object.assign(state, { profile, nextWish: noon })
      engine.advance(noon, env)
      if (state.wish) wishes++
      if (state.current.kind === 'read') reads++
    }
    return { wishes, reads }
  }
  const explorer = sample(0), reader = sample(1)
  assert.ok(explorer.wishes > reader.wishes)
  assert.ok(reader.reads > explorer.reads * 2)
})

test('quiet and ignored wishes allow daily routines, defer and decline do not change energy', () => {
  const { engine, state, events } = start()
  engine.advance(noon + hour, env)
  assert.equal(state.phase, 'wish')
  assert.equal('city' in state.wish, false)
  assert.equal(events.find(e => e.type === 'wish').place, '')
  assert.equal(engine.reminder(noon + hour, true), null)
  assert.ok(engine.reminder(noon + hour, false))
  assert.equal(engine.reminder(noon + hour, false), null)
  const energy = state.energy
  engine.respond('defer', noon + hour)
  assert.equal(state.energy, energy)
  assert.equal(engine.reminder(noon + 4 * hour, false), null)
  engine.advance(noon + 5 * hour, env)
  assert.ok(engine.reminder(noon + 5 * hour, false))
  const after = state.energy
  engine.respond('decline', noon + 5 * hour)
  assert.equal(state.energy, after)
  engine.advance(noon + 12 * hour, env)
  assert.equal(state.wish, null)
  assert.ok(events.some(e => kinds.includes(e.type)))
  assert.ok(!events.some(e => e.type === 'depart'))
})

test('confirmation interrupts one routine, travel is exclusive, return is idempotent', () => {
  const { engine, state, events } = start()
  engine.advance(noon + hour, env)
  const at = noon + hour + MINUTE
  engine.depart('上海市', at)
  assert.equal(state.current, null)
  engine.advance(at + 40 * MINUTE, env)
  assert.equal(state.current, null)
  const end = at + hour
  engine.arrive('上海市', end, '赏花', ['花签'], 'photo-id')
  engine.arrive('上海市', end, '赏花', [], 'photo-id')
  engine.advance(end, env)
  assert.ok(state.current)
  assert.deepEqual(events.slice(-4).map(e => e.type), ['confirm', 'depart', 'encounter', 'return'])
  assert.deepEqual(events.at(-2).items, ['花签'])
  assert.equal(events.at(-1).start, at)
})

test('restart preserves an unfinished routine; months away coalesce, repeated settlement emits nothing', () => {
  const { engine, state, events } = start(() => 0.6)
  engine.advance(noon, env)
  const before = structuredClone(state.current)
  const restarted = new LifeEngine(JSON.parse(JSON.stringify(state)), e => events.push(e), () => 0.6)
  restarted.advance(noon + MINUTE, env)
  assert.deepEqual(restarted.state.current, before)
  const later = noon + 91 * 24 * hour
  restarted.advance(later, env)
  assert.ok(events.some(e => e.type === 'offline'))
  assert.ok(events.length < 105)
  assert.ok(events.every(e => e.start <= e.end && e.end <= later))
  assert.equal(new Set(events.map(e => e.id)).size, events.length)
  assert.equal(events.some(e => e.type === 'depart'), false)
  const count = events.length
  restarted.advance(later, env)
  assert.equal(events.length, count)
  const remaining = restarted.state.current.end - later
  restarted.advance(later - 3 * hour, env)
  assert.equal(restarted.state.current.end - (later - 3 * hour), remaining)
  assert.equal(events.length, count)
})

test('an unanswered request expires across midnight, with one fresh pending request at most', () => {
  const { engine, state, events } = start()
  engine.advance(noon + hour, env)
  assert.ok(state.wish)
  engine.advance(noon + 27 * hour, env)
  assert.equal(state.wish, null)
  assert.ok(state.current)
  assert.equal(engine.reminder(noon + 27 * hour, false), null)
  assert.ok(events.every(e => e.type !== 'depart'))
})

test('habitat eligibility filters new routines without interrupting an activity in progress', () => {
  const {engine,state} = start()
  engine.advance(noon,{...env,allowedHere:() => false})
  assert.equal(state.current,null)
  engine.advance(noon,{...env,allowedHere:kind => kind === 'garden'})
  const original = {...state.current}
  assert.equal(original.kind,'garden')
  engine.advance(noon+MINUTE,{...env,allowedHere:kind => kind === 'study'})
  assert.deepEqual(state.current,original)
  engine.advance(original.end,{...env,allowedHere:kind => kind === 'study'})
  assert.equal(state.current.kind,'study')
})
