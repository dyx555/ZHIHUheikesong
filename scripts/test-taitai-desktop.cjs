// Run after npm run build with: node scripts/test-taitai-desktop.cjs
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname, '..')
if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'taitai-smoke-'))
  fs.writeFileSync(path.join(profile,'save.json'), JSON.stringify({ settings: { autoUpdate: false } }))
  for (const phase of ['adopt', 'restore']) {
    const result = require('node:child_process').spawnSync(require('electron'), [__filename, profile, phase], {
      stdio: 'inherit', timeout: 45000,
    })
    if (result.error) throw result.error
    if (result.status !== 0) process.exit(result.status ?? 1)
  }
  process.exit(0)
}
const { app, BrowserWindow } = require('electron')
const [, , profile, phase] = process.argv
app.setPath('appData', profile)
app.setPath('userData', profile)
app.setAppPath(root)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run() {
  await import(pathToFileURL(path.join(root, 'out/main/index.js')).href)
  await app.whenReady()
  const win = BrowserWindow.getAllWindows()[0]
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
  await until("!document.querySelector('#pet').hidden && document.querySelector('.taitai-sprite > img').naturalWidth > 0")
  assert.equal(await js("getComputedStyle(document.body).backgroundColor"), 'rgba(0, 0, 0, 0)')
  assert.equal(await js("document.querySelector('#pet > ruffle-player') === null"), true)
  const openItem = async () => {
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
    await until("document.querySelector('.goodItemIcon')")
    await js("document.querySelector('.goodItemIcon').click()")
    await until("document.querySelector('.taitai-preview img').naturalWidth > 0")
  }
  if (phase === 'adopt') {
    await openItem()
    assert.equal(await js("document.querySelectorAll('.taitai-sprite div img').length"), 0)
    await click('确认穿戴')
    await until("document.querySelector('.taitai-sprite div img')?.naturalWidth > 0")
    await js('window.__qqpetFlush()')
    assert.ok(JSON.parse(fs.readFileSync(path.join(profile,'save.json'))).saveJsonData['wear.hat'])
    console.log('PASS adoption, transparent body, PNG decode, preview, equip and disk save')
    return
  }
  await until("document.querySelector('.taitai-sprite div img')?.naturalWidth > 0")
  await openItem()
  await click('确认卸下')
  await until("document.querySelectorAll('.taitai-sprite div img').length === 0")
  console.log('PASS restored outfit after process restart and confirmed removal')
}
run().then(() => app.exit(0), error => { console.error(error); app.exit(1) })
