import {
  DEFAULT_CURVATURE,
  DEFAULT_CURVE_ANGLE_BLEND,
  DEFAULT_CURVE_ANGLE_MAX_OFFSET_DEG,
  DEFAULT_CURVE_MAX_REACH,
  DEFAULT_CURVE_MIN_REACH,
  DEFAULT_PORT_OFFSET,
} from './params'
import { VLFixedSideEnum } from './enums'
import type { FixedSide } from './types'

export interface Point {
  x: number
  y: number
}

const NORMALS: Record<FixedSide, Point> = {
  [VLFixedSideEnum.TOP]: { x: 0, y: -1 },
  [VLFixedSideEnum.RIGHT]: { x: 1, y: 0 },
  [VLFixedSideEnum.BOTTOM]: { x: 0, y: 1 },
  [VLFixedSideEnum.LEFT]: { x: -1, y: 0 },
}

/** Outward unit normal of a block side. */
export function sideNormal(side: FixedSide): Point {
  return NORMALS[side]
}

const ALL_SIDES: readonly FixedSide[] = [
  VLFixedSideEnum.TOP,
  VLFixedSideEnum.RIGHT,
  VLFixedSideEnum.BOTTOM,
  VLFixedSideEnum.LEFT,
]

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Every knob affecting a bezier connection's shape — all overridable per
 * connection (`ConnectionStyle`) or instance-wide (`VisualLinkerConfig`),
 * since what reads as "too straight" or "too curvy" depends entirely on a
 * given diagram's block spacing and density; one hardcoded feel can't fit
 * every layout.
 */
export interface CurveGeometryOptions {
  /** Control-point reach as a fraction of the distance between endpoints, before the min/max clamp. default 0.5 */
  curvature: number
  /** Floor on control-point reach, in px, regardless of distance. default 24 */
  minReach: number
  /** Ceiling on control-point reach, in px, regardless of distance. default 160 */
  maxReach: number
  /**
   * How far (0..1) the exit/entry angle leans toward the other endpoint, as a
   * fraction of its raw gap from the side's strict normal. 0 = always exactly
   * perpendicular to the border (can look kinked at the target); 1 = fully
   * aligns to the target (loses all curvature on an already-near-aligned
   * connection). default 0.55
   */
  angleBlend: number
  /** Absolute ceiling, in radians, on that lean regardless of `angleBlend` — mainly relevant with a narrowed `side` candidate list, where the raw gap can exceed the ~45° a full 4-side 'auto' pick ever produces. default 30° */
  maxAngleOffsetRad: number
}

export const DEFAULT_CURVE_GEOMETRY: CurveGeometryOptions = {
  curvature: DEFAULT_CURVATURE,
  minReach: DEFAULT_CURVE_MIN_REACH,
  maxReach: DEFAULT_CURVE_MAX_REACH,
  angleBlend: DEFAULT_CURVE_ANGLE_BLEND,
  maxAngleOffsetRad: (DEFAULT_CURVE_ANGLE_MAX_OFFSET_DEG * Math.PI) / 180,
}

function angleOf(vector: Point): number {
  return Math.atan2(vector.y, vector.x)
}

/** Wraps an angle difference to (-π, π], so a 350° "delta" reads as -10°, not a near-full turn. */
function wrapAngle(radians: number): number {
  const twoPi = Math.PI * 2
  const wrapped = ((radians + Math.PI) % twoPi) - Math.PI
  return wrapped <= -Math.PI ? wrapped + twoPi : wrapped
}

/**
 * The direction a connection actually leaves `from` through `side`: the
 * side's strict normal (perpendicular to the block's border), rotated a
 * fraction of the way toward wherever `to` really is (`angleBlend`, capped by
 * `maxAngleOffsetRad`). A line whose target sits well off to one side of the
 * port no longer has to snap to dead-on perpendicular right at the border and
 * then bend sharply to compensate — it leaves at a gentler, more natural
 * angle, and since the arrow marker's `orient="auto"` follows this exact
 * tangent, the arrowhead tilts to match instead of looking bolted on at a
 * mismatched angle. Never fully aligning to `to` (angleBlend < 1) keeps a
 * visible bow in the curve even on a long, mostly-diagonal connection.
 */
