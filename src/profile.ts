import { isVenue, type Venue } from './venue'
import { roster, type Entry, type Model } from './robot'
import { randomLook, stock, validLook, type Look } from './looks'
import { defaults, validRules, type Rules } from './rules'

// Everything the player chooses, kept in this browser only.
interface Saved {
  name: string; model: Model; rival: Model; venue: Venue
  looks: Partial<Record<Model, Look>>; rules: Rules
  camera: { sensitivity: number; invert: boolean; center: boolean; drag: boolean }
}
const key = 'torque-profile'
export const profile: Saved = {
  name: 'Driver ' + (10 + Math.floor(Math.random() * 90)), model: 'Chopper', rival: 'Roller', venue: 'Steel Box',
  looks: {}, rules: { ...defaults, cpus: 1 }, camera: { sensitivity: 50, invert: false, center: true, drag: false },
}
try {
  const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Saved>
  const venue = saved.venue ?? localStorage.getItem('torque-venue')
  if (typeof saved.name === 'string' && saved.name.trim()) profile.name = saved.name.slice(0, 14)
  if (roster.includes(saved.model!)) profile.model = saved.model!
  if (roster.includes(saved.rival!)) profile.rival = saved.rival!
  if (isVenue(venue)) profile.venue = venue
  if (validRules(saved.rules) && saved.rules.cpus > 0) profile.rules = saved.rules
  for (const model of roster) {
    const look = saved.looks?.[model]
    if (validLook(look)) profile.looks[model] = look
  }
  const { sensitivity, invert, center, drag } = saved.camera ?? {}
  if (Number.isFinite(sensitivity)) profile.camera.sensitivity = Math.max(5, Math.min(100, sensitivity!))
  Object.assign(profile.camera, { invert: invert === true, center: center !== false, drag: drag === true })
} catch { /* Private browsing or damaged data: keep the defaults. */ }

export function save() {
  try { localStorage.setItem(key, JSON.stringify(profile)) } catch { /* This session only */ }
}

export const lookOf = (model: Model): Look => profile.looks[model] ?? stock()
export const mine = (): Entry => ({ model: profile.model, look: lookOf(profile.model), name: profile.name, team: -1 })

// Computer drivers keep one paint job per robot until the page reloads.
const crews = new Map<string, Look>()
const names = ['Rusty', 'Gizmo', 'Sprocket', 'Diesel', 'Bolts', 'Ratchet', 'Piston']
export function cpu(model: Model, seat: number): Entry {
  const id = model + seat
  if (!crews.has(id)) crews.set(id, { ...randomLook(), paint: 0, glow: 0, kit: 0 })
  return { model, look: crews.get(id)!, name: names[(seat - 1) % names.length], team: -1, cpu: true }
}

// The solo lineup: the chosen rival first, then a mix of the other robots.
export function field(): Entry[] {
  const { rules, rival, model } = profile
  const rest = roster.filter(m => m !== rival && m !== model).sort(() => Math.random() - .5)
  const crew = Array.from({ length: Math.max(1, rules.cpus) }, (_, i) => cpu(i ? rest[(i - 1) % rest.length] : rival, i + 1))
  return [mine(), ...crew].map((entry, i) => ({ ...entry, team: rules.mode === 'teams' ? i % 2 : -1 }))
}
