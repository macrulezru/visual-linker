import type {
  ConnectionEndpoint,
  ConnectionStyle,
  ConnectPortRole,
  ConnectPortState,
  MarkerStyle,
  PortStyle,
  StackingPlane,
  VisualLinkerConfig,
} from './types'
import {
  baseOf,
  layered,
  mergeMarkerInputs,
  NO_STATES,
  resolveLines,
  statesOf,
  themeLineColor,
  type ActiveStates,
} from './config'
import { flowStrokeWidth, resolveFlow } from './flow'
import {
  autoDrawMaskWidth,
  canCssAnimateDraw,
  computeDrawProgress,
  drawRevealOffset,
  formatDrawEasing,
  lerpDrawOpacity,
  pathLengthOf,
  prefersReducedMotion,
  resolveDraw,
  resolveDrawDuration,
  resolveDrawOpacity,
  type CubicBezier,
} from './draw'
import type { Point } from './geometry'
import { createMarkerElement, markerSignature, resolveMarkerConfig, type ResolvedMarker } from './markers'
import { themeVariables } from './theme'
import {
  ACTIVE_LINE_WIDTH_BUMP,
  DASH_PATTERN,
  DEFAULT_LINE_COLOR,
  DEFAULT_LINE_WIDTH,
  DEFAULT_PORT_FILL,
  DEFAULT_PORT_RADIUS,
  DEFAULT_PORT_STROKE_COLOR,
  DEFAULT_PORT_STROKE_WIDTH,
  DEFAULT_SELECTION_COLOR,
  DRAW_MASK_STROKE_WIDTH,
  FLOW_TINT_BASE_OPACITY,
  FLOW_TINT_BASE_OPACITY_ACTIVE,
  HIT_AREA_STROKE_WIDTH,
  LABEL_FALLBACK_CHAR_WIDTH,
  LABEL_FONT_SIZE,
  LABEL_PADDING_X,
  LABEL_PADDING_Y,
} from './params'

const SVG_NS = 'http://www.w3.org/2000/svg'

let svgLayerInstanceCounter = 0

export interface SvgPathInput {
  id: string
  d: string
  style?: ConnectionStyle
  hoverable?: boolean
  fromKey?: string
  toKey?: string
  fromClipped?: boolean
  toClipped?: boolean
  ariaLabel?: string
  styleKey?: string
  proxied?: boolean
  kind?: string
  proxiedStart?: boolean
  proxiedEnd?: boolean
}

export interface SvgHandleInput {
  key: string
  point: Point
  endpoint: ConnectionEndpoint
  radius: number
  state: ConnectPortState | null
  visible: boolean
  covered?: boolean
  opacity?: number
}

export interface SvgLabelInput {
  key: string
  connectionId: string
  point: Point
  rotation: number
  text: string
  className?: string
  /** Resolved 0..1 along the path; labels stay hidden while draw progress is below this. */
  along?: number
}

export interface SvgPortInput {
  key: string
  point: Point
  connectionIds: string[]
  ends?: ('start' | 'end')[]
  role?: ConnectPortRole
  connected?: number
  state?: ConnectPortState | null
  className?: string
  style?: PortStyle
  opacity?: number
  stacking?: StackingPlane
}

export interface SvgLayerHandlers {
  onConnectionClick?: (id: string, event: PointerEvent) => void
  onConnectionEnter?: (id: string, event: PointerEvent) => void
  onConnectionLeave?: (id: string, event: PointerEvent) => void
  onConnectionKeydown?: (id: string, event: KeyboardEvent) => void
  onHandlePointerDown?: (key: string, event: PointerEvent) => void
  onHandleClick?: (key: string, event: MouseEvent) => void
  onDrawPaint?: (payload: {
    id: string
    progress: number
    opacity: number
    ports: { key: string; opacity: number }[]
  }) => void
}

const DEFAULT_STYLE = `
  .vl-connection { fill: none; stroke: var(--vl-line-color, ${DEFAULT_LINE_COLOR}); stroke-width: var(--vl-line-width, ${DEFAULT_LINE_WIDTH}); }
  .vl-connection--selected { stroke: var(--vl-line-color-selected, var(--vl-line-color-active, var(--vl-line-color, ${DEFAULT_LINE_COLOR}))); stroke-width: calc(var(--vl-line-width, ${DEFAULT_LINE_WIDTH}) + ${ACTIVE_LINE_WIDTH_BUMP}); }
  .vl-connection--active { stroke: var(--vl-line-color-active, var(--vl-line-color, ${DEFAULT_LINE_COLOR})); stroke-width: calc(var(--vl-line-width, ${DEFAULT_LINE_WIDTH}) + ${ACTIVE_LINE_WIDTH_BUMP}); }
  .vl-connection--selected { filter: drop-shadow(0 0 3px var(--vl-selected-color, ${DEFAULT_SELECTION_COLOR})); }
  .vl-connection--focus { filter: drop-shadow(0 0 3px var(--vl-focus-color, ${DEFAULT_SELECTION_COLOR})); }
  .vl-label { pointer-events: none; }
  .vl-label-bg { fill: var(--vl-label-bg, #fff); stroke: var(--vl-label-border, var(--vl-line-color, ${DEFAULT_LINE_COLOR})); stroke-width: 1; }
  .vl-label-text { fill: var(--vl-label-color, #1c1e2b); font: ${LABEL_FONT_SIZE}px/1 system-ui, sans-serif; text-anchor: middle; dominant-baseline: central; }
  .vl-flow--tint { stroke: var(--vl-line-color, ${DEFAULT_LINE_COLOR}); }
  .vl-flow { fill: none; pointer-events: none; stroke-linecap: round; animation-timing-function: linear; animation-iteration-count: infinite; }
  @keyframes vl-flow-forward { to { stroke-dashoffset: calc(var(--vl-flow-period) * -1); } }
  @keyframes vl-flow-backward { to { stroke-dashoffset: var(--vl-flow-period); } }
  @media (prefers-reduced-motion: reduce) { .vl-flow { animation-name: none !important; } }
  .vl-draw-mask { fill: none; stroke: #fff; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: var(--vl-draw-length, 0); stroke-dashoffset: var(--vl-draw-offset, 0); }
  .vl-draw-mask--run { animation-name: vl-draw-reveal; animation-duration: var(--vl-draw-duration, 0ms); animation-timing-function: var(--vl-draw-easing, linear); animation-fill-mode: forwards; animation-iteration-count: 1; }
  @keyframes vl-draw-reveal { from { stroke-dashoffset: var(--vl-draw-from, 0); } to { stroke-dashoffset: var(--vl-draw-to, 0); } }
  @media (prefers-reduced-motion: reduce) { .vl-draw-mask { animation-name: none !important; } }
  .vl-connection-hit { fill: none; stroke: transparent; stroke-width: ${HIT_AREA_STROKE_WIDTH}; pointer-events: stroke; outline: none; }
  .vl-port { fill: var(--vl-port-fill, ${DEFAULT_PORT_FILL}); stroke: var(--vl-port-stroke-color, ${DEFAULT_PORT_STROKE_COLOR}); stroke-width: var(--vl-port-stroke-width, ${DEFAULT_PORT_STROKE_WIDTH}); r: var(--vl-port-radius, ${DEFAULT_PORT_RADIUS}); }
  .vl-draggable { cursor: grab; }
  .vl-dragging { cursor: grabbing; }
`