export function exitDirection(
  side: FixedSide,
  from: Point,
  to: Point,
  angleBlend: number = DEFAULT_CURVE_GEOMETRY.angleBlend,
  maxAngleOffsetRad: number = DEFAULT_CURVE_GEOMETRY.maxAngleOffsetRad,
): Point {
  const cardinalAngle = angleOf(NORMALS[side])
  const towardOtherAngle = angleOf({ x: to.x - from.x, y: to.y - from.y })
  const rawDelta = wrapAngle(towardOtherAngle - cardinalAngle)
  const delta = clamp(rawDelta * angleBlend, -maxAngleOffsetRad, maxAngleOffsetRad)
  const finalAngle = cardinalAngle + delta
  return { x: Math.cos(finalAngle), y: Math.sin(finalAngle) }
}

/**
 * Picks whichever `candidates` side's outward normal best faces `to` (highest
 * dot product with the direction to it) — i.e. the side the connection would
 * leave through most directly. With all four sides available this reduces to
 * comparing the dominant axis of travel; a narrower `candidates` list (e.g.
 * `['left', 'right']`) rules the others out even when they'd otherwise win.
 */
export function resolveAutoSide(from: Point, to: Point, candidates: readonly FixedSide[] = ALL_SIDES): FixedSide {
  const options = candidates.length > 0 ? candidates : ALL_SIDES
  const dx = to.x - from.x
  const dy = to.y - from.y

  let best = options[0]!
  let bestScore = -Infinity
  for (const side of options) {
    const normal = NORMALS[side]
    const score = normal.x * dx + normal.y * dy
    if (score > bestScore) {
      bestScore = score
      best = side
    }
  }
  return best
}

/** Point on a rect's edge for the given side, offset 0..1 along that edge (0.5 = center). */
export function sidePoint(rect: DOMRect, side: FixedSide, offset: number = DEFAULT_PORT_OFFSET): Point {
  switch (side) {
    case 'top':
      return { x: rect.left + rect.width * offset, y: rect.top }
    case 'bottom':
      return { x: rect.left + rect.width * offset, y: rect.top + rect.height }
    case 'left':
      return { x: rect.left, y: rect.top + rect.height * offset }
    case 'right':
      return { x: rect.left + rect.width, y: rect.top + rect.height * offset }
  }
}

/**
 * Point on `anchorRect`'s edge for the given side, positioned to align with
 * wherever `targetRect` actually sits along that edge (clamped to the
 * anchor's own span). Used when a port's connector should visually sit on a
 * different block's border than the element it's logically attached to
 * (`PortDescriptor.anchorBlockId`), while still preserving that element's
 * real position relative to any siblings anchored to the same border.
 */
export function projectedSidePoint(anchorRect: DOMRect, side: FixedSide, targetRect: DOMRect): Point {
  const targetCenter = { x: targetRect.left + targetRect.width / 2, y: targetRect.top + targetRect.height / 2 }
  switch (side) {
    case 'top':
      return { x: clamp(targetCenter.x, anchorRect.left, anchorRect.right), y: anchorRect.top }
    case 'bottom':
      return { x: clamp(targetCenter.x, anchorRect.left, anchorRect.right), y: anchorRect.top + anchorRect.height }
    case 'left':
      return { x: anchorRect.left, y: clamp(targetCenter.y, anchorRect.top, anchorRect.bottom) }
    case 'right':
      return { x: anchorRect.left + anchorRect.width, y: clamp(targetCenter.y, anchorRect.top, anchorRect.bottom) }
  }
}

