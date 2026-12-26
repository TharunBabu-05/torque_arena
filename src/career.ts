import type { Combat } from './combat'
import type { Model } from './robot'
import type { Mode } from './rules'
import type { Venue } from './venue'

export type Category = 'computer' | 'friends'
export type Fight = {
  id: string; played_at: string; category: Category; outcome: 'win' | 'loss' | 'draw'
  model: Model; arena: Venue; mode: Mode; knockouts: number
}
export type Totals = { played: number; wins: number; draws: number; knockouts: number }
const zero = (): Totals => ({ played: 0, wins: 0, draws: 0, knockouts: 0 })
export const emptyCareer = () => ({ computer: zero(), friends: zero(), recent: [] as Fight[] })
export type Career = ReturnType<typeof emptyCareer>

export function overall(career: Career) {
  const total = zero()
  for (const key of Object.keys(total) as (keyof Totals)[]) total[key] = career.computer[key] + career.friends[key]
  return total
}

// The original seats determine the category, even after a forfeit.
// Keep the same ID through retries, including a refresh during a write.
export function completed(combat: Combat, index: number): Fight | undefined {
  const { robots, result, venue, rules } = combat
  const bot = robots[index]
  if (!result || !bot || bot.cpu || bot.left) return
  const chars = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('')
  return {
    id: crypto.randomUUID?.() ?? chars.replace(/(.{8})(.{4}).(.{3}).(.{3})(.{12})/, '$1-$2-4$3-8$4-$5'),
    played_at: new Date().toISOString(),
    category: robots.filter(b => !b.cpu).length > 1 ? 'friends' : 'computer',
    outcome: !result.winners.length ? 'draw' : result.winners.includes(index) ? 'win' : 'loss',
    arena: venue, mode: rules.mode, model: bot.model, knockouts: bot.kos,
  }
}

export function addFight(career: Career, fight: Fight) {
  if (career.recent.some(f => f.id === fight.id)) return
  const totals = career[fight.category]
  totals.played++
  totals.knockouts += fight.knockouts
  if (fight.outcome === 'win') totals.wins++
  if (fight.outcome === 'draw') totals.draws++
  career.recent.unshift(fight)
  career.recent.length = Math.min(career.recent.length, 6)
}

export function readCareer(rows: (Totals & { category: Category })[], recent: Fight[]) {
  const data = emptyCareer()
  for (const row of rows) {
    if (row.category !== 'friends' && row.category !== 'computer') continue
    const { wins, played, draws, knockouts } = row
    if ([wins, played, draws, knockouts].every(n => Number.isSafeInteger(n) && n >= 0))
      data[row.category] = { wins, played, draws, knockouts }
  }
  if (Array.isArray(recent)) data.recent = recent.filter(f => f && typeof f.id === 'string').slice(0, 6)
  return data
}