const CONNECT_STYLE = `
  .vl-handle-hit { fill: transparent; stroke: none; pointer-events: all; cursor: crosshair; touch-action: none; }
  .vl-handle { fill: var(--vl-port-fill, ${DEFAULT_PORT_FILL}); stroke: var(--vl-port-stroke-color, ${DEFAULT_PORT_STROKE_COLOR}); stroke-width: var(--vl-port-stroke-width, ${DEFAULT_PORT_STROKE_WIDTH}); r: var(--vl-port-radius, ${DEFAULT_PORT_RADIUS}); pointer-events: none; opacity: 0; }
  .vl-handle--visible { opacity: 1; }
  .vl-handle--source { stroke: var(--vl-connect-preview-color, ${DEFAULT_SELECTION_COLOR}); fill: var(--vl-connect-preview-color, ${DEFAULT_SELECTION_COLOR}); }
  .vl-handle--candidate { stroke: var(--vl-connect-valid-color, ${DEFAULT_LINE_COLOR}); }
  .vl-handle--target { stroke: var(--vl-connect-valid-color, ${DEFAULT_LINE_COLOR}); fill: var(--vl-connect-valid-color, ${DEFAULT_LINE_COLOR}); }
  .vl-handle--invalid { stroke: var(--vl-connect-invalid-color, #d64545); }
  .vl-connect-preview { fill: none; stroke: var(--vl-connect-preview-color, ${DEFAULT_SELECTION_COLOR}); stroke-width: var(--vl-line-width, ${DEFAULT_LINE_WIDTH}); stroke-dasharray: ${DASH_PATTERN}; opacity: 0.8; pointer-events: none; }
  .vl-connect-preview--valid { stroke: var(--vl-connect-valid-color, ${DEFAULT_LINE_COLOR}); }
  .vl-connect-preview--invalid { stroke: var(--vl-connect-invalid-color, #d64545); }
  .vl-svg--dim .vl-connection, .vl-svg--dim .vl-flow { opacity: var(--vl-connect-dim, 0.35); }
  .vl-live { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; padding: 0; }
`

function measureText(text: SVGTextElement): { width: number; height: number } {
  try {
    const box = text.getBBox()
    return { width: box.width, height: box.height }
  } catch {
    return { width: 0, height: 0 }
  }
}

function setStyle(el: SVGElement, name: string, value: string | number | undefined) {
  if (value === undefined || value === '') el.style.removeProperty(name)
  else el.style.setProperty(name, String(value))
}

