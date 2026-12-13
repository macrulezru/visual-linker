import { DEFAULT_DRAW_DURATION } from './params'
import type { ConnectionDraw, ConnectionDrawOpacity } from './types'

export interface ResolvedDrawOpacity {
  from: number
  to: number
}

export interface ResolvedDraw {
  duration: number
  opacity: ResolvedDrawOpacity | null
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

function asDrawObject(value: true | ConnectionDraw): ConnectionDraw {
  return value === true ? {} : value
}

/**
 * Merges fade ends field-by-field. `true` / `false` replace the lower layer
 * (`true` = `{ from: 0, to: 1 }` when resolved); an object overlays `from` /
 * `to` independently, same as `mergeConfig`.
 */
function mergeOpacityValue(
  base: boolean | ConnectionDrawOpacity | undefined,
  over: boolean | ConnectionDrawOpacity | undefined,
): boolean | ConnectionDrawOpacity | undefined {
  if (over === undefined) return base
  if (over === false || over === true) return over
  if (typeof base !== 'object' || base === null) return over
  return {
    ...(base.from !== undefined ? { from: base.from } : {}),
    ...(base.to !== undefined ? { to: base.to } : {}),
    ...(over.from !== undefined ? { from: over.from } : {}),
    ...(over.to !== undefined ? { to: over.to } : {}),
  }
}

/**
 * Merges `draw` layers field-by-field. `true` is `{}` (keep lower fields);
 * `false` opts out until a later layer turns draw back on; an object overlays
 * `duration` / `opacity` independently so a connection can set duration while
 * still inheriting group `opacity`. `opacity.{ from, to }` merge the same way.
 */
export function mergeDraw(...layers: (boolean | ConnectionDraw | undefined)[]): boolean | ConnectionDraw | undefined {
  let result: ConnectionDraw | false | undefined
  for (const layer of layers) {
    if (layer === undefined) continue
    if (layer === false) {
      result = false
      continue
    }
    const object = asDrawObject(layer)
    if (result !== undefined && result !== false) {
      const opacity = mergeOpacityValue(result.opacity, object.opacity)
      result = { ...result, ...object }
      if (opacity === undefined) delete result.opacity
      else result.opacity = opacity
    } else {
      result = object
    }
  }
  return result
}

function resolveOpacityValue(value: boolean | ConnectionDrawOpacity | undefined): ResolvedDrawOpacity | null {
  if (!value) return null
  const spec = value === true ? {} : value
  return {
    from: spec.from === undefined ? 0 : clamp01(spec.from),
    to: spec.to === undefined ? 1 : clamp01(spec.to),
  }
}

/**
 * Resolves `style.draw` against the instance default: `false` turns an
 * inherited draw-on off, `true` takes the default duration, an object tunes it.
 * `duration` and `opacity` merge field-by-field (own overlays fallback).
 */
export function resolveDraw(
  own: boolean | ConnectionDraw | undefined,
  fallback: boolean | ConnectionDraw | undefined,
): ResolvedDraw | null {
  const merged = mergeDraw(fallback, own)
  if (!merged) return null
  const draw = asDrawObject(merged)
  return {
    duration: Math.max(0, draw.duration ?? DEFAULT_DRAW_DURATION),
    opacity: resolveOpacityValue(draw.opacity),
  }
}

/** Duration used by play/reverse/restart when the connection has no `draw` config. */
export function resolveDrawDuration(
  own: boolean | ConnectionDraw | undefined,
  fallback: boolean | ConnectionDraw | undefined,
): number {
  return resolveDraw(own ?? true, fallback)?.duration ?? DEFAULT_DRAW_DURATION
}

/** Fade ends, or `null` when `opacity` is omitted / `false` (0.5.1 draw). */
export function resolveDrawOpacity(
  own: boolean | ConnectionDraw | undefined,
  fallback: boolean | ConnectionDraw | undefined,
): ResolvedDrawOpacity | null {
  return resolveDraw(own, fallback)?.opacity ?? null
}

export function clampProgress(progress: number): number {
  return Math.min(1, Math.max(0, progress))
}

/** Linear opacity at `progress` between resolved fade ends. */
export function lerpDrawOpacity(from: number, to: number, progress: number): number {
  return from + (to - from) * clampProgress(progress)
}

/** `stroke-dashoffset` that reveals `progress` of a path of `length` (1 = fully drawn). */
export function drawRevealOffset(length: number, progress: number): number {
  return length * (1 - clampProgress(progress))
}

function cubicLength(p0: number[], p1: number[], p2: number[], p3: number[], samples = 16): number {
  let length = 0
  let prev = p0
  for (let i = 1; i <= samples; i++) {
    const t = i / samples
    const u = 1 - t
    const a = u * u * u
    const b = 3 * u * u * t
    const c = 3 * u * t * t
    const d = t * t * t
    const point = [a * p0[0]! + b * p1[0]! + c * p2[0]! + d * p3[0]!, a * p0[1]! + b * p1[1]! + c * p2[1]! + d * p3[1]!]
    length += Math.hypot(point[0]! - prev[0]!, point[1]! - prev[1]!)
    prev = point
  }
  return length
}

function quadraticLength(p0: number[], p1: number[], p2: number[], samples = 12): number {
  let length = 0
  let prev = p0
  for (let i = 1; i <= samples; i++) {
    const t = i / samples
    const u = 1 - t
    const point = [
      u * u * p0[0]! + 2 * u * t * p1[0]! + t * t * p2[0]!,
      u * u * p0[1]! + 2 * u * t * p1[1]! + t * t * p2[1]!,
    ]
    length += Math.hypot(point[0]! - prev[0]!, point[1]! - prev[1]!)
    prev = point
  }
  return length
}

/**
 * Fallback when `getTotalLength()` is missing or returns 0 (typical in test DOMs).
 * Understands the commands this engine emits: M/L/C/Q/A (and relative forms).
 */
export function estimatePathLength(d: string): number {
  const tokens: (string | number)[] = []
  const re = /([MLHVCSQTAZmlhvcsqtaz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(d))) {
    if (match[1]) tokens.push(match[1])
    else tokens.push(Number(match[2]))
  }

  let i = 0
  let command = ''
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  let length = 0

  const next = (): number => Number(tokens[i++] ?? 0)

  while (i < tokens.length) {
    const token = tokens[i]!
    if (typeof token === 'string') {
      command = token
      i++
    }
    if (!command) break

    const relative = command === command.toLowerCase()
    const kind = command.toUpperCase()

    if (kind === 'Z') {
      length += Math.hypot(startX - x, startY - y)
      x = startX
      y = startY
      continue
    }

    if (kind === 'H') {
      const nx = relative ? x + next() : next()
      length += Math.abs(nx - x)
      x = nx
      continue
    }
    if (kind === 'V') {
      const ny = relative ? y + next() : next()
      length += Math.abs(ny - y)
      y = ny
      continue
    }

    if (kind === 'M' || kind === 'L') {
      const nx = relative ? x + next() : next()
      const ny = relative ? y + next() : next()
      if (kind === 'L') length += Math.hypot(nx - x, ny - y)
      else {
        startX = nx
        startY = ny
      }
      x = nx
      y = ny
      continue
    }

    if (kind === 'C') {
      const c1 = [relative ? x + next() : next(), relative ? y + next() : next()]
      const c2 = [relative ? x + next() : next(), relative ? y + next() : next()]
      const p = [relative ? x + next() : next(), relative ? y + next() : next()]
      length += cubicLength([x, y], c1, c2, p)
      x = p[0]!
      y = p[1]!
      continue
    }

    if (kind === 'Q') {
      const c = [relative ? x + next() : next(), relative ? y + next() : next()]
      const p = [relative ? x + next() : next(), relative ? y + next() : next()]
      length += quadraticLength([x, y], c, p)
      x = p[0]!
      y = p[1]!
      continue
    }

    if (kind === 'A') {
      const rx = Math.abs(next())
      const ry = Math.abs(next())
      next() // angle
      const large = next()
      next() // sweep
      const nx = relative ? x + next() : next()
      const ny = relative ? y + next() : next()
      const radius = (rx + ry) / 2
      const chord = Math.hypot(nx - x, ny - y)
      length += large ? Math.max(Math.PI * radius, chord) : Math.max(chord, Math.min(Math.PI * radius, chord * 1.2))
      x = nx
      y = ny
      continue
    }

    // Unknown command: skip one number so we cannot loop forever.
    if (typeof tokens[i] === 'number') i++
    else break
  }

  return length
}

export function pathLengthOf(el: SVGPathElement): number {
  try {
    const length = el.getTotalLength()
    if (length > 0 && Number.isFinite(length)) return length
  } catch {
    // test DOMs often stub this
  }
  return estimatePathLength(el.getAttribute('d') ?? '')
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}
