// Run after npm run build. Set TAITAI_UI_CAPTURES to capture the tested panels.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname, '..')

if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'taitai-ui-'))
  const stamp = Math.floor(Date.now() / 1000) - 30
  const photo = { id: 'u_alipay', city: '云南省', d: stamp - 120 }
  const mails = [
    { d: stamp, l: '今天的来信', body: '今天读完了一个章节。窗边有一点好闻的草木气息，想把这段安静的时间分给你。', glb: [], k: 'fixture-letter' },
    { d: stamp - 60, l: '辽宁省旅行来信', body: '沿着海边走了一会儿。回来时天色还亮。', glb: [], read: true },
    { d: stamp - 120, l: '来自云南省的明信片', body: '给你留下一张路上的照片。', p: photo.id, glb: [] },
    { d: stamp - 180, l: '旅途礼物', glb: [], r: false },
  ]
  fs.writeFileSync(path.join(profile, 'save.json'), JSON.stringify({
    havePet: true,
    settings: { autoUpdate: false, quiet: true },
    petInfo: { name: '苔苔', host: '小林' },
    gameSaveDatas: { travel_china: [{ name: '云南省', value: 2 }, { name: '辽宁省', value: 1 }] },
    saveJsonData: { email: JSON.stringify(Object.fromEntries(mails.map(m => [m.d, m]))), album: JSON.stringify([photo]) },
  }))
  const child = require('node:child_process').spawnSync(require('electron'), [__filename, profile], { stdio: 'inherit', timeout: 90000 })
  if (child.error) throw child.error
  process.exit(child.status ?? 1)
}

