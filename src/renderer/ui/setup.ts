import { hardwarePage } from './hardware'
import { description } from '../../../package.json'
import { APP_VERSION } from '../../shared/version'
import { applyPetSound, speak } from '../pet/pet'
import { save, setInfo, update } from '../pet/store'
import { weatherNow } from '../pet/weather'
import { openBox } from './box'
import './css/setup.css'
import { div, panelButton, typeable } from './dom'
import { setFaceClick } from './face'
import { setHidden } from './menu'
import { pageZoom } from './viewport'
import { checkUpdate } from './update'
import { windowView } from './window-view'

type Option = { label: string; title?: string } & (
  | { type: 'radio'; on: () => boolean; run: () => void }
  | { type: 'slider'; value: () => number; step: (d: number) => void; display?: () => string }
  | { type: 'button'; run: () => void }
  | { type: 'see'; value: string; run?: () => void }
  | { type: 'input'; value: () => string; set: (v: string) => void }
)

function setOpacity(v: number): void {
  const o = Math.round(Math.min(Math.max(v, 0.1), 1) * 10) / 10
  update('settings', { opacity: o })
  document.body.style.setProperty('--opacity', String(o))
}
document.body.style.setProperty('--opacity', String(save.settings.opacity))

/** High-resolution assets; open windows keep their frames until reopened. */
function setHd(on: boolean): void {
  update('settings', { hd: on })
  document.body.classList.toggle('hd', on)
}
document.body.classList.toggle('hd', save.settings.hd)

/** The main process zooms the page and reports the new zoom with the next cursor; the pet is rescaled there. */
function setZoom(v: number): void {
  update('settings', { zoom: Math.round(Math.min(Math.max(v, 1), 2) * 10) / 10 })
}

/** Brings a lost pet back on screen. */
function homing(): void {
  setInfo('lastX', 100)
  setInfo('lastY', innerHeight * 0.6)
  // On start: an interrupted hide ends, and hides the pet, right before.
  speak({ s: '[host],我在这里~', now: true }, 'appear', { start: () => setHidden(false) })
}

function toggleAutoStart(): void {
  if (window.qqpet.capabilities?.autoStart === false) {
    windowView({ title: '开机自启', msg: window.qqpet.capabilities.autoStartReason || '此平台不支持开机自启，请从应用图标启动宠物。' })
    return
  }
  const on = !save.settings.autoStart
  window.qqpet.setAutoStart(on)
  update('settings', { autoStart: on })
  speak({ c: 'startupSelf', s: on ? 'startupSelfOn' : 'startupSelfOff', now: true }, 'appear')
}

function toggleWatch(): void {
  const capabilities = window.qqpet.capabilities
  if (capabilities?.frontWatch === false) {
    windowView({ title: '前台应用观察', msg: capabilities.frontWatchReason || '此宿主尚不提供该能力。' })
    return
  }
  update('settings', { watchApp: !save.settings.watchApp })
}

async function exportSave(): Promise<void> {
  try {
    if (await window.qqpet.exportSave()) speak({ s: '[host],存档导出成功啦~', now: true }, 'speak')
  } catch (e) {
    windowView({ title: '导出存档', msg: `导出失败：${(e as Error).message}` })
  }
}

function importSave(): void {
  windowView({
    title: '导入存档',
    msg: '导入的存档会替换当前宠物（当前存档会备份为 save.json.bak），导入后自动重启，确定吗？',
    ok: (close) => {
      close()
      void window.qqpet.importSave().catch(() => windowView({ title: '导入存档', msg: '这不是有效的QQ宠物存档~' }))
    },
  })
}

/** The pet reports the new city's weather right away, so a wrong name shows at once. */
function setCity(v: string): void {
  const city = v.trim()
  update('settings', { weatherCity: city })
  weatherNow().then(
    (t) => speak({ s: t, now: true }, 'speak'),
    () => speak({ s: `[host]，查不到「${city || '当前位置'}」的天气，换个写法试试吧~`, now: true }, 'speak'),
  )
}

/** The AI tab's model list and last result; `redraw` repaints the open panel once a request finishes. */
let models: string[] = []
let draftModel = ''
let aiStatus = ''
let redraw = (): void => {}

const reason = (e: unknown): string => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

async function loadModels(): Promise<void> {
  aiStatus = '正在获取模型列表…'
  redraw()
  try {
    models = await window.qqpet.aiModels({ url: s.aiUrl, key: s.aiKey })
    aiStatus = models.length ? '选择一个模型，选中后会自动测试，通过才会启用' : '接口没有返回模型，请手动填写后点「测试并启用」'
  } catch (e) {
    models = []
    aiStatus = `获取失败：${reason(e)}。请手动填写模型名称后点「测试并启用」`
  }
  redraw()
}

