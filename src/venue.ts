// Every arena is a 40 m square. The layouts below are shared by traction,
// damage, the computer drivers, sound, the overhead map and the renderer.
export const HALF = 20
export const GRID_RADIUS = 14.5
const hammerX = HALF - 1.45

export const venues = ['Steel Box', 'Garden Yard', 'Molten Foundry', 'Frost Dock', 'Neon Circuit', 'Scrap Canyon',
  'Orbital Relay', 'Tidal Mill'] as const
export type Venue = typeof venues[number]
export type Ground = 'water' | 'lava' | 'ice' | 'sand' | 'boost' | 'charge' | 'belt'
export const rectangular = (kind: Ground) => kind === 'boost' || kind === 'belt'

// Boost pads are rectangles with half extents rx/rz that push along their yaw.
export interface Zone { kind: Ground; x: number; z: number; rx: number; rz: number; yaw: number }
export interface Trap { kind: 'saw' | 'fire' | 'hammer'; x: number; z: number; offset: number }
// w is the half width or the drum radius, d the half depth and h the full height.
export interface Solid { shape: 'box' | 'drum'; x: number; z: number; w: number; d: number; h: number; yaw: number; bounce: number }
export interface Layout { slug: string; note: string; color: string; zones: Zone[]; traps: Trap[]; solids: Solid[] }

const zone = (kind: Ground, x: number, z: number, rx: number, rz = rx, yaw = 0): Zone => ({ kind, x, z, rx, rz, yaw })
const solid = (shape: Solid['shape'], x: number, z: number, w: number, d: number, h: number, yaw = 0, bounce = .2): Solid =>
  ({ shape, x, z, w, d, h, yaw, bounce })
// Quarter-turn copies keep every starting position equally far from cover.
function around<V>(radius: number, degrees: number, make: (x: number, z: number, yaw: number, i: number) => V) {
  return [0, 1, 2, 3].map(i => {
    const yaw = degrees * Math.PI / 180 + i * Math.PI / 2
    return make(radius * Math.sin(yaw), radius * Math.cos(yaw), yaw, i)
  })
}