/** Control points shared by `bezierPath` and `bezierMidpoint`, pulled out along each endpoint's angle-biased exit direction (see `exitDirection`). */
function bezierControlPoints(
  from: Point,
  fromSide: FixedSide,
  to: Point,
  toSide: FixedSide,
  geometry: CurveGeometryOptions,
) {
  const distance = Math.max(Math.hypot(to.x - from.x, to.y - from.y), 1)
  const reach = clamp(distance * geometry.curvature, geometry.minReach, geometry.maxReach)
  const fromDir = exitDirection(fromSide, from, to, geometry.angleBlend, geometry.maxAngleOffsetRad)
  const toDir = exitDirection(toSide, to, from, geometry.angleBlend, geometry.maxAngleOffsetRad)
  return {
    c1: { x: from.x + fromDir.x * reach, y: from.y + fromDir.y * reach },
    c2: { x: to.x + toDir.x * reach, y: to.y + toDir.y * reach },
  }
}

/**
 * Cubic bezier `d` attribute. Connections sharing one port naturally fan out
 * toward their own target instead of overlapping past the anchor, and each
 * one leaves/arrives at an angle that favors its actual target over a
 * rigidly perpendicular border crossing.
 */
export function bezierPath(
  from: Point,
  fromSide: FixedSide,
  to: Point,
  toSide: FixedSide,
  geometry: CurveGeometryOptions = DEFAULT_CURVE_GEOMETRY,
): string {
  const { c1, c2 } = bezierControlPoints(from, fromSide, to, toSide, geometry)
  return `M ${from.x} ${from.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${to.x} ${to.y}`
}

/** The point at t=0.5 along the same cubic bezier `bezierPath` would draw — for positioning a label/tooltip along the curve. */
export function bezierMidpoint(
  from: Point,
  fromSide: FixedSide,
  to: Point,
  toSide: FixedSide,
  geometry: CurveGeometryOptions = DEFAULT_CURVE_GEOMETRY,
): Point {
  const { c1, c2 } = bezierControlPoints(from, fromSide, to, toSide, geometry)
  // B(0.5) = 1/8 P0 + 3/8 P1 + 3/8 P2 + 1/8 P3
  return { x: (from.x + 3 * c1.x + 3 * c2.x + to.x) / 8, y: (from.y + 3 * c1.y + 3 * c2.y + to.y) / 8 }
}

/**
 * The cubic bezier `bezierPath` would draw, flattened into `segments` straight
 * pieces (`segments + 1` points) — for measuring along the curve, e.g.
 * placing a label at a given fraction of its length.
 */
export function bezierPolyline(
  from: Point,
  fromSide: FixedSide,
  to: Point,
  toSide: FixedSide,
  geometry: CurveGeometryOptions = DEFAULT_CURVE_GEOMETRY,
  segments = 48,
): Point[] {
  const { c1, c2 } = bezierControlPoints(from, fromSide, to, toSide, geometry)
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments
    const u = 1 - t
    const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    return {
      x: a * from.x + b * c1.x + c * c2.x + d * to.x,
      y: a * from.y + b * c1.y + c * c2.y + d * to.y,
    }
  })
}

/** The angle of `vector`, in degrees (0° = pointing right, 90° = pointing down in screen coordinates). */
export function angleDeg(vector: Point): number {
  return (Math.atan2(vector.y, vector.x) * 180) / Math.PI
}

/**
 * The direction of travel along the same cubic bezier `bezierPath` would
 * draw, in degrees, at each end — matching what SVG's `marker-start`/
 * `marker-end` with `orient="auto"` compute natively, exposed for an HTML
 * overlay marker (a Vue component, say) to replicate via CSS `rotate()`.
 */
export function bezierTangentAngles(
  from: Point,
  fromSide: FixedSide,
  to: Point,
  toSide: FixedSide,
  geometry: CurveGeometryOptions = DEFAULT_CURVE_GEOMETRY,
): { fromAngle: number; toAngle: number } {
  const { c1, c2 } = bezierControlPoints(from, fromSide, to, toSide, geometry)
  // Tangent at t=0 points from `from` toward c1; tangent at t=1 points from c2 toward `to`.
  return {
    fromAngle: angleDeg({ x: c1.x - from.x, y: c1.y - from.y }),
    toAngle: angleDeg({ x: to.x - c2.x, y: to.y - c2.y }),
  }
}

