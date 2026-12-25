import { roster, type Drive, type Entry, type Model } from '../robot.ts'
import { validLook, type Look } from '../looks.ts'
import { MAX_DRIVERS } from '../rules.ts'

export interface Seat {
  name: string; model: Model; look: Look; ready: boolean; team: number
  wins: number; ping: number; waiting: boolean; away: boolean
}
export interface Profile { name: string; model: Model; look: Look }

// Strip control and direction-override characters. Names and messages are
// only ever inserted as text, never as markup.
export function tidy(value: unknown, length: number) {
  return typeof value !== 'string' ? '' :
    value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, length)
}
export const flag = (v: unknown) => typeof v === 'boolean'
export function validDrive(d: Drive) {
  return !!d && Number.isFinite(d.turn) && Math.abs(d.turn) <= 1 && Number.isFinite(d.throttle) &&
    Math.abs(d.throttle) <= 1 && flag(d.brake) && flag(d.weapon) && flag(d.right) && flag(d.power)
}
export function validProfile(p: Profile) { return !!p && roster.includes(p.model) && validLook(p.look) }
export function validLineup(lineup: Entry[]) {
  return Array.isArray(lineup) && lineup.length >= 2 && lineup.length <= MAX_DRIVERS && lineup.every(e =>
    e && roster.includes(e.model) && validLook(e.look) && (e.team === 0 || e.team === 1) && flag(e.cpu) && typeof e.name === 'string')
}
export function validSeats(seats: Seat[]) {
  return Array.isArray(seats) && seats.length > 0 && seats.length <= MAX_DRIVERS && seats.every(s =>
    s && roster.includes(s.model) && validLook(s.look) && flag(s.ready) && flag(s.waiting) && flag(s.away) &&
    (s.team === 0 || s.team === 1) && Number.isFinite(s.wins) && Number.isFinite(s.ping) && typeof s.name === 'string')
}
