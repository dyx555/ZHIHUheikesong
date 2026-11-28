import { character } from './character/catalog'
import { advanceLife, life, lifeEvents, saveLife } from './pet/life'
import { kinds, personalities, routines, type Kind, type Trait } from './pet/life-engine'
import { travel, syncTrip } from './pet/jobs'
import { machine } from './pet/pet'
import { save, update } from './pet/store'
import { readDiary, settleWriting } from './pet/writing'
import { localDay } from './pet/memory'
import { readMails } from './pet/mail'

const panel = document.createElement('details')
panel.dataset.hit = ''
panel.open = true
panel.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;background:white;color:#222;padding:10px;width:min(420px,90vw);max-height:70vh;overflow:auto;pointer-events:auto;font:14px sans-serif'
const heading = document.createElement('summary')
heading.textContent = '开发调试 · 独立测试存档'
panel.append(heading)
document.body.append(panel)
const log = document.createElement('pre')
log.style.cssText = 'white-space:pre-wrap;user-select:text'
async function refresh() {
  const state = life().state
  const now = Date.now()
  log.textContent = JSON.stringify({time:new Date(now).toLocaleString(), metrics:await window.taitaiDebug!(),
    state, traits:personalities[state.profile].profile.traits, interests:personalities[state.profile].profile.interests, events:lifeEvents(now-3*86400000,now).slice(-12), mail:Object.values(readMails()).slice(-1),
    diary:readDiary(localDay(now-86400000))},null,2)
}
function button(label:string, run:()=>unknown) {
  const b = document.createElement('button')
  b.textContent = label
  b.onclick = async () => {
    try { await run(); await refresh() } catch (error) { log.textContent = String(error) }
  }
  panel.append(b)
}
function select(labels:string[]) {
  const el = document.createElement('select')
  for (const label of labels) el.add(new Option(label,label))
  panel.append(el)
  return el
}
function advance(minutes:number) {
  const offset = Number(save.saveJsonData.debugOffset || 0) + minutes*60000
  update('saveJsonData',{debugOffset:String(offset)})
  syncTrip(Date.now())
  advanceLife()
  settleWriting(Date.now())
}
let fastClock: number | undefined
button('开始加速（每秒推进1分钟）',()=>{
  fastClock ??= window.setInterval(()=>{ advance(1); void refresh() },1000)
})
button('停止加速',()=>{clearInterval(fastClock); fastClock=undefined})
addEventListener('pagehide',()=>clearInterval(fastClock),{once:true})
button('+10分钟',()=>advance(10))
button('+1天 / 离线恢复',()=>advance(1440))
const activity = select(kinds)
button('切换活动',()=>{
  if (life().state.phase === 'traveling') throw Error('请先结束旅行')
  const kind = activity.value as Kind
  life().state.current = {kind,start:Date.now(),end:Date.now()+routines[kind].minutes[0]*60000}
  saveLife()
  machine.play({a:'normal',animation:character.activities[kind]})
})
const animation = select(Object.keys(character.animations))
button('预览动作',()=>machine.play({a:'normal',animation:animation.value}))
const personality = select(personalities.map(p=>p.name))
button('应用人格',()=>{life().state.profile=personality.selectedIndex; saveLife()})
const trait = select(Object.keys(personalities[0].profile.traits))
const strength = document.createElement('input')
strength.type='range'
strength.min='0'
strength.max='100'
strength.setAttribute('aria-label','人格参数值')
panel.append(strength)
button('应用人格参数',()=>{
  personalities[life().state.profile].profile.traits[trait.value as Trait]=strength.valueAsNumber
})
button('切换所选活动兴趣',()=>{
  const interests=personalities[life().state.profile].profile.interests
  const kind=activity.value as Kind
  if (interests.includes(kind)) interests.splice(interests.indexOf(kind),1)
  else interests.push(kind)
})
button('旅行意愿',()=>{life().requestWish(Date.now());saveLife()})
button('确认出发',()=>travel())
button('结束旅行',()=>{if(life().state.phase==='traveling') advance(60)})
button('结算书信日记',()=>settleWriting(Date.now()))
button('模拟服务断网',()=>window.taitaiDebug!(true))
button('恢复网络',()=>window.taitaiDebug!(false))
button('刷新状态',()=>{})
panel.append(log)
void refresh()