/** A model is saved, and AI turned on, only if it answers. */
async function testModel(name: string): Promise<void> {
  const model = name.trim()
  if (!model) {
    aiStatus = '请先填写模型名称'
    redraw()
    return
  }
  draftModel = model
  update('settings', { aiModel: '' })
  aiStatus = `正在测试 ${model}…`
  redraw()
  try {
    const reply = await window.qqpet.aiChat({ url: s.aiUrl, key: s.aiKey, model }, [{ role: 'user', content: '你好，用一句话打个招呼。' }])
    update('settings', { aiModel: model })
    aiStatus = `测试通过，已启用。回复：${reply.slice(0, 60)}`
  } catch (e) {
    aiStatus = `测试失败：${reason(e)}`
  }
  redraw()
}

/** Changing where to connect turns AI off until a model passes the test again. The typed name stays. */
const setAi = (patch: { aiUrl?: string; aiKey?: string }): void => {
  if (!draftModel) draftModel = s.aiModel
  update('settings', { ...patch, aiModel: '' })
  models = []
  aiStatus = ''
}

function closeAi(): void {
  draftModel = ''
  models = []
  aiStatus = ''
  update('settings', { aiModel: '' })
}

const aiOptions = (): Option[] => [
  { type: 'input', label: '接口地址（OpenAI 兼容，以 /v1 结尾）', value: () => s.aiUrl, set: (v) => setAi({ aiUrl: v.trim() }) },
  { type: 'input', label: 'API Key（本地服务可不填）', value: () => s.aiKey, set: (v) => setAi({ aiKey: v.trim() }) },
  { type: 'input', label: '模型名称（不支持列表的接口请直接填写）', value: () => draftModel, set: (v) => { draftModel = v.trim() } },
  { type: 'button', label: '获取模型列表', run: () => void loadModels() },
  { type: 'button', label: '测试并启用', run: () => void testModel(draftModel) },
  ...models.map((m): Option => ({ type: 'radio', label: m, on: () => s.aiModel === m, run: () => void testModel(m) })),
  { type: 'see', label: '状态', value: aiStatus || (s.aiModel ? `已启用：${s.aiModel}` : '未启用') },
  ...(s.aiModel ? [{ type: 'button' as const, label: '关闭 AI', run: closeAi }] : []),
]

const FACE_TIP = '使用互动动作：鼠标放入宠物范围0.3s后（手机上点一下宠物），开启点位可进行点击~'
const s = save.settings

const TABS: { label: string; options: Option[] }[] = [
  {
    label: '全局设置',
    get options(): Option[] {
      return [
        { type: 'button', label: '宠物不见了？点我试试', run: homing },
        { type: 'slider', label: '透明度', value: () => s.opacity, step: (d) => setOpacity(s.opacity + d) },
        // Only the desktop host zooms the page; touch hosts already fit the screen.
        ...(pageZoom() === null
          ? []
          : [{ type: 'slider', label: '界面缩放（宠物和所有窗口一起放大）', value: () => s.zoom - 1, display: () => `${Math.round(s.zoom * 100)}%`, step: (d) => setZoom(s.zoom + d) } satisfies Option]),
        { type: 'radio', label: '开机自启', title: '仅 Windows、macOS 和 Android 有效', on: () => s.autoStart, run: toggleAutoStart },
        { type: 'input', label: '天气城市（留空按网络位置自动定位）', value: () => s.weatherCity, set: setCity },
        {
          type: 'radio',
          label: '是否开启互动动作(开启后会导致点击位置不可进行宠物移动~)',
          title: FACE_TIP,
          on: () => s.faceClick > 0,
          run: () => setFaceClick(s.faceClick ? 0 : 1),
        },
        { type: 'radio', label: '是否开启互动动作指示器', title: FACE_TIP, on: () => s.faceClick === 2, run: () => setFaceClick(s.faceClick === 2 ? 1 : 2) },
        { type: 'radio', label: '开启免打扰模式', on: () => s.quiet, run: () => update('settings', { quiet: !s.quiet }) },
        {
          type: 'radio',
          label: '点宠物时显示动作栏',
          title: '关掉后点宠物不再弹出日常、交互、工具等按钮，不挡视野；功能仍可从右键/长按宠物或托盘（手机通知栏「菜单」）打开',
          on: () => s.petBar,
          run: () => update('settings', { petBar: !s.petBar }),
        },
        { type: 'radio', label: '随机走动（默认关，贴边不走）', title: '站立闲着时，走动、问候、动画三者随机抽。贴边探头不走。', on: () => s.roam, run: () => update('settings', { roam: !s.roam }) },
        {
          type: 'radio',
          label: '开启宠物音效（贴边探头、点脸逗它）',
          title: '关掉只是宠物不出声：贴边探头的「嘿嘿嘿」、点脸逗它的语音等。企鹅岛社区的背景音乐不受影响，游戏窗口自己的音效也不受影响。',
          on: () => s.sound,
          run: () => {
            update('settings', { sound: !s.sound })
            applyPetSound()
          },
        },
        { type: 'radio', label: '开启高清画质', title: '高清托盘图标与窗口边框，新打开的窗口生效；高清界面素材重启后生效', on: () => s.hd, run: () => setHd(!s.hd) },
      ]
    },
  },
  {
    label: '存档',
    options: [
      { type: 'button', label: '导出存档', title: '把当前宠物保存成一个文件，可用于备份或换电脑', run: exportSave },
      { type: 'button', label: '导入存档（支持原版 config.json）', title: '用存档文件替换当前宠物，导入后自动重启', run: importSave },
    ],
  },
  {
    label: '工具',
    options: [
      { type: 'radio', label: '留意前台在用的软件（仅电脑，默认关）', title: '同一软件开太久，闲聊时可能会提起。不读窗口内容。', on: () => s.watchApp, run: toggleWatch },
    ],
  },
  {
    label: 'AI',
    get options() {
      return aiOptions()
    },
  },
  {
    label: '关于',
    options: [
      { type: 'see', label: '软件', value: `QQPet v${APP_VERSION}` },
      { type: 'button', label: '检查更新', title: '有新版本时打开 GitHub 下载页', run: () => void checkUpdate(true) },
      { type: 'radio', label: '每天自动检查更新', on: () => s.autoUpdate, run: () => update('settings', { autoUpdate: !s.autoUpdate }) },
      { type: 'see', label: '简介', value: description },
      { type: 'see', label: '作者', value: 'Ankio' },
      { type: 'see', label: '邮箱', value: 'ankio@ankio.net' },
      { type: 'see', label: '项目地址', value: 'https://github.com/AnkioTomas/qqpet' },
      { type: 'see', label: '声明', value: 'QQ 宠物相关素材版权归腾讯所有，本项目仅供学习交流，请勿用于商业用途' },
    ],
  },
]

