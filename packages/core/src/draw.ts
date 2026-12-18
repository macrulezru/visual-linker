import {
  DEFAULT_DRAW_DURATION,
  DISPLAY_REFRESH_HZ_FALLBACK,
  DRAW_AUTO_MASK_WIDTH_MIN,
  DRAW_AUTO_MASK_WIDTH_RATIO,
  DRAW_MASK_STROKE_WIDTH,
} from './params'
import type { ConnectionDraw, ConnectionDrawEasing, ConnectionDrawOpacity } from './types'

export interface ResolvedDrawOpacity {
  from: number
  to: number
}

export interface CubicBezier {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface ResolvedDraw {
  duration: number
  opacity: ResolvedDrawOpacity | null
  /** `null` is linear (0.5.3). */
  easing: CubicBezier | null
  maskWidth: number | 'auto'
  /** `null` is every vsync rAF (0.5.3). A positive value is artistic stepping only. */
  fps: number | null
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

function mergeEasingValue(
  base: ConnectionDrawEasing | undefined,
  over: ConnectionDrawEasing | undefined,
): ConnectionDrawEasing | undefined {
  if (over === undefined) return base
  if (typeof over === 'string') return over
  if (typeof base !== 'object' || base === null) return over
  return { ...base, ...over }
}

/**
 * Merges `draw` layers field-by-field. `true` is `{}` (keep lower fields);
 * `false` opts out until a later layer turns draw back on; an object overlays
 * `duration` / `opacity` / `easing` / `maskWidth` / `fps` independently so a
 * connection can set duration while still inheriting group `opacity` or
 * `easing`. `opacity.{ from, to }` and `easing.{ x1, y1, x2, y2 }` merge the
 * same way.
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
      const easing = mergeEasingValue(result.easing, object.easing)
      result = { ...result, ...object }
      if (opacity === undefined) delete result.opacity
      else result.opacity = opacity
      if (easing === undefined) delete result.easing
      else result.easing = easing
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

function resolveMaskWidth(value: number | 'auto' | undefined): number | 'auto' {
  if (value === undefined) return DRAW_MASK_STROKE_WIDTH
  if (value === 'auto') return 'auto'
  if (!Number.isFinite(value)) return DRAW_MASK_STROKE_WIDTH
  return Math.max(0, value)
}

function resolveFps(value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return null
  return value
}

const warnedEasing = new Set<string>()

function warnInvalidEasing(source: string) {
  const env = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env?.NODE_ENV
  if (env === 'production') return
  if (warnedEasing.has(source)) return
  warnedEasing.add(source)
  console.warn(`[visual-linker] Invalid ConnectionDraw.easing ${source}; using linear`)
}

const CUBIC_BEZIER_RE =
  /^cubic-bezier\(\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*\)$/i

function bezierFromNumbers(x1: number, y1: number, x2: number, y2: number, source: string): CubicBezier | null {
  if (![x1, y1, x2, y2].every(Number.isFinite) || x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
    warnInvalidEasing(source)
    return null
  }
  return { x1, y1, x2, y2 }
}

/** Parses CSS `cubic-bezier(...)` / `linear` / `{ x1, y1, x2, y2 }`. Invalid → linear. */
export function parseDrawEasing(value: ConnectionDrawEasing | undefined): CubicBezier | null {
  if (value === undefined) return null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed || trimmed.toLowerCase() === 'linear') return null
    const match = CUBIC_BEZIER_RE.exec(trimmed)
    if (!match) {
      warnInvalidEasing(JSON.stringify(value))
      return null
    }
    return bezierFromNumbers(
      Number(match[1]),
      Number(match[2]),
      Number(match[3]),
      Number(match[4]),
      JSON.stringify(value),
    )
  }
  return bezierFromNumbers(value.x1 ?? 0, value.y1 ?? 0, value.x2 ?? 1, value.y2 ?? 1, JSON.stringify(value))
}

