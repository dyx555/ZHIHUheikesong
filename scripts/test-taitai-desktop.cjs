// Run after npm run build with: node scripts/test-taitai-desktop.cjs
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname, '..')
if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'taitai-smoke-'))
  const file = path.join(profile, 'save.json')
  fs.writeFileSync(file, JSON.stringify({ settings: { autoUpdate: false, quiet: true } }))
  for (const phase of ['adopt', 'restore']) {
    if (phase === 'restore') {
      const save = JSON.parse(fs.readFileSync(file))
      const now = Date.now()
      const life = JSON.parse(save.saveJsonData.life)
      Object.assign(life, { phase: 'none', cursor: now, current: { kind: 'idle', start: now, end: now + 300_000 } })
      save.saveJsonData.life = JSON.stringify(life)
      fs.writeFileSync(file, JSON.stringify(save))
    }
    const result = require('node:child_process').spawnSync(require('electron'), [__filename, profile, phase], {
      stdio: 'inherit', timeout: process.env.TAITAI_SOAK ? 195000 : 90000,
    })
    if (result.error) throw result.error
    if (phase === 'adopt' && process.env.TAITAI_CRASH_TEST && fs.existsSync(path.join(profile,'kill-ready'))) {
      assert.notEqual(result.status, 0)
      continue
    }
    if (result.status !== 0) process.exit(result.status ?? 1)
  }
  process.exit(0)
}
const { app, BrowserWindow, ipcMain } = require('electron')
const [, , profile, phase] = process.argv
app.setPath('appData', profile)
app.setPath('userData', profile)
app.setAppPath(root)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run() {
  await import(pathToFileURL(path.join(root, 'out/main/index.js')).href)
  await app.whenReady()
  if (phase === 'duplicate') throw Error('Second instance acquired the same profile')
  const win = BrowserWindow.getAllWindows()[0]
  win.setOpacity(0)
  win.setIgnoreMouseEvents(true)
  ipcMain.removeAllListeners('win:set-click-through')
  win.showInactive()
  win.webContents.setBackgroundThrottling(false)
  const js = code => win.webContents.executeJavaScript(code)
  const until = async code => {
    for (let n = 0; n < 100; n++) {
      if (await js(code)) return
      await pause(100)
    }
    throw Error('Desktop condition timed out: ' + code + ' ' + await js('document.body.innerText.slice(0,200)'))
  }
  const click = text => js(`Array.from(document.querySelectorAll('button,div')).find(e=>e.childNodes.length===1 && e.textContent===${JSON.stringify(text)})?.click()`)
  if (phase === 'adopt') {
    await until("document.body.innerText.includes('领养苔苔')")
    await click('领养苔苔')
  }
  const art = "document.querySelector('.taitai-sprite > canvas')"
  const action = "document.querySelector('.taitai-sprite').dataset.action"
  await until(`!document.querySelector('#pet').hidden && ${art}?.getContext('2d').getImageData(150,144,1,1).data[3] > 200`)
  assert.equal(await js("getComputedStyle(document.body).backgroundColor"), 'rgba(0, 0, 0, 0)')
  assert.equal(await js("document.querySelector('#pet > ruffle-player') === null"), true)
  const scarfColor = canvas => `(() => {
    const pixel = ${canvas}?.getContext('2d').getImageData(160,236,1,1).data;
    return pixel && pixel[3] > 200 && pixel[2] > 100 && pixel[0] < pixel[2] + 15;
  })()`
  const openItem = async (name = '橡果帽', preview = "document.querySelector('.taitai-preview > img')?.naturalWidth > 0") => {
    const hit = await js(`(() => {
      const pet = document.querySelector('#pet')
      const rect = pet.getBoundingClientRect()
      const x = rect.left + rect.width * .5, y = rect.top + rect.height * .65
      const center = document.elementFromPoint(x, y)
      if (!pet.contains(center)) return 'Pet center hit ' + center?.outerHTML.slice(0,220)
      if (pet.contains(document.elementFromPoint(rect.left+1, rect.top+1))) return 'Transparent corner hit ' + document.elementFromPoint(rect.left+1, rect.top+1)?.outerHTML.slice(0,200)
      center.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: x, clientY: y }))
      const row = Array.from(document.querySelectorAll('.menuC')).find(row => row.textContent.includes('装饰'))
      if (!row) return 'Missing context menu category'
      row.click()
      return 'ok'
    })()`)
    assert.equal(hit, 'ok')
    await until("document.querySelector('.wardrobe-card')")
    await js(`Array.from(document.querySelectorAll('.wardrobe-card')).find(card=>card.textContent.includes(${JSON.stringify(name)})).click()`)
    await until(preview)
  }
  if (phase === 'adopt') {
    if (process.env.TAITAI_CRASH_TEST) {
      const duplicate = await new Promise((resolve,reject) => {
        const child = require('node:child_process').spawn(process.execPath, [__filename,profile,'duplicate'], {timeout:10000})
        child.once('error',reject)
        child.once('exit',resolve)
      })
      assert.equal(duplicate,0)
      console.log('PASS second launch exited while original profile stayed active')
    }
    await openItem()
    assert.equal(await js("document.querySelectorAll('.taitai-sprite div img').length"), 0)
    await click('确认穿戴')
    await until("document.querySelector('.taitai-sprite div img')?.naturalWidth > 0")
    await openItem('青蓝围巾', scarfColor("document.querySelector('.taitai-preview > canvas')"))
    await click('确认穿戴')
    await until(scarfColor(art))
    assert.equal(await js("document.querySelector('.taitai-sprite img[data-slot=scarf]')"), null)
    await js('window.__qqpetFlush()')
    const worn = JSON.parse(fs.readFileSync(path.join(profile,'save.json'))).saveJsonData
    assert.equal(worn['wear.hat'], 'taitai-hat')
    assert.equal(worn['wear.scarf'], 'taitai-scarf')
    console.log('PASS adoption, transparent body, fitted scarf preview, equip and disk save')
    if (process.env.TAITAI_CRASH_TEST) {
      fs.writeFileSync(path.join(profile,'kill-ready'), '1')
      process.kill(process.pid, 'SIGKILL')
    }
    return
  }
  await until("document.querySelector('.taitai-sprite div img')?.naturalWidth > 0")
  await until(`${action} === 'idle'`)
  await until(scarfColor(art))
  if (process.env.TAITAI_BENCH) {
    const readyMs = Math.round(process.uptime()*1000)
    app.getAppMetrics()
    const samples = []
    const sampler = process.env.TAITAI_SOAK && setInterval(() => {
      const metrics = app.getAppMetrics()
      samples.push(Math.round(metrics.reduce((n,m)=>n+m.memory.workingSetSize,0)/1024))
    }, 10000)
    const frames = await js(`new Promise(resolve => {
      const gaps = []; let last = performance.now(); const start = last
      let mutations = 0
      const observer = new MutationObserver(records => mutations += records.length)
      observer.observe(document.querySelector('.taitai-sprite div'), {childList:true})
      function frame(now) {
        gaps.push(now-last); last=now
        if(now-start<${process.env.TAITAI_SOAK ? 120000 : 15000}) return requestAnimationFrame(frame)
        observer.disconnect(); gaps.sort((a,b)=>a-b)
        resolve({fps:Math.round(gaps.length*1000/(now-start)),p95ms:gaps[Math.floor(gaps.length*.95)],mutations})
      }
      requestAnimationFrame(frame)
    })`)
    const metrics = app.getAppMetrics()
    clearInterval(sampler)
    console.log('RSS samples MiB', samples)
    console.log('BENCH', JSON.stringify({readyMs, ...frames, cpu:metrics.reduce((s,m)=>s+m.cpu.percentCPUUsage,0), rssMiB:metrics.reduce((s,m)=>s+m.memory.workingSetSize,0)/1024, windows:BrowserWindow.getAllWindows().length}))
  }
  await pause(200) // Let the entrance pose blend into planted idle before sampling.
  const idleFrames = new Set(), idleActions = new Set(), feet = new Set()
  const watchUntil = Date.now() + 16_000
  while (Date.now() < watchUntil) {
    const [name, frame, foothold] = await js(`(() => {
      const ctx = ${art}.getContext('2d');
      const hash = (data, step) => {
        let value=0;
        for(let i=0;i<data.length;i+=step) value = (value * 31 + data[i]) | 0;
        return value;
      };
      return [${action}, hash(ctx.getImageData(0,0,320,275).data,257), hash(ctx.getImageData(74,282,165,8).data,1)];
    })()`)
    idleActions.add(name)
    idleFrames.add(frame)
    feet.add(foothold)
    await pause(275)
  }
  assert.ok(idleFrames.size > 8, 'idle should keep breathing')
  assert.deepEqual([...idleActions], ['idle'])
  assert.equal(feet.size, 1, 'the bottoms of both feet should stay planted')

  const center = await js(`(() => {
    const r = document.querySelector('#pet').getBoundingClientRect();
    return { x: Math.round(r.x + r.width * .5), y: Math.round(r.y + r.height * .65) };
  })()`)
  const input = win.webContents.debugger
  input.attach('1.3')
  try {
    await input.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...center })
    await pause(65)
    await input.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, ...center })
  } finally { input.detach() }
  await until(`${action} === 'click'`)
  await until(`${action} === 'idle'`)

  const pointer = (phase, x) => js(`window.__qqpetInput(${JSON.stringify({ phase, x, y: center.y, id: 77 })})`)
  await pointer('begin', center.x)
  await pointer('move', center.x + 32)
  await until(`${action} === 'drag'`)
  await pointer('end', center.x + 32)
  await until(`${action} === 'land'`)
  await until(`${action} === 'idle'`)
  assert.ok(await js(`document.querySelector('#pet').getBoundingClientRect().x + document.querySelector('#pet').offsetWidth * .5 >= ${center.x + 30}`))

  await js(`document.querySelector('#pet').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: ${center.x + 32}, clientY: ${center.y} }))`)
  await click('给苔藓浇水')
  await until(`${action} === 'gardening'`)
  await until(`(() => { const data = ${art}.getContext('2d').getImageData(0,325,320,90).data; return data.some((value, index) => index % 4 === 3 && value > 35); })()`)
  await until(`${action} === 'idle'`)
  console.log('PASS 16-second breathing-only idle with fixed feet, mouse click, drag and landing, downward watering pixels')

  await openItem('青蓝围巾')
  await click('确认卸下')
  await until(`!${scarfColor(art)}`)
  await openItem()
  await click('确认卸下')
  await until("document.querySelectorAll('.taitai-sprite div img').length === 0")
  console.log('PASS restored hat and scarf after process restart and confirmed removal')
}
run().then(() => app.exit(0), error => { console.error(error); app.exit(1) })