function option(o: Option, redraw: () => void): HTMLElement {
  const act = (f: () => void) => (): void => {
    f()
    redraw()
  }
  let inner: HTMLElement
  if (o.type === 'radio') {
    const toggle = panelButton('setting-toggle', act(o.run), o.label)
    toggle.setAttribute('aria-pressed', String(o.on()))
    inner = div('childrenIn', toggle)
  } else if (o.type === 'slider') {
    const knob = div('sl_center_z')
    const value = o.value()
    knob.style.left = `${Math.min(100, Math.max(0, value * 100))}%`
    const down = panelButton('panel-icon-button', act(() => o.step(-0.1)), '−')
    const up = panelButton('panel-icon-button', act(() => o.step(0.1)), '+')
    down.setAttribute('aria-label', `降低${o.label}`)
    up.setAttribute('aria-label', `提高${o.label}`)
    const line = div(
      'sliderLine',
      down,
      div('sl_center f1 por', div('sl_thumb_track', knob)),
      up,
    )
    inner = div('childrenIn slider', div('setting-label', o.label, div('setting-value', o.display?.() ?? `${Math.round(value * 100)}%`)), line)
  } else if (o.type === 'button') {
    inner = div('childrenIn', panelButton('panel-button', o.run, o.label))
  } else if (o.type === 'input') {
    const input = typeable(Object.assign(document.createElement('input'), { className: 'textInput', value: o.value() }))
    input.setAttribute('aria-label', o.label)
    input.addEventListener(
      'change',
      act(() => o.set(input.value)),
    )
    inner = div('childrenIn fC', div('label', o.label), input)
  } else {
    inner = div('childrenIn fC', div('', `${o.label}：`), div('seeValue', o.value))
    if (o.run) inner.addEventListener('click', act(o.run))
  }
  const row = div('childrens', inner)
  row.title = o.title ?? ''
  return row
}

let close = (): void => {}

export function openSetup(): void {
  close()
  if (!draftModel) draftModel = s.aiModel
  let hardware: ReturnType<typeof hardwarePage> | undefined
  let tab = TABS[0].label
  const left = div('leftScroll fcC')
  const title = div('right_title')
  const list = div('children')
  const right = div('rightScroll fC', title, list)
  const draw = (): void => {
    const tabs = window.qqpet.hardware ? [...TABS, { label: '硬件管理', options: [] }] : TABS
    const current = tabs.find((t) => t.label === tab) ?? tabs[0]
    tab = current.label
    const pick = (label: string) => (): void => {
      tab = label
      list.scrollTop = 0
      draw()
    }
    left.replaceChildren(...tabs.map(t => {
      const button = panelButton('panel-tab', pick(t.label), t.label)
      button.setAttribute('aria-pressed', String(t === current))
      return button
    }))
    title.textContent = current.label
    if (tab === '硬件管理') {
      hardware ??= hardwarePage()
      list.replaceChildren(hardware.element)
      return
    }
    hardware?.close()
    hardware = undefined
    list.replaceChildren(...current.options.map((o) => option(o, draw)))
  }
  draw()
  redraw = draw
  const remove = openBox(div('ui-setup', div('setUp', left, right)), {
    title: '系统设置',
    onClose: () => { hardware?.close(); window.qqpet.setFocusable(false); close = () => {}; redraw = () => {} },
  })
  // The AI tab re-draws its option list (and its live input) while requests run; keep the
  // window a keyboard target for the whole panel so typing survives those re-draws.
  window.qqpet.setFocusable(true)
  close = remove
}
