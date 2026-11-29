import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { createHmac, randomBytes } from 'node:crypto'
import WebSocket from 'ws'
import { HardwareBridge, displayState } from '../../src/main/hardware.ts'

const empty = { host: '', port: 8765, device: '', key: '' }
const pause = ms => new Promise(ok => setTimeout(ok,ms))
function sign(key, direction, nonce, f) {
  return createHmac('sha256',key).update([direction,nonce,f.v,f.type,f.id,f.session,f.stateVersion,f.body].join('\n')).digest('hex')
}
test('hardware reads only display state from existing save fields', () => {
  assert.equal(displayState({life:'invalid'}).activity,'idle')
  const data = {life: '{"phase":"wish","current":{"kind":"read"}}', 'wear.hat':'taitai-hat', aiKey: 'private'}
  assert.deepEqual(displayState(data),{character:'taitai', activity:'travel_ready', outfits:['taitai-hat'], phase:'wish', visible:false, space:'desktop', lease:null})
})
test('normal profile blocks visible commands and unsafe bind addresses', async () => {
  const b = new HardwareBridge(empty,()=>{},false)
  for (const action of ['show','play_animation']) await assert.rejects(b.handle({action}),/独立/)
  for (const host of ['0.0.0.0','::','8.8.8.8','127.0.0.1']) await assert.rejects(b.handle({action:'start',host,port:8765}),/私有/)
  await assert.rejects(b.handle({action:'pair',device:'bad id'}))
})
test('LAN WebSocket pairing, sync, retry, heartbeat, reboot and revoke', {timeout:32000}, async t => {
  const bridge = new HardwareBridge(empty,()=>{},true)
  const handle = (action, extra={}) => bridge.handle({action,...extra})
  const {addresses:[host]} = await handle('status')
  if (!host) return t.skip('requires an assigned private IPv4 interface')
  const probe = createServer().listen(0,host)
  await once(probe,'listening')
  const port = probe.address().port
  await new Promise(resolve=>probe.close(resolve))
  await handle('start',{host,port})
  t.after(()=>bridge.stop())
  const url = 'ws://'+host+':'+port+'/taitai'
  const {pairingKey:key} = await handle('pair',{device:'board'})
  assert.equal((await handle('status')).pairingKey,undefined)
  let ignore = '', executed = 0, retries = 0, beats = 0
  async function client(secret) {
    const ws = new WebSocket(url,{agent:false})
    const nonce = randomBytes(16).toString('hex')
    let seq = 0, session = '', last = 0, version = 0, state
    function send(type,payload,rev=version) {
      const f = {v:1,id:++seq,type,session,stateVersion:rev,body:JSON.stringify(payload)}
      ws.send(JSON.stringify({...f,mac:sign(secret,'esp',nonce,f)}))
    }
    ws.on('message', bytes=>{
      const f = JSON.parse(bytes)
      if (f.type === 'hello') { session = f.session; send('hello',{device:'board',nonce}); return }
      assert.equal(f.mac,sign(secret,'pc',nonce,f))
      if (f.type === 'heartbeat') { beats++; return }
      version = f.stateVersion
      if (f.type === 'sync_state') state = JSON.parse(f.body)
      if (f.id === last) retries++
      else { last = f.id; executed++; if (ignore === 'once') {ignore=''; return} }
      if (ignore !== 'always') send('ack',{replyTo:f.id,ok:true})
    })
    await once(ws,'open')
    return {ws,send,get state(){return state},get session(){return session}}
  }
  const wait = async fn => {
    for (let i=0;i<120;i++) { if (await fn()) return; await pause(20) }
    assert.fail('condition timed out')
  }
  const bad = await client('wrong')
  await once(bad.ws,'close')
  assert.equal((await handle('status')).connected,false)
  const a = await client(key)
  await wait(async()=> (await handle('status')).logs.some(l=>l.includes('sync_state · 已确认')))
  assert.equal(a.state.visible,false)
  a.send('heartbeat',{visible:false,driver:'mock'})
  await wait(()=>beats>0)
  await handle('show')
  const before = executed
  ignore = 'once'
  await handle('play_animation',{activity:'read'})
  assert.equal(executed,before+1)
  assert.equal(retries,1)
  await handle('hide')
  ignore = 'always'
  await assert.rejects(handle('show'),/超时/)
  await wait(async()=>!(await handle('status')).connected)
  ignore = ''
  bridge.update({life:'{"phase":"none","current":{"kind":"paint"}}'})
  const b = await client(key)
  await wait(()=>b.state)
  assert.notEqual(b.session,a.session)
  assert.equal(b.state.activity,'paint')
  assert.equal(b.state.visible,false)
  bridge.update({life:'{"current":{"kind":"read"}}'})
  await wait(()=>b.state.activity==='read')
  // An authenticated but silent client must lose the session even when TCP stays open.
  await once(b.ws,'close')
  await wait(async()=>!(await handle('status')).connected)
  const c = await client(key)
  await wait(()=>c.state)
  await handle('unpair')
  assert.equal((await handle('status')).connected,false)
  const stale = new WebSocket(url)
  assert.match(String((await once(stale,'error'))[0]),/401/)
})