export const layouts: Record<Venue, Layout> = {
  'Steel Box': {
    slug: 'steel', note: 'Floor saws, hammers and flame vents', color: '#ffb310', zones: [], solids: [],
    traps: [
      { kind: 'saw', x: -7.6, z: 2.6, offset: 0 }, { kind: 'saw', x: 7.6, z: -2.6, offset: 150 },
      { kind: 'saw', x: -2.9, z: -8, offset: 75 }, { kind: 'saw', x: 2.9, z: 8, offset: 225 },
      { kind: 'fire', x: -4.4, z: -4.4, offset: 60 }, { kind: 'fire', x: 4.4, z: 4.4, offset: 210 },
      { kind: 'hammer', x: -hammerX, z: -4.4, offset: 100 }, { kind: 'hammer', x: hammerX, z: 4.4, offset: 250 },
      ...around(16.6, 32, (x, z, _yaw, i) => ({ kind: 'saw' as const, x, z, offset: i * 75 })),
    ],
  },
  'Garden Yard': {
    slug: 'garden', note: 'Shallow pools drag and splash', color: '#5bd38a', traps: [], solids: [],
    zones: [
      zone('water', 6.4, 0, 2.9, 6.4), zone('water', -6.4, 0, 2.9, 6.4), zone('water', 0, 0, 4.6, 1.5),
      zone('water', 5, 10.2, 2.4, 1.2), zone('water', -5, -10.2, 2.4, 1.2),
      ...around(16.5, 22.5, (x, z) => zone('water', x, z, 2.3, 2.3)),
    ],
  },
  'Molten Foundry': {
    slug: 'foundry', note: 'Lava burns, crucibles give cover', color: '#ff6a1f',
    zones: [...around(6.5, 45, (x, z) => zone('lava', x, z, 1.75)), ...around(22.6, 45, (x, z) => zone('lava', x, z, 2.1))],
    solids: [8, 16].flatMap(r => around(r, 67.5, (x, z) => solid('drum', x, z, .78, .78, 1.7))),
    traps: around(8, 22.5, (x, z, _yaw, i) => ({ kind: 'fire', x, z, offset: i * 75 })),
  },
  'Frost Dock': {
    slug: 'frost', note: 'Black ice kills your grip', color: '#7fd8ff',
    zones: [zone('ice', 0, 0, 4.6, 3.4), ...around(11.8, 67.5, (x, z) => zone('ice', x, z, 3.25)),
      ...around(22, 45, (x, z) => zone('ice', x, z, 2.5))],
    solids: around(6.4, 22.5, (x, z, yaw) => solid('box', x, z, 1.05, .5, 1.15, yaw)),
    traps: [{ kind: 'hammer', x: -hammerX, z: 4.4, offset: 0 }, { kind: 'hammer', x: hammerX, z: -4.4, offset: 150 }],
  },
  'Neon Circuit': {
    slug: 'neon', note: 'Boost pads and live bumpers', color: '#d65bff', traps: [],
    zones: [...around(8, 67.5, (x, z, yaw) => zone('boost', x, z, .95, 1.6, yaw + Math.PI / 2)),
      ...around(22, 45, (x, z, yaw) => zone('boost', x, z, 1.3, 2.3, yaw))],
    solids: [6, 16].flatMap(r => around(r, r === 6 ? 45 : 22.5, (x, z) => solid('drum', x, z, .62, .62, .95, 0, 1.5))),
  },
  'Scrap Canyon': {
    slug: 'scrap', note: 'Deep sand and stacked containers', color: '#e9a55a',
    zones: around(11.6, 67.5, (x, z) => zone('sand', x, z, 3.5)),
    solids: [...around(6.7, 22.5, (x, z, yaw) => solid('box', x, z, 1.3, .58, 1.3, yaw + .5)),
      ...around(22.2, 45, (x, z) => solid('drum', x, z, .95, .95, 1.2))],
    traps: [{ kind: 'hammer', x: -hammerX, z: -4.4, offset: 60 }, { kind: 'hammer', x: hammerX, z: 4.4, offset: 210 }],
  },
  'Orbital Relay': {
    slug: 'orbital', note: 'Cyan pads triple power charging', color: '#45eaff', traps: [],
    zones: [...around(7.2, 45, (x, z) => zone('charge', x, z, 1.75)),
      ...around(16.5, 67.5, (x, z) => zone('charge', x, z, 1.95))],
    solids: around(8.4, 22.5, (x, z, yaw) => solid('box', x, z, 1.12, .46, 1.28, yaw)),
  },
  'Tidal Mill': {
    slug: 'tidal', note: 'Moving belts carry you sideways', color: '#42ecc2',
    zones: around(10, 0, (x, z, yaw) => zone('belt', x, z, 1.38, 5.6, yaw + Math.PI / 2)),
    solids: around(6.35, 45, (x, z) => solid('drum', x, z, .83, .83, 1.17, 0, .55)),
    traps: around(16.2, 22.5, (x, z, _yaw, i) => ({ kind: 'saw', x, z, offset: i * 75 })),
  },
}

export const isVenue = (value: unknown): value is Venue => venues.includes(value as Venue)

export function inside(p: Zone, x: number, z: number) {
  const dx = x - p.x, dz = z - p.z
  if (!rectangular(p.kind)) return (dx / p.rx) ** 2 + (dz / p.rz) ** 2 < 1
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  return Math.abs(dx * c - dz * s) < p.rx && Math.abs(dx * s + dz * c) < p.rz
}

export function ground(venue: Venue, x: number, z: number) {
  return layouts[venue].zones.find(p => inside(p, x, z))
}

export const pools = layouts['Garden Yard'].zones
export const wet = (x: number, z: number) => pools.some(p => inside(p, x, z))

// Horizontal distance from a point to the face of a solid, negative inside it.
export function clearance(s: Solid, x: number, z: number) {
  const dx = x - s.x, dz = z - s.z
  if (s.shape === 'drum') return Math.hypot(dx, dz) - s.w
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw)
  const u = Math.abs(dx * c - dz * n) - s.w, v = Math.abs(dx * n + dz * c) - s.d
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(0, Math.max(u, v))
}

const bearings = [0, Math.PI, -Math.PI / 2, Math.PI / 2, Math.PI / 4, -Math.PI * 3 / 4, -Math.PI / 4, Math.PI * 3 / 4]
// Drivers start on a circle facing the center. A duel starts closer together.
export function spawn(index: number, count: number) {
  const yaw = bearings[index % 8], radius = count === 2 ? 5.1 : GRID_RADIUS
  return { x: radius * Math.sin(yaw), z: radius * Math.cos(yaw), yaw }
}
