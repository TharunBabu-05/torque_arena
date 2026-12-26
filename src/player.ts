import type { BackendClient, AuthUser } from '@aws-amplifygen3/backend-client-js'
import { addFight, emptyCareer, readCareer, type Career, type Fight } from './career'
import { garageData, onSave, useAccount, type GarageData } from './profile'

const url = import.meta.env.VITE_BACKEND_URL
const key = import.meta.env.VITE_PUBLISHABLE_KEY
const guestKey = 'torque-career'
const queueKey = (id: string) => 'torque-pending-' + id
type Pending = { garage?: GarageData; fights: Fight[] }
function read<T>(key: string): T | undefined {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined } catch { return }
}
function guestCareer() {
  const data = read<Career>(guestKey) ?? emptyCareer()
  return readCareer([{ ...data.computer, category: 'computer' }, { ...data.friends, category: 'friends' }], data.recent)
}
function check<T extends { error: unknown }>(response: T) {
  if (response.error) throw response.error
  return response
}

// A tab keeps one active driver. Every write includes that driver's ID so a
// sign-in elsewhere can never silently move a pending match to a new owner.
export class Player {
  readonly cloud = !!url && !!key
  client?: BackendClient
  user?: AuthUser
  career = guestCareer()
  status = ''
  update = () => {}
  private pending: Pending = { fights: [] }
  private last = ''
  private timer = 0
  private writing?: Promise<void>
  private generation = 0

  constructor() {
    onSave(() => {
      const data = garageData()
      if (this.user && this.last !== JSON.stringify(data)) {
        this.last = JSON.stringify(data)
        this.pending.garage = data
        this.queue()
      }
      this.update()
    })
    window.addEventListener('online', () => void this.flush())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.flush()
    })
  }

  async restore() {
    if (!this.cloud) return
    const generation = ++this.generation
    try {
      const { createClient } = await import('@aws-amplifygen3/backend-client-js')
      this.client ??= createClient(url, key)
      const session = check(await this.client.auth.getSession()).data.session
      if (generation !== this.generation) return
      if (session) await this.activate(session.user)
    } catch {
      if (generation === this.generation) this.status = 'Cloud unavailable. Playing as guest.'
    }
  }

  async start() {
    if (!this.cloud) return
    let timer = 0
    // Never let a slow network keep someone on the loading screen.
    await Promise.race([this.restore(), new Promise<void>(resolve => {
      timer = window.setTimeout(() => {
        this.generation++
        this.status = 'Cloud timed out. Playing as guest.'
        resolve()
      }, 7000)
    })])
    window.clearTimeout(timer)
  }

  async activate(user: AuthUser) {
    const generation = this.generation
    const id = user.id
    const [row, career] = await Promise.all([
      this.client!.from('garages').select('driver,model,looks').eq('owner_id', id).maybeSingle(),
      this.history(id),
    ])
    if (generation !== this.generation) return
    const existing = check(row).data
    const cached = read<Pending>(queueKey(id))
    this.pending = cached && Array.isArray(cached.fights) ? cached : { fights: [] }
    this.user = user
    this.career = career
    this.status = ''
    useAccount(this.pending.garage ?? (existing
      ? { name: existing.driver, model: existing.model, looks: existing.looks }
      : { name: user.name || 'Driver', model: 'Chopper', looks: {} }))
    this.last = JSON.stringify(garageData())
    if (!existing) this.pending.garage = garageData()
    if (this.pending.garage || this.pending.fights.length) this.queue(0)
    this.update()
  }

  private async history(id: string) {
    const [records, fights] = await Promise.all([
      this.client!.from('records').select('category,played,wins,draws,knockouts').eq('owner_id', id),
      this.client!.from('fights').select('id,played_at,category,outcome,model,arena,mode,knockouts')
        .eq('owner_id', id).order('played_at', { ascending: false }).limit(6),
    ])
    return readCareer(check(records).data ?? [], check(fights).data ?? [])
  }

  record(fight: Fight) {
    addFight(this.career, fight)
    if (this.user) {
      this.pending.fights.push(fight)
      this.queue(0)
    } else {
      try { localStorage.setItem(guestKey, JSON.stringify(this.career)) }
      catch { this.status = 'Storage blocked. This session only.' }
    }
    this.update()
  }

  private persist() {
    const key = queueKey(this.user!.id)
    try {
      if (this.pending.garage || this.pending.fights.length) localStorage.setItem(key, JSON.stringify(this.pending))
      else localStorage.removeItem(key)
    } catch { /* Keep the in-memory queue until the next successful write. */ }
  }

  private queue(delay = 400) {
    this.persist()
    this.status = 'Saving…'
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush(), delay)
  }

  async flush(refresh = false) {
    if (!this.user) return
    window.clearTimeout(this.timer)
    if (this.writing) await this.writing
    if (this.writing || !this.user) return
    if (!refresh && !this.pending.garage && !this.pending.fights.length) return
    this.writing = this.send(this.user.id, refresh).catch(() => {
      this.status = 'Sync paused. Retry or sign in again.'
    }).finally(() => {
      this.writing = undefined
      this.update()
    })
    await this.writing
  }

  private async send(owner_id: string, refresh: boolean) {
    const db = this.client!
    const pending = this.pending
    while (pending.garage || pending.fights.length) {
      const data = pending.garage
      if (data) {
        check(await db.from('garages').upsert({ owner_id, driver: data.name, model: data.model, looks: data.looks },
          { onConflict: 'owner_id' }))
        if (pending.garage === data) delete pending.garage
      }
      const fights = pending.fights.slice()
      if (fights.length) {
        check(await db.from('fights').upsert(fights.map(f => ({ ...f, owner_id })),
          { onConflict: 'owner_id,id', ignoreDuplicates: true }))
        pending.fights.splice(0, fights.length)
        refresh = true
      }
      this.persist()
    }
    if (refresh) {
      const career = await this.history(owner_id)
      if (!pending.fights.length) this.career = career
    }
    this.status = ''
  }

  async sync() {
    if (!this.user) return
    await this.flush()
    if (this.pending.garage || this.pending.fights.length) return
    const user = check(await this.client!.auth.getSession()).data.session?.user
    if (!user || user.id !== this.user.id) throw new Error('Session changed. Reload to choose a driver.')
    await this.activate(user)
  }

  async signOut() {
    await this.flush()
    check(await this.client!.auth.signOut())
    window.clearTimeout(this.timer)
    this.generation++
    this.status = ''
    this.user = undefined
    this.pending = { fights: [] }
    useAccount()
    this.career = guestCareer()
    this.update()
  }
}
