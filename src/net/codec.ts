import { moments, reasons } from '../combat.ts'
import type { Frame } from './state.ts'

// State travels as fixed-point binary. Eight robots take about 700 bytes
// instead of the 5 KB their JSON needs, twenty times a second for each guest.
export const FRAME = 7
const parts = ['weapon', 'wheel', 'armor'] as const
const flags = ['enabled', 'out', 'left'] as const
const decoder = new TextDecoder(), encoder = new TextEncoder()

class Writer {
  private view = new DataView(new ArrayBuffer(16384))
  private at = 0
  private room(n: number) {
    if (this.at + n <= this.view.byteLength) return
    const next = new Uint8Array(Math.max(this.view.byteLength * 2, this.at + n))
    next.set(new Uint8Array(this.view.buffer))
    this.view = new DataView(next.buffer)
  }
  u8(v: number) { this.room(1); this.view.setUint8(this.at++, Math.max(0, Math.min(255, Math.round(v)))) }
  u16(v: number) { this.room(2); this.view.setUint16(this.at, Math.max(0, Math.min(65535, Math.round(v)))); this.at += 2 }
  i16(v: number) { this.room(2); this.view.setInt16(this.at, Math.max(-32767, Math.min(32767, Math.round(v)))); this.at += 2 }
  u32(v: number) { this.room(4); this.view.setUint32(this.at, v); this.at += 4 }
  f32(v: number) { this.room(4); this.view.setFloat32(this.at, v); this.at += 4 }
  pose(p: number[]) { for (let i = 0; i < 7; i++) this.i16(p[i] * (i < 3 ? 1500 : 32000)) }
  text(value: string) {
    const bytes = encoder.encode(value)
    this.u16(bytes.length)
    this.room(bytes.length)
    new Uint8Array(this.view.buffer).set(bytes, this.at)
    this.at += bytes.length
  }
  done() { return this.view.buffer.slice(0, this.at) as ArrayBuffer }
}

class Reader {
  private view: DataView
  private at = 0
  constructor(data: ArrayBuffer) { this.view = new DataView(data) }
  u8() { return this.view.getUint8(this.at++) }
  u16() { this.at += 2; return this.view.getUint16(this.at - 2) }
  i16() { this.at += 2; return this.view.getInt16(this.at - 2) }
  u32() { this.at += 4; return this.view.getUint32(this.at - 4) }
  f32() { this.at += 4; return this.view.getFloat32(this.at - 4) }
  pose() { return Array.from({ length: 7 }, (_, i) => this.i16() / (i < 3 ? 1500 : 32000)) }
  many<V>(count: number, read: () => V) { return Array.from({ length: count }, read) }
  text() {
    const size = this.u16()
    this.at += size
    return decoder.decode(new Uint8Array(this.view.buffer, this.at - size, size))
  }
}

export function encode(f: Frame, ack: number, countdown: number) {
  const w = new Writer()
  w.u8(FRAME)
  w.u32(ack)
  w.u16(countdown)
  w.u16(f.tick)
  w.u8(f.bots.length)
  for (const b of f.bots) {
    w.pose(b.pose)
    for (const v of b.velocity) w.i16(v * 400)
    // Hull and part health round up, so a surviving part never reads as lost.
    for (const v of [b.hull, b.weapon, ...b.armor]) w.u16(Math.ceil(v * 100))
    w.u8(b.tires.length)
    for (const v of b.tires) w.u16(Math.ceil(v * 100))
    for (const v of b.spin) w.f32(v)
    w.f32(b.angle)
    w.u16(b.omega * 100)
    w.i16(b.steer * 32000)
    w.u8(flags.reduce((sum, key, i) => sum + (b[key] ? 1 << i : 0), 0))
    w.u8(b.arm); w.u8(b.cool); w.u8(b.grounded); w.u8(b.jam); w.u8(b.grip); w.u8(b.held + 1); w.u8(b.life); w.u8(b.respawn)
    w.u16(b.ko); w.u16(b.active); w.u16(Math.floor(b.power * 100)); w.u16(b.hits); w.u16(b.kos); w.u16(b.falls)
    w.u16(b.hill * 100); w.f32(b.damage)
  }
  w.u16(f.impacts.length)
  for (const h of f.impacts) {
    w.u16(h.tick); w.u8(h.id * 2 + Number(h.kind === 'fire')); w.u16(h.amount * 100)
    for (const v of h.local) w.i16(v * 4000)
  }
  w.u8(f.moments.length)
  for (const m of f.moments) { w.u16(m.tick); w.u8(moments.indexOf(m.kind)); w.u8(m.id); w.u8(m.other + 1) }
  w.u8(f.fragments.length)
  for (const p of f.fragments) { w.u16(p.serial); w.u8(p.id); w.u8(parts.indexOf(p.part) * 8 + p.index); w.pose(p.pose) }
  w.u8(f.result ? 1 : 0)
  if (f.result) w.text(JSON.stringify(f.result))
  return w.done()
}

// Returns undefined for truncated or malformed data. The caller still runs
// the frame through validFrame before it touches the simulation.
export function decode(data: ArrayBuffer): { frame: Frame; ack: number; countdown: number } | undefined {
  try {
    const r = new Reader(data)
    if (r.u8() !== FRAME) return
    const ack = r.u32(), countdown = r.u16(), tick = r.u16()
    const bots = r.many(r.u8(), () => {
      const pose = r.pose(), velocity = r.many(6, () => r.i16() / 400)
      const [hull, weapon, left, right] = r.many(4, () => r.u16() / 100)
      const wheels = r.u8()
      const tires = r.many(wheels, () => r.u16() / 100), spin = r.many(wheels, () => r.f32())
      const angle = r.f32(), omega = r.u16() / 100, steer = r.i16() / 32000, flag = r.u8()
      const [arm, cool, grounded, jam, grip, held, life, respawn] = r.many(8, () => r.u8())
      const [ko, active, power, hits, kos, falls, hill] = r.many(7, () => r.u16())
      return { pose, velocity, hull, weapon, armor: [left, right], tires, spin, angle, omega, steer,
        enabled: !!(flag & 1), out: !!(flag & 2), left: !!(flag & 4), arm, cool, grounded, jam, grip, held: held - 1, life, respawn,
        ko, active, power: power / 100, hits, kos, falls, hill: hill / 100, damage: r.f32() }
    })
    const impacts = r.many(r.u16(), () => {
      const at = r.u16(), who = r.u8(), amount = r.u16() / 100
      return { tick: at, id: who >> 1, kind: who & 1 ? 'fire' as const : 'metal' as const, amount, local: r.many(3, () => r.i16() / 4000) as [number, number, number] }
    })
    const notes = r.many(r.u8(), () => ({ tick: r.u16(), kind: moments[r.u8()], id: r.u8(), other: r.u8() - 1 }))
    const fragments = r.many(r.u8(), () => {
      const serial = r.u16(), id = r.u8(), part = r.u8()
      return { serial, id, part: parts[part >> 3], index: part & 7, pose: r.pose() }
    })
    const result = r.u8() ? JSON.parse(r.text()) as Frame['result'] : null
    if (result && !reasons.includes(result.reason)) return
    return { ack, countdown, frame: { tick, bots, impacts, moments: notes, fragments, result } }
  } catch { return }
}