export function straightPath(from: Point, to: Point): string {
  return `M ${from.x} ${from.y} L ${to.x} ${to.y}`
}

function parsePxPair(value: string | undefined | null): Point {
  if (!value || value === 'none') return { x: 0, y: 0 }
  const parts = value
    .trim()
    .split(/[, ]+/)
    .filter((part) => part && part !== '/')
  const num = (raw: string | undefined) => {
    if (!raw) return 0
    const match = raw.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/)
    return match ? Number(match[0]) : 0
  }
  return { x: num(parts[0]), y: num(parts[1]) }
}

function parseTransformMatrix(value: string | undefined | null): Point {
  if (!value || value === 'none') return { x: 0, y: 0 }
  const matrix3d = value.match(/matrix3d\(([^)]+)\)/i)
  if (matrix3d) {
    const parts = matrix3d[1]!.split(',').map((part) => Number(part.trim()))
    return { x: parts[12] ?? 0, y: parts[13] ?? 0 }
  }
  const matrix = value.match(/matrix\(([^)]+)\)/i)
  if (matrix) {
    const parts = matrix[1]!.split(',').map((part) => Number(part.trim()))
    return { x: parts[4] ?? 0, y: parts[5] ?? 0 }
  }
  const translate = value.match(/translate3?d?\(\s*([^)]+)\)/i)
  if (translate) return parsePxPair(translate[1])
  const translateX = value.match(/translateX\(\s*([^)]+)\)/i)
  const translateY = value.match(/translateY\(\s*([^)]+)\)/i)
  return { x: translateX ? parsePxPair(translateX[1]).x : 0, y: translateY ? parsePxPair(translateY[1]).x : 0 }
}

/**
 * Translation contributed by this element's own CSS `transform` / `translate`
 * (not ancestors). Used to keep port/line geometry in sync when a test DOM's
 * `getBoundingClientRect` ignores transforms, and as the signature the layout
 * watcher samples during CSS transitions.
 */
export function cssTransformTranslation(el: Element): Point {
  let x = 0
  let y = 0
  const add = (point: Point) => {
    x += point.x
    y += point.y
  }
  if (typeof getComputedStyle === 'function') {
    try {
      const style = getComputedStyle(el)
      add(parseTransformMatrix(style.transform))
      add(parsePxPair(style.translate))
    } catch {
      // computed style can throw in detached test nodes
    }
  }
  if ((x !== 0 || y !== 0) && !(el instanceof HTMLElement)) return { x, y }
  if (x === 0 && y === 0 && el instanceof HTMLElement) {
    add(parseTransformMatrix(el.style.transform))
    add(parsePxPair(el.style.translate))
  }
  return { x, y }
}

function usesNativeClientRect(el: Element): boolean {
  const native =
    typeof Element !== 'undefined' && Element.prototype ? Element.prototype.getBoundingClientRect : undefined
  return Boolean(native) && el.getBoundingClientRect === native
}

function asRect(rect: DOMRect, dx = 0, dy = 0): DOMRect {
  return new DOMRect(rect.left + dx, rect.top + dy, rect.width, rect.height)
}

/**
 * Viewport box of `el`, including its own CSS transform translation.
 *
 * Real browsers already bake that into `getBoundingClientRect`. Test DOMs
 * typically mock the untransformed box, so the offset is applied on top.
 */
export function clientRectWithTransform(el: Element): DOMRect {
  const rect = el.getBoundingClientRect()
  if (usesNativeClientRect(el)) return asRect(rect)
  const offset = cssTransformTranslation(el)
  if (!offset.x && !offset.y) return asRect(rect)
  return asRect(rect, offset.x, offset.y)
}
