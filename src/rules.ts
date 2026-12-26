// Match settings. The host edits these for a room and they are also used for
// solo fights. Validation happens on receipt, never in the simulation.
export const MAX_DRIVERS = 8
export const modes = ['knockout', 'teams', 'deathmatch', 'hill', 'moving'] as const
export type Mode = typeof modes[number]
export const modeInfo: Record<Mode, { name: string; note: string }> = {
  knockout: { name: 'Last bot standing', note: 'One life each. Judges decide if time runs out.' },
  teams: { name: 'Team battle', note: 'Gold against blue. The last team with a working robot wins.' },
  deathmatch: { name: 'Deathmatch', note: 'Knocked-out robots return after four seconds. Most knockouts wins.' },
  hill: { name: 'King of the hill', note: 'Stay in the center circle to score. Sharing it splits the points.' },
  moving: { name: 'Moving hill', note: 'Chase the ring. Every 15 seconds it moves to the next marked spot. Share it and split the points.' },
}
export const choices = {
  mode: modes, minutes: [1, 2, 3, 5, 8, 10], goal: [0, 1, 2], damage: [.5, .75, 1, 1.5, 2], charge: [0, .5, 1, 2],
  traps: [true, false], tuning: [true, false], friendly: [true, false], cpus: [0, 1, 2, 3, 4, 5, 6, 7], skill: [0, 1, 2],
} as const
export interface Rules {
  mode: Mode; minutes: number; goal: number; damage: number; charge: number
  traps: boolean; tuning: boolean; friendly: boolean; cpus: number; skill: number
}
export const defaults: Rules = {
  mode: 'knockout', minutes: 3, goal: 1, damage: 1, charge: 1, traps: true, tuning: true, friendly: false, cpus: 0, skill: 1,
}
export const goals = { deathmatch: [5, 10, 20], hill: [30, 60, 120] }
export const isHill = (mode: Mode) => mode === 'hill' || mode === 'moving'
export const respawns = (mode: Mode) => mode === 'deathmatch' || isHill(mode)
export const HILL_PERIOD = 15 * 60
// Expressed in simulation ticks so every client and replay sees the same ring.
const route = [
  { x: 0, z: 0, name: 'Center' }, { x: 0, z: -7, name: 'North' }, { x: 7, z: 0, name: 'East' },
  { x: 0, z: 7, name: 'South' }, { x: -7, z: 0, name: 'West' },
]
export const hillAt = (mode: Mode, tick: number) =>
  route[mode === 'moving' ? Math.floor(Math.max(0, tick - 1) / HILL_PERIOD) % route.length : 0]
export const ruleKeys = Object.keys(defaults) as (keyof Rules)[]

export function validRules(v: unknown): v is Rules {
  return !!v && typeof v === 'object' &&
    ruleKeys.every(key => (choices[key] as readonly unknown[]).includes((v as Rules)[key]))
}
export const cleanRules = (v: Rules) => Object.fromEntries(ruleKeys.map(key => [key, v[key]])) as unknown as Rules
