import test from 'node:test'
import assert from 'node:assert/strict'
import { SpaceManager, spacePolicy } from '../../src/shared/space-manager.ts'

function house(space = 'desktop') {
  const s = {desktop:false, panel:false, online:true, session:'a', now:0, deadline:0, events:[], log:[], trip:false, fail:''}
  const check = () => assert.ok(!(s.desktop && s.panel), 'two visible pets')
  const manager = new SpaceManager(space, {
    now: () => s.now, traveling: () => s.trip,
    render: async visible => { s.desktop = visible; s.log.push(visible ? 'desktop' : 'blank'); check() },
    async hardware({action,session}) {
      if (action !== 'status') {
        assert.ok(s.online && session === s.session)
        s.log.push(action)
        if (action === 'grant') { s.panel = true; s.deadline = s.now + 12000 }
        if (action === 'revoke') { s.panel = false; s.deadline = 0 }
        check()
        if (s.fail === action) { s.online = false; throw Error('Wi-Fi') }
      }
      return {connected:s.online, session:s.session, safeDesktop:s.now >= s.deadline}
    },
    commit: async (from,to,tx,reason) => { s.events.push({from,to,tx,reason}); check() },
  })
  s.manager = manager
  s.tick = () => manager.tick('idle','i')
  return s
}

test('offline home request keeps desktop and creates no migration', async () => {
  const s = house(); s.online = false
  await s.tick()
  await assert.rejects(s.manager.move('home','user'), /未连接/)
  assert.ok(s.desktop); assert.deepEqual(s.events,[])
})
test('prepare, hide, grant, commit; recall follows blackout ACK', async () => {
  const s = house(); await s.tick(); s.log = []
  await s.manager.move('home','user')
  await s.manager.move('desktop','user')
  assert.deepEqual(s.log,['prepare','blank','grant','revoke','desktop'])
  assert.deepEqual(s.events.map(e => e.to), ['home','desktop'])
  assert.notEqual(s.events[0].tx,s.events[1].tx)
})
test('Wi-Fi loss during prepare or after physical show, including restart and expiry', async () => {
  for (const fail of ['prepare','grant']) {
    const s = house(); await s.tick(); s.fail = fail
    await assert.rejects(s.manager.move('home','user'))
    assert.equal(s.desktop,false); assert.equal(s.events.length,0)
    if (s.panel) {
      await assert.rejects(s.tick(), /黑屏/)
      s.now = 999999; s.panel = false
    }
    await s.tick(); assert.ok(s.desktop)
  }
})
test('renewal, ESP reboot, reconnect and trip return preserve migration count', async () => {
  const s = house(); await s.tick()
  await s.manager.move('home','user')
  s.now += 4001; await s.tick()
  s.panel = false; s.session = 'b'; await s.tick()
  assert.ok(s.panel); assert.equal(s.events.length,1)
  await s.manager.move('travel','user'); s.trip = true
  await assert.rejects(s.manager.move('desktop','user'),/旅行/)
  await s.tick(); assert.ok(!s.panel && !s.desktop)
  s.trip = false; await s.tick()
  assert.ok(s.panel); assert.equal(s.events.at(-1).reason,'travel')
  await s.manager.move('travel','user'); s.online = false
  await s.tick(); assert.ok(s.desktop)
})
test('autonomous preference respects dwell, manual priority and serialized rapid inputs', async () => {
  const s = house(); await s.tick()
  const p = spacePolicy.probability
  try {
    spacePolicy.probability = 1
    await s.manager.tick('garden','g'); assert.ok(s.desktop)
    s.now += 600001; await s.manager.tick('garden','g'); assert.ok(s.panel)
    await s.manager.move('desktop','user')
    s.now += 600001; await s.manager.tick('sleep','s'); assert.ok(s.desktop)
    s.now += spacePolicy.userPriorityMs; await s.manager.tick('sleep','s'); assert.ok(s.panel)
    await Promise.all([s.manager.move('desktop','user'),s.manager.move('home','user')])
    assert.ok(s.panel)
  } finally { spacePolicy.probability = p }
})

test('suspended PC renews after hardware expiry without a second migration or desktop flash', async () => {
  const s = house(); await s.tick(); await s.manager.move('home','user')
  s.now += 3600000
  s.panel = false
  assert.equal(s.desktop,false)
  await s.tick()
  assert.ok(s.panel && !s.desktop)
  assert.deepEqual(s.events.map(e=>e.to),['home'])
})
