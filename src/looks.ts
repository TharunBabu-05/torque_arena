// Player customization. Only small indices are stored and sent to other
// drivers, so a room can never inject a style, image or physics value.
export const teamPaint = 0
export const paints = [
  ['Seat color', ''], ['Torque gold', '#ffb310'], ['Race red', '#e3202f'], ['Volt blue', '#1b86ff'], ['Mint', '#3fe0a0'],
  ['Violet', '#8a4bff'], ['Hot pink', '#ff3f9e'], ['Tangerine', '#ff6b14'], ['Lime', '#a7e825'], ['Arctic', '#e8f1f8'],
  ['Gunmetal', '#4a5563'], ['Midnight', '#171c2b'], ['Copper', '#b5653a'],
] as const
export const trims = [['Graphite', '#111823'], ['White', '#f4f6fa'], ['Gold', '#ffbe32'], ['Red', '#d91f2e'], ['Cyan', '#2fd0ff'], ['Lime', '#b4f03a']] as const
export const patterns = ['Racing stripe', 'Chevrons', 'Flames', 'Camo', 'Checker', 'Circuit', 'Tiger', 'Clean'] as const
export const finishes = ['Metallic', 'Gloss', 'Satin', 'Chrome'] as const
export const glows = [['Seat color', ''], ['Off', '#000000'], ['Ice', '#8fe6ff'], ['Ember', '#ff6a1f'], ['Toxic', '#8cff3d'], ['Ultraviolet', '#a45bff']] as const
export const kits = [
  { name: 'Balanced', note: 'Stock ratings', speed: 1, taken: 1, power: 1 },
  { name: 'Sprinter', note: '+10% speed, takes 14% more damage', speed: 1.1, taken: 1.14, power: .97 },
  { name: 'Tank', note: '18% less damage taken, −9% speed', speed: .91, taken: .82, power: .97 },
  { name: 'Bruiser', note: '+16% weapon energy, −5% speed', speed: .95, taken: 1.05, power: 1.16 },
] as const

export interface Look { paint: number; trim: number; pattern: number; finish: number; glow: number; number: number; kit: number }
const limits: Record<keyof Look, number> = {
  paint: paints.length, trim: trims.length, pattern: patterns.length, finish: finishes.length,
  glow: glows.length, number: 100, kit: kits.length,
}
export const lookKeys = Object.keys(limits) as (keyof Look)[]
export const stock = (slot = 0): Look => ({ paint: 0, trim: 0, pattern: 0, finish: 0, glow: 0, number: slot + 1, kit: 0 })

export function validLook(v: unknown): v is Look {
  if (!v || typeof v !== 'object') return false
  return lookKeys.every(key => {
    const n = (v as Look)[key]
    return Number.isInteger(n) && n >= 0 && n < limits[key]
  })
}
// Drop unknown fields before keeping something received from the network.
export const cleanLook = (v: Look) => Object.fromEntries(lookKeys.map(key => [key, v[key]])) as unknown as Look

export function randomLook(slot = 0): Look {
  const pick = (key: keyof Look, from = 0) => from + Math.floor(Math.random() * (limits[key] - from))
  return { paint: pick('paint', 1), trim: pick('trim'), pattern: pick('pattern'), finish: pick('finish'), glow: pick('glow'),
    number: pick('number'), kit: slot ? pick('kit') : 0 }
}

// One color identifies each seat on the HUD, the map and the name tags.
export const colors = ['#ffb310', '#ef2436', '#20c6ff', '#53e181', '#b67cff', '#ff82c8', '#ff7a1a', '#e9f2fa']
export const teams = [{ name: 'Gold', color: '#ffb310' }, { name: 'Blue', color: '#2aa3ff' }]
export const seatColor = (seat: number, team = -1) => team >= 0 ? teams[team].color : colors[seat % colors.length]
export const paintOf = (look: Look, seat: string) => paints[look.paint][1] || seat
export const glowOf = (look: Look, seat: string) => look.glow === 1 ? '' : glows[look.glow][1] || seat
