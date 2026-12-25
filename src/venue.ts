export type Venue = 'Steel Box' | 'Garden Yard'

// Mirrored pools on both flanks and a narrow ford across the central lane.
// Coordinates are shared by the traction model, sound and water shader.
export const pools = [
  [4.75, 0, 2.55, 4.85], [-4.75, 0, 2.55, 4.85],
  [0, 0, 3.7, 1.18], [3.2, 6.1, 1.6, .83], [-3.2, -6.1, 1.6, .83],
] as const

export function wet(x: number, z: number) {
  return pools.some(([cx, cz, rx, rz]) => ((x-cx)/rx)**2 + ((z-cz)/rz)**2 < 1)
}