const { app, BrowserWindow, ipcMain } = require('electron')
app.setPath('appData', process.argv[2])
app.setPath('userData', process.argv[2])
app.setAppPath(root)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run() {
  await import(pathToFileURL(path.join(root, 'out/main/index.js')).href)
  await app.whenReady()
  const win = BrowserWindow.getAllWindows()[0]
  win.setOpacity(0)
  win.setIgnoreMouseEvents(true)
  ipcMain.removeAllListeners('win:set-click-through')
  win.showInactive()
  win.webContents.setBackgroundThrottling(false)
  const js = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => {
      try {
        const value = await (${code});
        return { value: value instanceof Element ? true : value };
      } catch (error) { return { error: String(error) }; }
    })()`)
    if (result.error) throw Error(result.error + '\n' + code)
    return result.value
  }
  const until = async (code) => {
    for (let n = 0; n < 85; n++) {
      if (await js(code)) return
      await pause(80)
    }
    throw Error(`Did not find the expected UI: ${code}\n` + await js('document.body.innerText.slice(0,260)'))
  }
  const click = (selector, label = undefined) => js(`(() => {
    const target = Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(el => ${label === undefined ? 'true' : `el.textContent.trim() === ${JSON.stringify(label)}`});
    if (!target) throw Error('button missing');
    if (target instanceof HTMLElement) target.click();
    else target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  })()`)
  const close = () => click('.theme-panel:last-child .panel-close')
  const menu = async (label, selector = '.ui-menu .centent') => {
    await js(`(() => {
      const pet = document.querySelector('#pet'), r = pet.getBoundingClientRect();
      pet.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.x + r.width/2, clientY: r.y + r.height/2 }));
    })()`)
    await click(selector, label)
  }
  const capture = async (selector, name) => {
    const dir = process.env.TAITAI_UI_CAPTURES
    if (!dir) return
    const rect = await js(`(() => {
      const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      const x = Math.max(0, Math.floor(r.x) - 4), y = Math.max(0, Math.floor(r.y) - 4);
      return { x, y, width: Math.min(innerWidth - x, Math.ceil(r.width) + 8), height: Math.min(innerHeight - y, Math.ceil(r.height) + 8) };
    })()`)
    for (let n = 0; n < 5; n++) {
      await pause(160)
      const image = await win.webContents.capturePage(rect, { stayHidden: true })
      const pixels = image.toBitmap()
      // Waiting for the compositor avoids capturing the previous transparent desktop frame.
      let cream = 0
      for (let i = 0; i < pixels.length; i += 187 * 4) {
        if (pixels[i] > 190 && pixels[i + 1] > 220 && pixels[i + 2] > 220 && pixels[i + 3] > 235) cream++
      }
      if (cream < 30) continue
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, name + '.png'), image.toPNG())
      return
    }
    throw Error(`The ${name} panel was not painted before capture`)
  }

  await until("!document.querySelector('#pet').hidden && document.querySelector('.taitai-sprite > canvas')")
  await menu('旅行与相簿')
  await until("document.querySelectorAll('.travel-map path.is-visited').length === 2")
  await click(".travel-map path[aria-label^='北京市']")
  assert.equal(await js("document.querySelector('.travel-region-name').value"), '北京市')
  await js("(() => {const e=document.querySelector('.travel-region-name');e.value='辽宁省';e.dispatchEvent(new Event('change'));})()")
  assert.equal(await js("document.querySelector('.travel-map path.is-selected').getAttribute('aria-label').startsWith('辽宁省')"), true)
  await click(".travel-map path[aria-label^='云南省']")
  await capture('.theme-panel:has(.ui-travel)', 'travel')
  await click('.ui-travel .panel-tab', '相簿')
  await until("document.querySelector('.albumImg')?.naturalWidth > 0")
  await capture('.theme-panel:has(.ui-travel)', 'album')
  await click('.albumItem')
  await until("document.querySelector('.ui-photo img')?.naturalWidth > 0")
  await close()
  await click('.ui-travel .panel-tab', '旅行地图')
  await click('.travel-depart button', '随机出发')
  await until("!Array.from(document.querySelectorAll('.travel-depart button')).find(b => b.textContent==='结束旅行').hidden")
  await click('.travel-depart button', '结束旅行')
  await until("!Array.from(document.querySelectorAll('.travel-depart button')).find(b => b.textContent==='随机出发').hidden")
  await close()

  await menu('我的信箱')
  await until("document.querySelectorAll('.ui-email .email').length === 3")
  await capture('.theme-panel:has(.ui-email)', 'mail')
  await click('.ui-email button[aria-label="下一页"]')
  assert.equal(await js("document.querySelector('.e_at').textContent"), '2 / 2')
  await click('.ui-email button[aria-label="上一页"]')
  await click('.ui-email .email:has(.e_title) .panel-button', '读信')
  await until("document.querySelector('.letter-panel .writingBody')")
  await capture('.theme-panel:has(.letter-panel)', 'letter')
  await click('.letter-meta .panel-button', '收藏')
  await js("document.querySelector('.letter-composer input').value = '明天再一起读书。'")
  await click('.letter-composer button', '寄出')
  await until("document.querySelector('.letter-reply')?.textContent.includes('明天再一起读书')")
  await close()
  await click('.ui-email .panel-tab', '收藏')
  assert.equal(await js("document.querySelectorAll('.ui-email .email').length"), 1)
  await click('.ui-email .panel-tab', '全部')
  await click('.mail-actions .panel-button', '一键领取')
  await until("!Array.from(document.querySelectorAll('.mail-actions button')).find(b=>b.textContent==='一键删除').disabled")
  await click('.mail-actions .panel-button', '一键删除')
  assert.equal(await js("document.querySelectorAll('.ui-email .email').length"), 3)
  await close()

  await menu('个人档案')
  await until("document.querySelector('.profile-summary .headImg')")
  await capture('.theme-panel:has(.ui-petinfo)', 'profile')
  await close()
  await menu('我的生活')
  await until("document.querySelector('.PetStateInfo .surface-sheet')")
  assert.equal(await js(`(() => {
    const sheet = document.querySelector('.PetStateInfo .surface-sheet');
    const themed = getComputedStyle(sheet).backgroundImage.startsWith('linear-gradient');
    sheet.querySelector('.close').click();
    return themed;
  })()`), true)
  await menu('生活日记')
  await until("document.querySelector('.journal-panel .writingScroll')")
  await capture('.theme-panel:has(.journal-panel)', 'journal')
  await close()
  await menu('系统设置', '.ui-menu .cententC')
  await until("document.querySelector('.ui-setup .setting-toggle')")
  await capture('.theme-panel:has(.ui-setup)', 'settings')
  await click('.ui-setup .setting-toggle', '开启免打扰模式')
  await until("Array.from(document.querySelectorAll('.ui-setup .setting-toggle')).some(b=>b.textContent==='开启免打扰模式' && b.getAttribute('aria-pressed')==='false')")
  await close()
  await menu('聊一聊')
  await until("document.querySelector('.ui-chat input')")
  await js("document.querySelector('.chatInput').value = '今天一起看看窗外吧。'")
  await click('.ui-chat .panel-button', '发送')
  await until("document.querySelector('.chatLine.assistant') && document.querySelector('#talk.theme-talk .talk-message')?.textContent")
  const firstReply = await js("document.querySelector('.chatLine.assistant').textContent")
  const requests = []
  ipcMain.removeHandler('ai:chat')
  ipcMain.handle('ai:chat', (_event, _config, messages) => {
    requests.push(messages)
    if (requests.length > 1) throw new Error('HTTP 401')
    return '记得呀，我们约好再一起读书。'
  })
  await js("window.__qqpetInitialSave.settings.aiModel = 'fixture'")
  const question = '你还记得明天再一起读书的回信吗？'
  await js(`document.querySelector('.chatInput').value = ${JSON.stringify(question)}`)
  await click('.ui-chat .panel-button', '发送')
  await until("document.querySelectorAll('.chatLine.assistant')[1]?.textContent === '记得呀，我们约好再一起读书。'")
  assert.equal(requests.length, 1)
  const [system, ...conversation] = requests[0]
  assert.equal(system.role, 'system')
  assert.match(system.content, /你是苔苔，一个住在桌面上的植物伙伴。对方叫「小林」/)
  assert.match(system.content, /温柔、自然的中文.*40 字以内/)
  assert.doesNotMatch(system.content, /QQ宠物|小企鹅|男生|女生|\d+级|小孩子撒娇/)
  assert.match(system.content, /心情\d+%/)
  assert.match(system.content, /现在是\d+月\d+日\d+点\d+分/)
  assert.match(system.content, /我的性格：[^\n]+/)
  assert.match(system.content, /今天刚发生：[^\n]*刚和主人聊过天/)
  assert.match(system.content, /\d{4}-\d{2}-\d{2}，主人给我的回信写着：“明天再一起读书。”/)
  assert.deepEqual(conversation, [
    { role: 'user', content: '今天一起看看窗外吧。' },
    { role: 'assistant', content: firstReply },
    { role: 'user', content: question },
  ])
  await js(`document.querySelector('.chatInput').value = ${JSON.stringify(question)}`)
  await click('.ui-chat .panel-button', '发送')
  await until("document.querySelectorAll('.chatLine.assistant')[2]?.textContent.startsWith('我记得，')")
  assert.equal(requests.length, 2)
  await capture('.theme-panel:has(.ui-chat)', 'chat')
  await close()
  console.log('PASS themed desktop travel, album, photos, mail, reply, favorites, gifts, status, journal, settings and chat')
}
run().then(() => app.exit(0), error => { console.error(error); app.exit(1) })
