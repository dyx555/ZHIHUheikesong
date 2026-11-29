import type { HardwareRequest, HardwareStatus } from './hardware'

export type Space = 'desktop' | 'home' | 'travel'
type Local = Exclude<Space, 'travel'>
type Reason = 'user' | 'activity' | 'travel' | 'recovery'
interface ActivitySpace { allowed: Local[]; preferred?: Local }
const either = (preferred?: Local): ActivitySpace => ({allowed: ['desktop', 'home'], preferred})
export const spacePolicy = {
  probability: 0.7,
  cooldownMs: 5 * 60000,
  dwellMs: {desktop: 5 * 60000, home: 10 * 60000},
  userPriorityMs: 20 * 60000,
  activities: {
    idle: either(), rest: either('home'), sleep: either('home'), garden: either('home'),
    study: either('desktop'), work: either('desktop'),
    read: either(), paint: either(), walk: either(), explore: either(), play: either(),
  } as Record<string, ActivitySpace>,
}
interface Ports {
  hardware(request: HardwareRequest): Promise<HardwareStatus>
  render(visible: boolean, animate: boolean): Promise<void>
  commit(from: Space, to: Space, tx: string, reason: Reason): Promise<void>
  traveling(): boolean
  now(): number
}
export class SpaceManager {
  space: Space
  pending = false
  settled = false
  private ports: Ports
  private session = ''
  private renewed = 0
  private entered: number
  private priorityUntil = 0
  private considered = ''
  private operation?: Promise<void>
  private queued = false
  constructor(space: Space, ports: Ports) {
    this.space = space
    this.ports = ports
    this.entered = ports.now()
  }

  async move(to: Space, reason: Reason) {
    if (reason === 'user') this.priorityUntil = this.ports.now() + spacePolicy.userPriorityMs
    if (this.operation) {
      if (reason !== 'user' || this.queued) throw Error('正在切换空间')
      this.queued = true
      try { await this.operation.catch(() => {}) } finally { this.queued = false }
    }
    if ((this.ports.traveling() || (reason === 'user' && this.space === 'travel')) && to !== 'travel') throw Error('苔苔正在旅行，请在旅行面板查看行程')
    if (this.settled && to === this.space && to !== 'home') return
    const run = this.transfer(to, reason)
    this.operation = run
    this.pending = true
    try { await run } finally { this.operation = undefined; this.pending = false }
  }

  private async transfer(to: Space, reason: Reason) {
    const p = this.ports
    const hw = await p.hardware({action: 'status'})
    const tx = crypto.randomUUID()
    const command = (action: 'prepare'|'grant'|'revoke') => p.hardware({action, tx, session: hw.session})
    if (to === 'home' && !hw.connected) throw Error('小屋未连接')
    const from = this.space
    const renewing = this.settled && from === 'home' && to === 'home' && this.session === hw.session
    try {
      if (to === 'home') {
        await command('prepare')
        if (!renewing) await p.render(false, this.settled && from === 'desktop')
        await command('grant')
        this.session = hw.session
        this.renewed = p.now()
      } else {
        if (to === 'travel') await p.render(false, from === 'desktop' && this.settled)
        if (hw.connected) await command('revoke')
        else if (!hw.safeDesktop) throw Error('等待小屋确认黑屏或租约安全到期')
        if (to === 'desktop') await p.render(true, from !== 'desktop')
        this.session = ''
      }
      if (from !== to) {
        await p.commit(from, to, tx, reason)
        this.entered = p.now()
      }
      this.space = to
      this.settled = true
    } catch (error) {
      this.settled = false
      await p.render(false, false)
      throw error
    }
  }

  async tick(kind: string, activityId: string) {
    if (this.pending || this.queued) return
    const now = this.ports.now()
    if (this.ports.traveling()) return this.move('travel','recovery')
    if (!this.settled || this.space === 'travel' || this.space === 'home') {
      const hw = await this.ports.hardware({action:'status'})
      if (this.pending || this.queued) return
      if (this.space === 'travel') return this.move(hw.connected ? 'home' : 'desktop','travel')
      if (!this.settled || (this.space === 'home' && !hw.connected))
        return this.move(this.space === 'home' && hw.connected ? 'home' : 'desktop','recovery')
      if (this.space === 'home' && (hw.session !== this.session || now - this.renewed >= 4000))
        await this.move('home','recovery')
    }
    if (this.pending || now < this.priorityUntil ||
        now - this.entered < Math.max(spacePolicy.cooldownMs, spacePolicy.dwellMs[this.space]) || this.considered === activityId) return
    const rule = spacePolicy.activities[kind]
    if (!rule?.allowed.length) return
    this.considered = activityId
    const target = rule.preferred && rule.allowed.includes(rule.preferred) ? rule.preferred : rule.allowed[0]
    if (!rule.allowed.includes(this.space) || (rule.preferred && Math.random() < spacePolicy.probability)) {
      if (target !== this.space) await this.move(target, 'activity')
    }
  }
}
