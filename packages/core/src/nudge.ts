import { mergeConfig } from './config'
import { sideNormal, type Point } from './geometry'
import type { EdgeNudge, FixedSide } from './types'

/**
 * Resolves `nudge` layers weakest → strongest: instance `ports.nudge`, then
 * the block, then the port. A number replaces the value underneath; `{ x, y }`
 * objects merge field by field (`mergeConfig`).
 */
export function resolveEdgeNudge(...layers: (EdgeNudge | undefined)[]): EdgeNudge | undefined {
  let result: EdgeNudge | undefined
  for (const layer of layers) {
    if (layer === undefined) continue
    if (typeof layer === 'number' || typeof result !== 'object' || result == null) {
      result = typeof layer === 'object' ? { ...layer } : layer
    } else {
      result = mergeConfig(result, layer)
    }
  }
  return result
}

/** Shifts `point` by a resolved nudge. A number is outward along `side`. */
export function applyEdgeNudge(point: Point, side: FixedSide, nudge: EdgeNudge | undefined): Point {
  if (nudge === undefined) return point
  if (typeof nudge === 'number') {
    if (nudge === 0) return point
    const normal = sideNormal(side)
    return { x: point.x + normal.x * nudge, y: point.y + normal.y * nudge }
  }
  const x = nudge.x ?? 0
  const y = nudge.y ?? 0
  if (!x && !y) return point
  return { x: point.x + x, y: point.y + y }
}