/**
 * Resolves `style.draw` against the instance default: `false` turns an
 * inherited draw-on off, `true` takes the default duration, an object tunes it.
 * `duration`, `opacity`, `easing`, `maskWidth` and `fps` merge field-by-field
 * (own overlays fallback). Omit the new fields → linear, mask 64, every rAF.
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
    easing: parseDrawEasing(draw.easing),
    maskWidth: resolveMaskWidth(draw.maskWidth),
    fps: resolveFps(draw.fps),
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

class UnitBezier {
  private readonly ax: number
  private readonly bx: number
  private readonly cx: number
  private readonly ay: number
  private readonly by: number
  private readonly cy: number

  constructor(p1x: number, p1y: number, p2x: number, p2y: number) {
    this.cx = 3 * p1x
    this.bx = 3 * (p2x - p1x) - this.cx
    this.ax = 1 - this.cx - this.bx
    this.cy = 3 * p1y
    this.by = 3 * (p2y - p1y) - this.cy
    this.ay = 1 - this.cy - this.by
  }

  private sampleX(t: number): number {
    return ((this.ax * t + this.bx) * t + this.cx) * t
  }

  private sampleY(t: number): number {
    return ((this.ay * t + this.by) * t + this.cy) * t
  }

  private sampleDerivativeX(t: number): number {
    return (3 * this.ax * t + 2 * this.bx) * t + this.cx
  }

  solve(x: number, epsilon = 1e-6): number {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 8; i++) {
      const x2 = this.sampleX(t) - x
      if (Math.abs(x2) < epsilon) return this.sampleY(t)
      const d = this.sampleDerivativeX(t)
      if (Math.abs(d) < 1e-6) break
      t -= x2 / d
    }
    let lo = 0
    let hi = 1
    t = x
    while (lo < hi) {
      const x2 = this.sampleX(t)
      if (Math.abs(x2 - x) < epsilon) return this.sampleY(t)
      if (x > x2) lo = t
      else hi = t
      const next = (hi - lo) * 0.5 + lo
      if (next === t) break
      t = next
    }
    return this.sampleY(t)
  }
}

const bezierCache = new Map<string, UnitBezier>()

function unitBezierOf(curve: CubicBezier): UnitBezier {
  const key = `${curve.x1},${curve.y1},${curve.x2},${curve.y2}`
  let unit = bezierCache.get(key)
  if (!unit) {
    unit = new UnitBezier(curve.x1, curve.y1, curve.x2, curve.y2)
    bezierCache.set(key, unit)
  }
  return unit
}

/** CSS `cubic-bezier` Y at time X in 0..1 (endpoints are 0 and 1). */
export function sampleCubicBezier(curve: CubicBezier, x: number): number {
  return unitBezierOf(curve).solve(clamp01(x))
}

/** Timing function written onto the mask; `null` is CSS `linear`. */
export function formatDrawEasing(easing: CubicBezier | null): string {
  if (!easing) return 'linear'
  return `cubic-bezier(${easing.x1}, ${easing.y1}, ${easing.x2}, ${easing.y2})`
}

/**
 * Real browsers expose `Element.animate`. happy-dom does not, so unit tests
 * keep the rAF dashoffset writer.
 */
export function canCssAnimateDraw(el: Element): boolean {
  return typeof (el as Element & { animate?: unknown }).animate === 'function'
}

export function easeDraw(u: number, easing: CubicBezier | null): number {
  const t = clamp01(u)
  return easing ? sampleCubicBezier(easing, t) : t
}

/** Display refresh in Hz. Never used to skip rAF when `fps` is unset. */
export function displayRefreshHz(): number {
  const screenObj = typeof globalThis.screen !== 'undefined' ? globalThis.screen : undefined
  const rate = screenObj && 'refreshRate' in screenObj ? Number((screenObj as { refreshRate?: number }).refreshRate) : 0
  return rate > 0 && Number.isFinite(rate) ? rate : DISPLAY_REFRESH_HZ_FALLBACK
}

/**
 * Optional stop-motion: hold raw time at the last 1/N slot.
 * Unset / 0 / ≥ display refresh → identity. Not a performance budget.
 */
export function quantizeDrawTime(
  rawU: number,
  elapsed: number,
  duration: number,
  fps: number | null | undefined,
): number {
  const u = clamp01(rawU)
  if (fps == null || !Number.isFinite(fps) || fps <= 0) return u
  if (fps >= displayRefreshHz()) return u
  if (duration <= 0) return u
  const interval = 1000 / fps
  const slot = Math.floor(Math.max(0, elapsed) / interval)
  return clamp01((slot * interval) / duration)
}

export function autoDrawMaskWidth(lineWidth: number): number {
  const width = Number.isFinite(lineWidth) && lineWidth > 0 ? lineWidth : 0
  return Math.max(width * DRAW_AUTO_MASK_WIDTH_RATIO, DRAW_AUTO_MASK_WIDTH_MIN)
}

/**
 * Eased (and optionally fps-quantized) progress from `from` toward `to`.
 * `u` is always 0→1 in time; reverse still uses `ease(u)` on the lerp.
 */
export function computeDrawProgress(
  from: number,
  to: number,
  rawU: number,
  elapsed: number,
  duration: number,
  easing: CubicBezier | null,
  fps: number | null | undefined,
): number {
  const u = quantizeDrawTime(rawU, elapsed, duration, fps)
  return from + (to - from) * easeDraw(u, easing)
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