export function createSvgLayer(
  container: HTMLElement,
  handlers: SvgLayerHandlers,
  getConfig: () => VisualLinkerConfig,
) {
  const instanceId = svgLayerInstanceCounter++
  const config = () => getConfig()
  const selectable = () => config().interaction?.selectable ?? false

  if (getComputedStyle(container).position === 'static') {
    container.style.position = 'relative'
  }

  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', 'vl-svg')
  svg.style.position = 'absolute'
  svg.style.inset = '0'
  svg.style.overflow = 'visible'
  svg.style.pointerEvents = 'none'

  const style = document.createElementNS(SVG_NS, 'style')
  style.textContent = DEFAULT_STYLE
  svg.appendChild(style)

  const defs = document.createElementNS(SVG_NS, 'defs')
  svg.appendChild(defs)
  let connectStyle: SVGStyleElement | null = null
  function ensureConnectStyle() {
    if (connectStyle) return
    connectStyle = document.createElementNS(SVG_NS, 'style')
    connectStyle.textContent = CONNECT_STYLE
    svg.insertBefore(connectStyle, style.nextSibling)
  }
  const labelsLayer = document.createElementNS(SVG_NS, 'g')
  labelsLayer.setAttribute('class', 'vl-labels')
  svg.appendChild(labelsLayer)
  container.appendChild(svg)

  let handlesLayer: SVGGElement | null = null
  let previewPath: SVGPathElement | null = null
  let liveRegion: HTMLElement | null = null
  let underlaySvg: SVGSVGElement | null = null
  let underlayHost: HTMLElement | null = null
  let lastWidth = 0
  let lastHeight = 0

  const paths = new Map<string, SVGPathElement>()
  const hits = new Map<string, SVGPathElement>()
  const flows = new Map<string, SVGPathElement>()
  const ghosts = new Map<string, SVGPathElement>()
  const labelEls = new Map<string, SVGGElement>()
  const labelInputs = new Map<string, SvgLabelInput>()
  const labelKeys = new Map<string, string>()
  const ports = new Map<string, SVGCircleElement>()
  const portInputs = new Map<string, SvgPortInput>()
  const portPaintKeys = new Map<string, string>()
  const portKeysByConnection = new Map<string, Set<string>>()
  const labelKeysByConnection = new Map<string, string[]>()
  const markerDefs = new Map<string, SVGMarkerElement>()
  const styles = new Map<string, ConnectionStyle | undefined>()
  const styleKeys = new Map<string, string | undefined>()
  const ariaLabels = new Map<string, string>()
  const hoverableFlags = new Map<string, boolean | undefined>()
  const endpointKeys = new Map<string, { from?: string; to?: string; fromClipped?: boolean; toClipped?: boolean }>()
  const lastD = new Map<string, string>()
  const appearanceKeys = new Map<string, string>()
  const connectionMarkers = new Map<string, string[]>()
  const kinds = new Map<string, string | undefined>()
  const proxiedEnds = new Map<string, { start: boolean; end: boolean }>()
  const rings = new Map<string, { start: ResolvedMarker | null; end: ResolvedMarker | null }>()
  interface DrawState {
    progress: number
    from: number
    to: number
    duration: number
    startedAt: number
    raf: number | null
    length: number
    mask: SVGMaskElement
    maskPath: SVGPathElement
    markerStart: string
    markerEnd: string
    baseStrokeOpacity: number | undefined
    baseFlowOpacity: number | undefined
    fading: boolean
    /** Browser CSS animation owns mask dashoffset; rAF still paints fade / events. */
    maskCss: boolean
  }
  const draws = new Map<string, DrawState>()
  const handleEls = new Map<string, { group: SVGGElement; hit: SVGCircleElement; dot: SVGCircleElement }>()
  const handleKeys = new Map<string, string>()
  const textSizes = new Map<string, { width: number; height: number }>()
  const styleTokens = new WeakMap<object, number>()
  let styleTokenCounter = 0
  let configVersion = 0
  let markerIdCounter = 0
  let activeIds = new Set<string>()
  let selectedIds = new Set<string>()
  let highlightedIds = new Set<string>()
  let focusedIds = new Set<string>()
  const proxiedIds = new Set<string>()
  let drawnLastUpdate = 0

  const hoverEnabled = (id: string) => hoverableFlags.get(id) ?? config().interaction?.hover ?? false

  function styleToken(id: string): string {
    const key = styleKeys.get(id)
    if (key !== undefined) return `k${key}`
    const own = styles.get(id)
    if (own === undefined) return ''
    let token = styleTokens.get(own)
    if (token === undefined) {
      token = styleTokenCounter++
      styleTokens.set(own, token)
    }
    return `t${token}`
  }

  function pruneHovered() {
    const next = [...activeIds].filter(hoverEnabled)
    if (next.length !== activeIds.size) activeIds = new Set(next)
  }

  function statesFor(id: string): ActiveStates {
    return {
      proxied: proxiedIds.has(id),
      highlight: highlightedIds.has(id),
      hover: activeIds.has(id),
      selected: selectedIds.has(id),
      focus: focusedIds.has(id),
    }
  }

  function statesForAny(ids: string[]): ActiveStates {
    const result = { ...NO_STATES }
    for (const id of ids) {
      const states = statesFor(id)
      result.proxied ||= states.proxied
      result.highlight ||= states.highlight
      result.hover ||= states.hover
      result.selected ||= states.selected
      result.focus ||= states.focus
    }
    return result
  }

  function stateBits(states: ActiveStates): string {
    return `${states.proxied ? 1 : 0}${states.highlight ? 1 : 0}${states.hover ? 1 : 0}${states.selected ? 1 : 0}${states.focus ? 1 : 0}`
  }

  function applyTheme() {
    const vars = themeVariables(config().theme)
    for (const el of [svg, underlaySvg]) {
      if (!el) continue
      for (const [name, value] of vars) setStyle(el, name, value)
    }
  }

  function linePlane(id: string): StackingPlane {
    const view = resolveLines(config().lines, styles.get(id), kinds.get(id))
    return view.stacking ?? config().stacking?.lines ?? 'over'
  }

  function markersLifted(id: string): boolean {
    return linePlane(id) === 'under' && (config().stacking?.markers ?? 'over') === 'over'
  }

  function portPlane(input: SvgPortInput | undefined): StackingPlane {
    return input?.stacking ?? config().stacking?.ports ?? 'over'
  }

  function needsUnderlay(): boolean {
    if ((config().stacking?.lines ?? 'over') === 'under') return true
    if ((config().stacking?.ports ?? 'over') === 'under') return true
    for (const id of paths.keys()) if (linePlane(id) === 'under') return true
    for (const style of styles.values()) if (style?.stacking === 'under') return true
    for (const input of portInputs.values()) if (portPlane(input) === 'under') return true
    return false
  }

  function copySize(el: SVGSVGElement) {
    if (lastWidth) el.setAttribute('width', String(lastWidth))
    if (lastHeight) el.setAttribute('height', String(lastHeight))
  }

  function createUnderlaySvg(): SVGSVGElement {
    const el = document.createElementNS(SVG_NS, 'svg')
    el.setAttribute('class', 'vl-svg vl-svg--under')
    el.style.position = 'absolute'
    el.style.inset = '0'
    el.style.overflow = 'visible'
    el.style.pointerEvents = 'none'
    const styleEl = document.createElementNS(SVG_NS, 'style')
    styleEl.textContent = DEFAULT_STYLE
    el.appendChild(styleEl)
    copySize(el)
    return el
  }

  function mountUnderlay() {
    const host = underlayHost ?? container
    if (underlaySvg && underlaySvg.parentElement === host) return
    underlaySvg ??= createUnderlaySvg()
    if (underlaySvg.parentElement !== host) {
      if (host === container) host.insertBefore(underlaySvg, host.firstChild)
      else host.appendChild(underlaySvg)
    }
    applyTheme()
  }

  function teardownUnderlay() {
    if (!underlaySvg) return
    underlaySvg.remove()
    underlaySvg = null
  }

  function lineHost(id: string): SVGSVGElement {
    return linePlane(id) === 'under' && underlaySvg ? underlaySvg : svg
  }

  function portHost(input: SvgPortInput | undefined): SVGSVGElement {
    return portPlane(input) === 'under' && underlaySvg ? underlaySvg : svg
  }

  function insertInto(host: SVGSVGElement, el: SVGElement) {
    if (host === svg) host.insertBefore(el, labelsLayer)
    else host.appendChild(el)
  }

  function placeConnection(id: string) {
    const el = paths.get(id)
    if (!el) return
    const host = lineHost(id)
    if (el.ownerSVGElement !== host) insertInto(host, el)
    const flow = flows.get(id)
    if (flow && flow.parentNode !== el.parentNode) {
      const parent = el.parentNode
      if (parent) parent.insertBefore(flow, el.nextSibling)
    }
    const hit = hits.get(id)
    if (hit && hit.ownerSVGElement !== host) insertInto(host, hit)
  }

  function syncUnderlay() {
    if (needsUnderlay()) mountUnderlay()
    else teardownUnderlay()
    for (const id of paths.keys()) placeConnection(id)
    for (const [key, el] of ports) {
      const host = portHost(portInputs.get(key))
      if (el.ownerSVGElement !== host) insertInto(host, el)
    }
  }

  function setUnderlay(host: HTMLElement | null) {
    underlayHost = host
    syncUnderlay()
  }

  function syncMarkerGhost(id: string, el: SVGPathElement) {
    if (!markersLifted(id) || !underlaySvg) {
      ghosts.get(id)?.remove()
      ghosts.delete(id)
      return
    }
    let ghost = ghosts.get(id)
    if (!ghost) {
      ghost = document.createElementNS(SVG_NS, 'path')
      ghost.setAttribute('class', 'vl-connection vl-connection-markers')
      ghost.setAttribute('aria-hidden', 'true')
      ghost.style.fill = 'none'
      ghost.style.pointerEvents = 'none'
      ghost.style.strokeOpacity = '0'
      svg.insertBefore(ghost, labelsLayer)
      ghosts.set(id, ghost)
    }
    ghost.setAttribute('d', el.getAttribute('d') ?? '')
    ghost.style.stroke = el.style.stroke
    ghost.style.strokeWidth = el.style.strokeWidth
    ghost.style.markerStart = el.style.markerStart
    ghost.style.markerEnd = el.style.markerEnd
    el.style.markerStart = ''
    el.style.markerEnd = ''
  }

  function ensureMarker(
    position: 'start' | 'end',
    input: MarkerStyle | false | undefined,
    fallbackColor: string,
    fallbackOpacity: number | undefined,
    used: string[],
    ring: { start: ResolvedMarker | null; end: ResolvedMarker | null },
    fadeKey: string | null,
  ): string | null {
    const resolved = resolveMarkerConfig(input, fallbackColor, config().markers?.sizes ?? {}, fallbackOpacity)
    ring[position] = resolved
    if (!resolved) return null
    const signature = fadeKey
      ? `${markerSignature(position, resolved)}|fade:${fadeKey}`
      : markerSignature(position, resolved)
    used.push(signature)
    let el = markerDefs.get(signature)
    if (!el) {
      el = createMarkerElement(`vl-marker-${instanceId}-${markerIdCounter++}`, position, resolved)
      defs.appendChild(el)
      markerDefs.set(signature, el)
    }
    return el.id
  }

  function applyConnectionAppearance(id: string, el: SVGPathElement, hidden: { start: boolean; end: boolean }) {
    const own = styles.get(id)
    const view = resolveLines(config().lines, own, kinds.get(id))
    const active = statesFor(id)
    const stateFields = statesOf(view, active)
    const base = baseOf(view)
    const emphasised = active.hover || active.highlight || active.selected
    const color = stateFields.color ?? base.color
    const width =
      stateFields.width ?? (emphasised && base.width != null ? base.width + ACTIVE_LINE_WIDTH_BUMP : base.width)
    const dashed = stateFields.dashed ?? base.dashed
    const opacity = stateFields.opacity ?? base.opacity

    el.style.stroke = color ?? ''
    el.style.strokeWidth = width != null ? String(width) : ''
    el.style.strokeDasharray = dashed ? DASH_PATTERN : ''

    const fallbackColor = color ?? themeLineColor(config().theme, active)
    const markerIds: Record<'start' | 'end', string | null> = { start: null, end: null }
    const used: string[] = []
    const ring: { start: ResolvedMarker | null; end: ResolvedMarker | null } = { start: null, end: null }
    const proxiedAt = proxiedEnds.get(id)
    const fadeKey = resolveDrawOpacity(view.draw, undefined) ? id : null
    for (const position of ['start', 'end'] as const) {
      let merged = mergeMarkerInputs(config().markers?.[position], own?.markers?.[position])
      const onProxied = proxiedAt?.[position] ? view.proxied?.[position] : undefined
      if (onProxied !== undefined) merged = mergeMarkerInputs(merged, onProxied)
      markerIds[position] = ensureMarker(
        position,
        merged ? layered(merged, active) : merged,
        fallbackColor,
        opacity,
        used,
        ring,
        fadeKey,
      )
    }
    rings.set(id, ring)
    connectionMarkers.set(id, used)
    el.style.markerStart = markerIds.start && !hidden.start ? `url(#${markerIds.start})` : ''
    el.style.markerEnd = markerIds.end && !hidden.end ? `url(#${markerIds.end})` : ''
    const draw = draws.get(id)
    if (draw) {
      draw.markerStart = el.style.markerStart
      draw.markerEnd = el.style.markerEnd
    }
    syncMarkerGhost(id, el)

    const tint = applyFlow(id, el, view.animated, width, color, emphasised, opacity)
    const combined = opacity === undefined && tint === undefined ? undefined : (opacity ?? 1) * (tint ?? 1)
    if (draw) draw.baseStrokeOpacity = combined
    el.style.strokeOpacity = combined === undefined ? '' : String(combined)
    if (draw) paintDraw(id)
  }

  function applyFlow(
    id: string,
    el: SVGPathElement,
    animated: ConnectionStyle['animated'],
    lineWidth: number | undefined,
    lineColor: string | undefined,
    emphasised: boolean,
    opacity: number | undefined,
  ): number | undefined {
    const flow = resolveFlow(animated, undefined)
    let overlay = flows.get(id)
    if (!flow) {
      overlay?.remove()
      flows.delete(id)
      return undefined
    }
    if (!overlay) {
      overlay = document.createElementNS(SVG_NS, 'path')
      overlay.setAttribute('class', 'vl-flow')
      overlay.setAttribute('aria-hidden', 'true')
      flows.set(id, overlay)
    }
    const parent = el.parentNode
    if (parent && overlay.previousElementSibling !== el) parent.insertBefore(overlay, el.nextSibling)

    const period = flow.dash + flow.gap
    overlay.setAttribute('d', el.getAttribute('d') ?? '')
    overlay.style.setProperty('--vl-flow-period', `${period}px`)
    const tint = flow.color === undefined
    overlay.classList.toggle('vl-flow--tint', tint)
    overlay.style.stroke = flow.color ?? lineColor ?? ''
    overlay.style.strokeOpacity = opacity === undefined ? '' : String(opacity)
    const draw = draws.get(id)
    if (draw) draw.baseFlowOpacity = opacity
    overlay.style.strokeWidth = String(flowStrokeWidth(flow, lineWidth ?? DEFAULT_LINE_WIDTH))
    overlay.style.strokeDasharray = `${flow.dash} ${flow.gap}`
    overlay.style.animationName = flow.direction === 'backward' ? 'vl-flow-backward' : 'vl-flow-forward'
    overlay.style.animationDuration = `${period / flow.speed}s`
    paintDraw(id)
    return tint ? (emphasised ? FLOW_TINT_BASE_OPACITY_ACTIVE : FLOW_TINT_BASE_OPACITY) : undefined
  }

  function maskHref(mask: SVGMaskElement): string {
    return `url(#${mask.id})`
  }

  function ensureDraw(id: string): DrawState {
    let state = draws.get(id)
    if (state) return state
    const mask = document.createElementNS(SVG_NS, 'mask')
    mask.id = `vl-draw-${instanceId}-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`
    mask.setAttribute('maskUnits', 'userSpaceOnUse')
    mask.setAttribute('maskContentUnits', 'userSpaceOnUse')
    const maskPath = document.createElementNS(SVG_NS, 'path')
    maskPath.setAttribute('class', 'vl-draw-mask')
    maskPath.setAttribute('fill', 'none')
    maskPath.setAttribute('stroke', '#fff')
    maskPath.setAttribute('stroke-width', String(DRAW_MASK_STROKE_WIDTH))
    maskPath.setAttribute('stroke-linecap', 'round')
    maskPath.setAttribute('stroke-linejoin', 'round')
    mask.appendChild(maskPath)
    defs.appendChild(mask)
    const el = paths.get(id)
    const flow = flows.get(id)
    const strokeRaw = el?.style.strokeOpacity
    const flowRaw = flow?.style.strokeOpacity
    state = {
      progress: 1,
      from: 1,
      to: 1,
      duration: 0,
      startedAt: 0,
      raf: null,
      length: 0,
      mask,
      maskPath,
      markerStart: el?.style.markerStart ?? '',
      markerEnd: el?.style.markerEnd ?? '',
      baseStrokeOpacity: !strokeRaw ? undefined : Number(strokeRaw),
      baseFlowOpacity: !flowRaw ? undefined : Number(flowRaw),
      fading: false,
      maskCss: false,
    }
    draws.set(id, state)
    return state
  }

  function cancelDrawFrame(state: DrawState) {
    if (state.raf !== null) {
      cancelAnimationFrame(state.raf)
      state.raf = null
    }
  }

  function applyDrawMarkers(id: string, el: SVGPathElement, state: DrawState) {
    const start = state.progress <= 1e-3 ? '' : state.markerStart
    const end = state.progress < 1 - 1e-3 ? '' : state.markerEnd
    const ghost = ghosts.get(id)
    if (ghost) {
      ghost.style.markerStart = start
      ghost.style.markerEnd = end
    } else {
      el.style.markerStart = start
      el.style.markerEnd = end
    }
  }

  function drawViewOf(id: string) {
    return resolveLines(config().lines, styles.get(id), kinds.get(id))
  }

  function fadeOf(id: string) {
    return resolveDrawOpacity(drawViewOf(id).draw, undefined)
  }

  function resolvedDrawOf(id: string) {
    return resolveDraw(drawViewOf(id).draw, undefined)
  }

  function maskWidthPx(id: string, el: SVGPathElement): number {
    const spec = resolvedDrawOf(id)?.maskWidth ?? DRAW_MASK_STROKE_WIDTH
    if (spec !== 'auto') return spec
    const line = parseFloat(el.style.strokeWidth)
    const width = Number.isFinite(line) && line > 0 ? line : DEFAULT_LINE_WIDTH
    const flow = flows.get(id)
    const flowWidth = flow ? parseFloat(flow.style.strokeWidth) : 0
    const covered = Math.max(width, Number.isFinite(flowWidth) ? flowWidth : 0)
    return autoDrawMaskWidth(covered)
  }

  function rebuildPortIndex() {
    portKeysByConnection.clear()
    for (const [key, input] of portInputs) {
      for (const id of input.connectionIds) {
        let keys = portKeysByConnection.get(id)
        if (!keys) {
          keys = new Set()
          portKeysByConnection.set(id, keys)
        }
        keys.add(key)
      }
    }
  }

  function rebuildLabelIndex() {
    labelKeysByConnection.clear()
    for (const [key, input] of labelInputs) {
      let keys = labelKeysByConnection.get(input.connectionId)
      if (!keys) {
        keys = []
        labelKeysByConnection.set(input.connectionId, keys)
      }
      keys.push(key)
    }
  }

  function connectionFactor(id: string): number {
    const fade = fadeOf(id)
    const state = draws.get(id)
    if (!fade || !state) return 1
    return lerpDrawOpacity(fade.from, fade.to, state.progress)
  }

  function pointFactor(key: string): number {
    const input = portInputs.get(key)
    if (!input?.connectionIds.length) return 1
    let max = 0
    for (const id of input.connectionIds) {
      const factor = connectionFactor(id)
      if (factor > max) max = factor
    }
    return max
  }

  function portsOfConnection(id: string): { key: string; opacity: number }[] {
    const keys = portKeysByConnection.get(id)
    if (!keys?.size) return []
    const result: { key: string; opacity: number }[] = []
    for (const key of keys) result.push({ key, opacity: pointFactor(key) })
    return result
  }

  function drawSnapshot(id: string): { progress: number; opacity: number } | null {
    const state = draws.get(id)
    if (!state) return null
    return { progress: state.progress, opacity: connectionFactor(id) }
  }

  function applyDrawMarkerFade(id: string, factor: number | null) {
    const used = connectionMarkers.get(id)
    if (!used) return
    for (const signature of used) {
      const marker = markerDefs.get(signature)
      if (!marker) continue
      const first = marker.firstElementChild
      let wrap = first instanceof SVGGElement && first.classList.contains('vl-draw-fade') ? first : null
      if (factor === null) {
        wrap?.setAttribute('opacity', '1')
        continue
      }
      if (!wrap) {
        wrap = document.createElementNS(SVG_NS, 'g')
        wrap.setAttribute('class', 'vl-draw-fade')
        while (marker.firstChild) wrap.appendChild(marker.firstChild)
        marker.appendChild(wrap)
      }
      wrap.setAttribute('opacity', String(factor))
    }
  }

  function applyDrawFade(id: string, el: SVGPathElement, state: DrawState, flow: SVGPathElement | undefined) {
    const fade = fadeOf(id)
    const ghost = ghosts.get(id)
    if (!fade) {
      if (state.fading) {
        el.style.strokeOpacity = state.baseStrokeOpacity === undefined ? '' : String(state.baseStrokeOpacity)
        if (flow) flow.style.strokeOpacity = state.baseFlowOpacity === undefined ? '' : String(state.baseFlowOpacity)
        applyDrawMarkerFade(id, null)
        if (ghost) ghost.style.opacity = ''
        state.fading = false
      }
      return
    }
    state.fading = true
    const factor = lerpDrawOpacity(fade.from, fade.to, state.progress)
    el.style.strokeOpacity = String((state.baseStrokeOpacity ?? 1) * factor)
    if (flow) flow.style.strokeOpacity = String((state.baseFlowOpacity ?? 1) * factor)
    applyDrawMarkerFade(id, factor)
    if (ghost) ghost.style.opacity = String(factor)
  }

  function writeMaskMetrics(id: string, el: SVGPathElement, state: DrawState) {
    const width = String(maskWidthPx(id, el))
    if (state.maskPath.getAttribute('stroke-width') !== width) {
      state.maskPath.setAttribute('stroke-width', width)
    }
    if (state.length > 0) state.maskPath.setAttribute('data-vl-length', String(state.length))
    state.maskPath.setAttribute('pathLength', '1')
    state.maskPath.style.strokeDasharray = '1'
    state.maskPath.style.setProperty('--vl-draw-length', '1')
  }

  function writeMaskOffset(state: DrawState, progress: number) {
    const offset = drawRevealOffset(1, progress)
    state.maskPath.style.strokeDashoffset = `${offset}`
    state.maskPath.style.setProperty('--vl-draw-offset', `${offset}`)
  }

  function stopMaskCss(state: DrawState) {
    state.maskCss = false
    state.maskPath.classList.remove('vl-draw-mask--run')
    state.maskPath.style.animation = ''
  }

  function startMaskCss(state: DrawState, from: number, to: number, duration: number, easing: CubicBezier | null) {
    const el = state.maskPath
    el.style.setProperty('--vl-draw-length', '1')
    el.style.setProperty('--vl-draw-from', `${drawRevealOffset(1, from)}`)
    el.style.setProperty('--vl-draw-to', `${drawRevealOffset(1, to)}`)
    el.style.setProperty('--vl-draw-duration', `${duration}ms`)
    el.style.setProperty('--vl-draw-easing', formatDrawEasing(easing))
    writeMaskOffset(state, from)
    el.classList.remove('vl-draw-mask--run')
    el.style.animation = 'none'
    void el.getBoundingClientRect()
    el.style.animation = ''
    el.classList.add('vl-draw-mask--run')
    state.maskCss = true
  }

  function rawDrawTime(state: DrawState, now: number): number {
    if (state.duration <= 0) return 1
    if (state.maskCss) {
      const currentTime = state.maskPath.getAnimations?.()[0]?.currentTime
      if (currentTime != null && Number.isFinite(Number(currentTime))) {
        return Math.min(1, Math.max(0, Number(currentTime) / state.duration))
      }
    }
    return Math.min(1, Math.max(0, (now - state.startedAt) / state.duration))
  }

  function snapshotDrawProgress(id: string, state: DrawState, now: number) {
    if (state.duration <= 0) return
    const raw = rawDrawTime(state, now)
    const elapsed = raw * state.duration
    const options = resolvedDrawOf(id)
    state.progress = computeDrawProgress(
      state.from,
      state.to,
      raw,
      elapsed,
      state.duration,
      options?.easing ?? null,
      options?.fps ?? null,
    )
  }

  function paintDraw(id: string) {
    const el = paths.get(id)
    const state = draws.get(id)
    if (!el || !state) return
    const done = state.raf === null && state.progress >= 1 - 1e-4
    const flow = flows.get(id)
    applyDrawFade(id, el, state, flow)
    applyDrawPorts(id)
    applyDrawLabels(id)
    handlers.onDrawPaint?.({
      id,
      progress: state.progress,
      opacity: connectionFactor(id),
      ports: portsOfConnection(id),
    })
    if (done) {
      stopMaskCss(state)
      el.removeAttribute('mask')
      flow?.removeAttribute('mask')
      applyDrawMarkers(id, el, state)
      return
    }
    el.setAttribute('mask', maskHref(state.mask))
    flow?.setAttribute('mask', maskHref(state.mask))
    writeMaskMetrics(id, el, state)
    if (!state.maskCss || state.raf === null) writeMaskOffset(state, state.progress)
    applyDrawMarkers(id, el, state)
  }

  function syncDrawPath(id: string) {
    const el = paths.get(id)
    const state = draws.get(id)
    if (!el || !state) return
    const d = el.getAttribute('d') ?? ''
    state.maskPath.setAttribute('d', d)
    const length = pathLengthOf(el) || pathLengthOf(state.maskPath)
    state.length = length
    paintDraw(id)
  }

  function startDraw(id: string, to: number, duration: number): boolean {
    if (!paths.has(id)) return false
    const state = ensureDraw(id)
    cancelDrawFrame(state)
    stopMaskCss(state)
    const from = state.progress
    const reduced = prefersReducedMotion() ? 0 : Math.max(0, duration)
    state.from = from
    state.to = to
    state.duration = reduced
    state.startedAt = performance.now()
    syncDrawPath(id)
    if (reduced <= 0 || from === to) {
      state.progress = to
      paintDraw(id)
      return true
    }
    const options = resolvedDrawOf(id)
    const useCss = canCssAnimateDraw(state.maskPath) && options?.fps == null
    if (useCss) startMaskCss(state, from, to, reduced, options?.easing ?? null)
    const tick = (now: number) => {
      const raw = rawDrawTime(state, now)
      const elapsed = state.maskCss ? raw * state.duration : now - state.startedAt
      const live = resolvedDrawOf(id)
      state.progress = computeDrawProgress(
        state.from,
        state.to,
        raw,
        elapsed,
        state.duration,
        live?.easing ?? null,
        live?.fps ?? null,
      )
      paintDraw(id)
      if (raw < 1) state.raf = requestAnimationFrame(tick)
      else {
        state.raf = null
        state.progress = state.to
        stopMaskCss(state)
        paintDraw(id)
      }
    }
    state.raf = requestAnimationFrame(tick)
    paintDraw(id)
    return true
  }

  function durationOf(id: string): number {
    const view = resolveLines(config().lines, styles.get(id), kinds.get(id))
    return resolveDrawDuration(view.draw, undefined)
  }

  function playDraw(id: string): boolean {
    if (!paths.has(id)) return false
    const state = draws.get(id)
    const idleAtEnd = !state || (state.raf === null && state.progress >= 1 - 1e-4)
    if (idleAtEnd) {
      const next = ensureDraw(id)
      cancelDrawFrame(next)
      next.progress = 0
    }
    return startDraw(id, 1, durationOf(id))
  }

  function reverseDraw(id: string): boolean {
    return startDraw(id, 0, durationOf(id))
  }

  function pauseDraw(id: string): boolean {
    const state = draws.get(id)
    if (!state || !paths.has(id)) return false
    if (state.raf !== null) snapshotDrawProgress(id, state, performance.now())
    cancelDrawFrame(state)
    stopMaskCss(state)
    paintDraw(id)
    return true
  }

  function restartDraw(id: string): boolean {
    if (!paths.has(id)) return false
    const state = ensureDraw(id)
    cancelDrawFrame(state)
    state.progress = 0
    return startDraw(id, 1, durationOf(id))
  }

  function dropDraw(id: string) {
    const state = draws.get(id)
    if (!state) return
    cancelDrawFrame(state)
    stopMaskCss(state)
    state.mask.remove()
    draws.delete(id)
  }

  function activeEndpointKeys(): Set<string> {
    const keys = new Set<string>()
    for (const id of [...activeIds, ...highlightedIds]) {
      const endpoints = endpointKeys.get(id)
      if (endpoints?.from) keys.add(endpoints.from)
      if (endpoints?.to) keys.add(endpoints.to)
    }
    return keys
  }

  function hiddenEnds(id: string, active: boolean, activeKeys: Set<string>) {
    const endpoints = endpointKeys.get(id)
    return {
      start: Boolean(endpoints?.fromClipped) || (!active && Boolean(endpoints?.from && activeKeys.has(endpoints.from))),
      end: Boolean(endpoints?.toClipped) || (!active && Boolean(endpoints?.to && activeKeys.has(endpoints.to))),
    }
  }

  function raiseActivePaths() {
    for (const id of [...selectedIds, ...highlightedIds, ...activeIds]) {
      const el = paths.get(id)
      if (!el) continue
      const host = el.ownerSVGElement
      if (!host) continue
      const flow = flows.get(id)
      if (host === svg) {
        const anchor = svg.querySelector('.vl-port') ?? labelsLayer
        host.insertBefore(el, anchor)
        if (flow) host.insertBefore(flow, anchor)
        const ghost = ghosts.get(id)
        if (ghost) host.insertBefore(ghost, anchor)
      } else {
        host.appendChild(el)
        if (flow) host.appendChild(flow)
      }
    }
  }

  function configureHit(id: string, hit: SVGPathElement) {
    const label = ariaLabels.get(id)
    hit.style.cursor = selectable() || hoverEnabled(id) ? 'pointer' : ''
    if (selectable()) {
      hit.removeAttribute('aria-hidden')
      hit.setAttribute('tabindex', '0')
      hit.setAttribute('role', 'button')
      hit.setAttribute('aria-pressed', String(selectedIds.has(id)))
      if (label) hit.setAttribute('aria-label', label)
    } else {
      hit.setAttribute('aria-hidden', 'true')
      hit.removeAttribute('tabindex')
      hit.removeAttribute('role')
      hit.removeAttribute('aria-pressed')
      hit.removeAttribute('aria-label')
    }
  }

  function portStyleOf(input: SvgPortInput | undefined, active: ActiveStates): PortStyle {
    const ports = config().ports
    let style: PortStyle = layered(ports, active)
    if (!input) return style
    if (input.role === 'source' || input.role === 'target') {
      style = { ...style, ...layered(ports?.[input.role], active) }
    }
    if (input.connected && ports?.connected) style = { ...style, ...ports.connected }
    if (input.style) style = { ...style, ...input.style }
    if (ports?.sync === 'marker' && input.ends && input.connectionIds.length > 0) {
      const marker = rings.get(input.connectionIds[0]!)?.[input.ends[0] ?? 'end']
      if (marker) {
        style = {
          ...style,
          ...(marker.strokeColor ? { stroke: marker.strokeColor, strokeWidth: marker.strokeWidth } : {}),
          ...(marker.opacity !== undefined ? { opacity: marker.opacity } : {}),
        }
      }
    }
    if (input.state) style = { ...style, ...ports?.connect?.[input.state] }
    if (input.opacity !== undefined && input.opacity < 1)
      style = { ...style, opacity: (style.opacity ?? 1) * input.opacity }
    return style
  }

  function paintPort(key: string, el: SVGCircleElement) {
    const input = portInputs.get(key)
    const active = statesForAny(input?.connectionIds ?? [])
    const portStyle = portStyleOf(input, active)
    const factor = pointFactor(key)
    const extras = input
      ? [
          input.role ?? '',
          input.connected ? 1 : 0,
          input.state ?? '',
          input.className ?? '',
          input.opacity ?? '',
          portStyle.radius ?? '',
          portStyle.fill ?? '',
          portStyle.stroke ?? '',
          portStyle.strokeWidth ?? '',
          portStyle.opacity ?? '',
          factor,
        ].join(',')
      : ''
    const paintKey = `${configVersion}|${stateBits(active)}|${extras}`
    if (portPaintKeys.get(key) === paintKey) return
    portPaintKeys.set(key, paintKey)
    if (input && (input.role || input.connected || input.className || input.state)) {
      el.setAttribute(
        'class',
        [
          'vl-port',
          input.role ? `vl-port--${input.role}` : '',
          input.connected ? 'vl-port--connected' : '',
          input.state ? `vl-port--${input.state}` : '',
          input.className ?? '',
        ]
          .filter(Boolean)
          .join(' '),
      )
    }
    setStyle(el, 'r', portStyle.radius != null ? `${portStyle.radius}px` : undefined)
    setStyle(el, 'fill', portStyle.fill)
    setStyle(el, 'stroke', portStyle.stroke)
    setStyle(el, 'stroke-width', portStyle.strokeWidth)
    const opacity = factor >= 1 - 1e-4 ? portStyle.opacity : (portStyle.opacity ?? 1) * factor
    setStyle(el, 'opacity', opacity)
  }

  function applyDrawPorts(id: string) {
    if (!fadeOf(id)) return
    const keys = portKeysByConnection.get(id)
    if (!keys) return
    for (const key of keys) {
      const el = ports.get(key)
      if (el) paintPort(key, el)
    }
  }

  function labelPaintKey(input: SvgLabelInput): string {
    const active = statesFor(input.connectionId)
    const factor = connectionFactor(input.connectionId)
    const hidden = !labelReached(input)
    return [
      configVersion,
      stateBits(active),
      input.text,
      input.className ?? '',
      input.point.x,
      input.point.y,
      input.rotation,
      input.along ?? '',
      factor,
      hidden ? 1 : 0,
    ].join('|')
  }

  function labelReached(input: SvgLabelInput): boolean {
    if (!fadeOf(input.connectionId)) return true
    const state = draws.get(input.connectionId)
    if (!state) return true
    return state.progress + 1e-4 >= (input.along ?? 0.5)
  }

  function labelStyleFor(input: SvgLabelInput) {
    return layered(config().labels, statesFor(input.connectionId))
  }

  function textSizeKey(input: SvgLabelInput, fontSize: number | undefined): string {
    return `${input.text}|${input.className ?? ''}|${fontSize ?? ''}`
  }

  function writeLabelStyle(input: SvgLabelInput, g: SVGGElement) {
    const labelStyle = labelStyleFor(input)
    const rect = g.firstElementChild as SVGRectElement
    const text = g.lastElementChild as SVGTextElement

    g.setAttribute('class', input.className ? `vl-label ${input.className}` : 'vl-label')
    if (text.textContent !== input.text) text.textContent = input.text
    setStyle(rect, 'fill', labelStyle.background)
    setStyle(rect, 'stroke', labelStyle.border)
    setStyle(text, 'fill', labelStyle.color)
    const factor = connectionFactor(input.connectionId)
    const reached = labelReached(input)
    const opacity = !reached ? 0 : factor >= 1 - 1e-4 ? labelStyle.opacity : (labelStyle.opacity ?? 1) * factor
    setStyle(g, 'opacity', opacity)
    setStyle(text, 'font-size', labelStyle.fontSize != null ? `${labelStyle.fontSize}px` : undefined)
    return labelStyle
  }

  function applyDrawLabels(id: string) {
    if (!fadeOf(id)) return
    const keys = labelKeysByConnection.get(id)
    if (keys?.length) paintLabels(keys)
  }

  function writeLabelBox(input: SvgLabelInput, g: SVGGElement, size: { width: number; height: number }) {
    const labelStyle = labelStyleFor(input)
    const rect = g.firstElementChild as SVGRectElement
    const fontSize = labelStyle.fontSize ?? LABEL_FONT_SIZE
    const width = size.width || input.text.length * LABEL_FALLBACK_CHAR_WIDTH * (fontSize / LABEL_FONT_SIZE)
    const height = size.height || fontSize
    const boxWidth = width + (labelStyle.paddingX ?? LABEL_PADDING_X) * 2
    const boxHeight = height + (labelStyle.paddingY ?? LABEL_PADDING_Y) * 2
    rect.setAttribute('x', String(-boxWidth / 2))
    rect.setAttribute('y', String(-boxHeight / 2))
    rect.setAttribute('width', String(boxWidth))
    rect.setAttribute('height', String(boxHeight))
    rect.setAttribute('rx', String(boxHeight / 2))
    g.setAttribute('transform', `translate(${input.point.x} ${input.point.y}) rotate(${input.rotation})`)
  }

  function paintLabels(keys: string[]) {
    const pending: { key: string; input: SvgLabelInput; g: SVGGElement; sizeKey: string }[] = []
    for (const key of keys) {
      const input = labelInputs.get(key)
      const g = labelEls.get(key)
      if (!input || !g) continue
      const paintKey = labelPaintKey(input)
      if (labelKeys.get(key) === paintKey) continue
      labelKeys.set(key, paintKey)
      const labelStyle = writeLabelStyle(input, g)
      pending.push({ key, input, g, sizeKey: textSizeKey(input, labelStyle.fontSize) })
    }
    for (const entry of pending) {
      if (textSizes.has(entry.sizeKey)) continue
      textSizes.set(entry.sizeKey, measureText(entry.g.lastElementChild as SVGTextElement))
    }
    for (const entry of pending) writeLabelBox(entry.input, entry.g, textSizes.get(entry.sizeKey)!)
  }

  function refreshConnection(id: string, el: SVGPathElement, activeKeys: Set<string>): boolean {
    const hit = hits.get(id)
    const active = activeIds.has(id) || highlightedIds.has(id)
    const hidden = hiddenEnds(id, active, activeKeys)
    const states = statesFor(id)
    const key = [
      configVersion,
      styleToken(id),
      stateBits(states),
      hidden.start ? 1 : 0,
      hidden.end ? 1 : 0,
      hoverableFlags.get(id) ?? '',
      linePlane(id),
      config().stacking?.markers ?? '',
      selectable() ? 1 : 0,
      ariaLabels.get(id) ?? '',
      kinds.get(id) ?? '',
      proxiedEnds.get(id)?.start ? 1 : 0,
      proxiedEnds.get(id)?.end ? 1 : 0,
    ].join('|')
    if (appearanceKeys.get(id) === key) return false
    appearanceKeys.set(id, key)
    el.classList.toggle('vl-connection--active', active)
    el.classList.toggle('vl-connection--selected', states.selected)
    el.classList.toggle('vl-connection--focus', states.focus)
    const label = ariaLabels.get(id)
    if (label) el.setAttribute('aria-label', label)
    if (hit) configureHit(id, hit)
    applyConnectionAppearance(id, el, hidden)
    return true
  }

  function applyAll() {
    const activeKeys = activeEndpointKeys()
    for (const [id, el] of paths) {
      if (selectable()) hits.get(id)?.setAttribute('aria-pressed', String(selectedIds.has(id)))
      refreshConnection(id, el, activeKeys)
    }
    for (const [key, el] of ports) paintPort(key, el)
    paintLabels([...labelEls.keys()])
    raiseActivePaths()
  }

  function resize(width: number, height: number) {
    lastWidth = width
    lastHeight = height
    svg.setAttribute('width', String(width))
    svg.setAttribute('height', String(height))
    if (underlaySvg) {
      underlaySvg.setAttribute('width', String(width))
      underlaySvg.setAttribute('height', String(height))
    }
  }

  function updateLabels(inputs: SvgLabelInput[]) {
    const keys = new Set(inputs.map((input) => input.key))
    for (const [key, g] of labelEls) {
      if (!keys.has(key)) {
        g.remove()
        labelEls.delete(key)
        labelInputs.delete(key)
        labelKeys.delete(key)
      }
    }
    for (const input of inputs) {
      labelInputs.set(input.key, input)
      if (!labelEls.has(input.key)) {
        const g = document.createElementNS(SVG_NS, 'g')
        g.appendChild(document.createElementNS(SVG_NS, 'rect')).setAttribute('class', 'vl-label-bg')
        g.appendChild(document.createElementNS(SVG_NS, 'text')).setAttribute('class', 'vl-label-text')
        labelsLayer.appendChild(g)
        labelEls.set(input.key, g)
      }
    }
    rebuildLabelIndex()
    paintLabels(inputs.map((input) => input.key))
  }

  function createConnection(id: string): SVGPathElement {
    const el = document.createElementNS(SVG_NS, 'path')
    el.setAttribute('class', 'vl-connection')
    el.setAttribute('role', 'img')
    paths.set(id, el)
    insertInto(lineHost(id), el)

    const hit = document.createElementNS(SVG_NS, 'path')
    hit.setAttribute('class', 'vl-connection-hit')
    hit.addEventListener('pointerenter', (event) => handlers.onConnectionEnter?.(id, event))
    hit.addEventListener('pointerleave', (event) => handlers.onConnectionLeave?.(id, event))
    hit.addEventListener('click', (event) => handlers.onConnectionClick?.(id, event as unknown as PointerEvent))
    hit.addEventListener('keydown', (event) => {
      if (selectable()) handlers.onConnectionKeydown?.(id, event)
    })
    hit.addEventListener('focus', () => {
      if (!selectable()) return
      focusedIds.add(id)
      applyAll()
    })
    hit.addEventListener('blur', () => {
      if (!focusedIds.delete(id)) return
      applyAll()
    })
    insertInto(lineHost(id), hit)
    hits.set(id, hit)
    configureHit(id, hit)
    return el
  }

  function removeConnectionElements(id: string) {
    paths.get(id)?.remove()
    paths.delete(id)
    hits.get(id)?.remove()
    hits.delete(id)
    flows.get(id)?.remove()
    flows.delete(id)
    ghosts.get(id)?.remove()
    ghosts.delete(id)
    dropDraw(id)
    styles.delete(id)
    styleKeys.delete(id)
    ariaLabels.delete(id)
    hoverableFlags.delete(id)
    focusedIds.delete(id)
    proxiedIds.delete(id)
    endpointKeys.delete(id)
    lastD.delete(id)
    appearanceKeys.delete(id)
    connectionMarkers.delete(id)
    kinds.delete(id)
    proxiedEnds.delete(id)
    rings.delete(id)
  }

  function syncPorts(nextPorts: SvgPortInput[]) {
    const nextPortKeys = new Set(nextPorts.map((port) => port.key))
    for (const [key, el] of ports) {
      if (!nextPortKeys.has(key)) {
        el.remove()
        ports.delete(key)
        portInputs.delete(key)
        portPaintKeys.delete(key)
      }
    }
    for (const input of nextPorts) {
      portInputs.set(input.key, input)
      let el = ports.get(input.key)
      if (!el) {
        el = document.createElementNS(SVG_NS, 'circle')
        el.setAttribute('class', 'vl-port')
        insertInto(portHost(input), el)
        ports.set(input.key, el)
      } else {
        const host = portHost(input)
        if (el.ownerSVGElement !== host) insertInto(host, el)
      }
      el.setAttribute('cx', String(input.point.x))
      el.setAttribute('cy', String(input.point.y))
      paintPort(input.key, el)
    }
    rebuildPortIndex()
  }

  function update(nextPaths: SvgPathInput[], nextPorts: SvgPortInput[], nextLabels: SvgLabelInput[] = []): number {
    drawnLastUpdate = 0
    const nextPathIds = new Set(nextPaths.map((path) => path.id))
    for (const id of [...paths.keys()]) {
      if (!nextPathIds.has(id)) removeConnectionElements(id)
    }
    for (const input of nextPaths) {
      endpointKeys.set(input.id, {
        from: input.fromKey,
        to: input.toKey,
        fromClipped: input.fromClipped,
        toClipped: input.toClipped,
      })
      styles.set(input.id, input.style)
      styleKeys.set(input.id, input.styleKey)
      hoverableFlags.set(input.id, input.hoverable)
      if (input.ariaLabel) ariaLabels.set(input.id, input.ariaLabel)
      if (input.proxied) proxiedIds.add(input.id)
      else proxiedIds.delete(input.id)
      kinds.set(input.id, input.kind)
      if (input.proxiedStart || input.proxiedEnd) {
        proxiedEnds.set(input.id, { start: Boolean(input.proxiedStart), end: Boolean(input.proxiedEnd) })
      } else {
        proxiedEnds.delete(input.id)
      }
    }
    syncUnderlay()
    pruneHovered()
    const activeKeys = activeEndpointKeys()
    for (const input of nextPaths) {
      const created = !paths.has(input.id)
      const autoplay = created
        ? resolveDraw(resolveLines(config().lines, input.style, input.kind).draw, undefined)
        : null
      if (autoplay) {
        const state = ensureDraw(input.id)
        state.progress = 0
      }
      const el = paths.get(input.id) ?? createConnection(input.id)
      let drawn = created
      if (lastD.get(input.id) !== input.d) {
        lastD.set(input.id, input.d)
        el.setAttribute('d', input.d)
        hits.get(input.id)?.setAttribute('d', input.d)
        flows.get(input.id)?.setAttribute('d', input.d)
        ghosts.get(input.id)?.setAttribute('d', input.d)
        syncDrawPath(input.id)
        drawn = true
      }
      placeConnection(input.id)
      if (refreshConnection(input.id, el, activeKeys)) drawn = true
      if (autoplay) startDraw(input.id, 1, autoplay.duration)
      if (drawn) drawnLastUpdate++
    }
    raiseActivePaths()

    const usedMarkers = new Set<string>()
    for (const signatures of connectionMarkers.values()) for (const signature of signatures) usedMarkers.add(signature)
    for (const [signature, el] of markerDefs) {
      if (!usedMarkers.has(signature)) {
        el.remove()
        markerDefs.delete(signature)
      }
    }

    syncPorts(nextPorts)
    syncUnderlay()

    updateLabels(nextLabels)
    return drawnLastUpdate
  }

  function applyConfig() {
    configVersion++
    textSizes.clear()
    syncUnderlay()
    applyTheme()
    pruneHovered()
    for (const [id, hit] of hits) configureHit(id, hit)
    if (!selectable() && focusedIds.size > 0) focusedIds = new Set()
    applyAll()
    repaintHandles()
  }

  function setHoveredConnections(ids: Iterable<string>) {
    activeIds = new Set([...ids].filter(hoverEnabled))
    applyAll()
  }

  function setHighlightedConnections(ids: Iterable<string>) {
    highlightedIds = new Set(ids)
    applyAll()
  }

  function setSelectedConnections(ids: Iterable<string>) {
    selectedIds = new Set(ids)
    applyAll()
  }

  function ensureHandlesLayer(): SVGGElement {
    if (!handlesLayer) {
      ensureConnectStyle()
      handlesLayer = document.createElementNS(SVG_NS, 'g')
      handlesLayer.setAttribute('class', 'vl-handles')
      svg.appendChild(handlesLayer)
    }
    return handlesLayer
  }

  let handleInputs = new Map<string, SvgHandleInput>()

  function paintHandleDot(dot: SVGCircleElement, input: SvgHandleInput) {
    const stateStyle = input.state ? config().ports?.connect?.[input.state] : undefined
    dot.setAttribute('class', handleClass(input))
    setStyle(dot, 'r', stateStyle?.radius != null ? `${stateStyle.radius}px` : undefined)
    setStyle(dot, 'fill', stateStyle?.fill)
    setStyle(dot, 'stroke', stateStyle?.stroke)
    setStyle(dot, 'stroke-width', stateStyle?.strokeWidth)
    setStyle(dot, 'opacity', stateStyle?.opacity)
    setStyle(dot, 'display', input.covered ? 'none' : undefined)
  }

  function handleClass(input: SvgHandleInput): string {
    return [
      'vl-handle',
      input.visible || input.state ? 'vl-handle--visible' : '',
      input.state ? `vl-handle--${input.state}` : '',
    ]
      .filter(Boolean)
      .join(' ')
  }

  function handleKey(input: SvgHandleInput): string {
    return [
      configVersion,
      input.point.x,
      input.point.y,
      input.radius,
      input.state ?? '',
      input.visible ? 1 : 0,
      input.covered ? 1 : 0,
      input.opacity ?? '',
    ].join('|')
  }

  function setHandles(inputs: SvgHandleInput[]) {
    if (inputs.length === 0 && !handlesLayer) return
    const layer = ensureHandlesLayer()
    const keys = new Set(inputs.map((input) => input.key))
    for (const [key, els] of handleEls) {
      if (!keys.has(key)) {
        els.group.remove()
        handleEls.delete(key)
        handleKeys.delete(key)
        handleInputs.delete(key)
      }
    }
    for (const input of inputs) {
      handleInputs.set(input.key, input)
      let els = handleEls.get(input.key)
      if (!els) {
        const group = document.createElementNS(SVG_NS, 'g')
        group.setAttribute('class', 'vl-handle-group')
        group.setAttribute('data-vl-handle', input.key)
        const hit = document.createElementNS(SVG_NS, 'circle')
        hit.setAttribute('class', 'vl-handle-hit')
        hit.setAttribute('aria-hidden', 'true')
        const dot = document.createElementNS(SVG_NS, 'circle')
        group.append(hit, dot)
        const key = input.key
        hit.addEventListener('pointerdown', (event) => handlers.onHandlePointerDown?.(key, event))
        hit.addEventListener('click', (event) => handlers.onHandleClick?.(key, event))
        layer.appendChild(group)
        els = { group, hit, dot }
        handleEls.set(input.key, els)
      }
      const nextKey = handleKey(input)
      if (handleKeys.get(input.key) === nextKey) continue
      handleKeys.set(input.key, nextKey)
      els.group.setAttribute('transform', `translate(${input.point.x} ${input.point.y})`)
      els.hit.setAttribute('r', String(input.radius))
      setStyle(els.group, 'opacity', input.opacity !== undefined && input.opacity < 1 ? input.opacity : undefined)
      paintHandleDot(els.dot, input)
    }
  }

  function repaintHandles() {
    handleKeys.clear()
    setHandles([...handleInputs.values()])
  }

  function clearHandles() {
    for (const els of handleEls.values()) els.group.remove()
    handleEls.clear()
    handleKeys.clear()
    handleInputs = new Map()
  }

  function setPreview(d: string | null, validity: 'valid' | 'invalid' | null = null) {
    if (d === null) {
      previewPath?.remove()
      previewPath = null
      return
    }
    if (!previewPath) {
      ensureConnectStyle()
      previewPath = document.createElementNS(SVG_NS, 'path')
      previewPath.setAttribute('aria-hidden', 'true')
      svg.appendChild(previewPath)
    }
    previewPath.setAttribute('class', `vl-connect-preview${validity ? ` vl-connect-preview--${validity}` : ''}`)
    previewPath.setAttribute('d', d)
  }

  function stylePreview(apply: (el: SVGPathElement) => void) {
    if (previewPath) apply(previewPath)
  }

  function setDim(value: number | null) {
    for (const el of [svg, underlaySvg]) {
      if (!el) continue
      el.classList.toggle('vl-svg--dim', value !== null)
      if (value === null) el.style.removeProperty('--vl-connect-dim')
      else el.style.setProperty('--vl-connect-dim', String(value))
    }
    if (value !== null) ensureConnectStyle()
  }

  function announce(text: string) {
    if (!liveRegion) {
      liveRegion = document.createElement('div')
      liveRegion.className = 'vl-live'
      liveRegion.setAttribute('aria-live', 'polite')
      liveRegion.setAttribute('role', 'status')
      container.appendChild(liveRegion)
    }
    liveRegion.textContent = text
  }

  function removeLiveRegion() {
    liveRegion?.remove()
    liveRegion = null
  }

  function destroy() {
    svg.remove()
    underlaySvg?.remove()
    underlaySvg = null
    liveRegion?.remove()
    liveRegion = null
    handlesLayer = null
    previewPath = null
    paths.clear()
    hits.clear()
    flows.clear()
    ghosts.clear()
    labelEls.clear()
    labelInputs.clear()
    labelKeys.clear()
    ports.clear()
    portInputs.clear()
    portPaintKeys.clear()
    portKeysByConnection.clear()
    labelKeysByConnection.clear()
    markerDefs.clear()
    styles.clear()
    styleKeys.clear()
    ariaLabels.clear()
    hoverableFlags.clear()
    endpointKeys.clear()
    lastD.clear()
    appearanceKeys.clear()
    connectionMarkers.clear()
    kinds.clear()
    proxiedEnds.clear()
    rings.clear()
    handleEls.clear()
    handleKeys.clear()
    handleInputs.clear()
    textSizes.clear()
    for (const id of [...draws.keys()]) dropDraw(id)
  }

  applyTheme()

  return {
    resize,
    update,
    syncPorts,
    applyConfig,
    setHoveredConnections,
    setHighlightedConnections,
    setSelectedConnections,
    setHandles,
    clearHandles,
    setPreview,
    stylePreview,
    setDim,
    announce,
    removeLiveRegion,
    contains: (node: Node) => svg.contains(node) || Boolean(underlaySvg?.contains(node)),
    setUnderlay,
    playDraw,
    reverseDraw,
    pauseDraw,
    restartDraw,
    drawSnapshot,
    portPointFactor: pointFactor,
    destroy,
  }
}
