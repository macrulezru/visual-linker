import { VLConnectionCurveEnum, VLMarkerShapeEnum, VLFixedSideEnum, VLOrientEnum } from './enums'
import type { Point } from './geometry'

export type FixedSide = `${VLFixedSideEnum.TOP | VLFixedSideEnum.RIGHT | VLFixedSideEnum.BOTTOM | VLFixedSideEnum.LEFT}`
export type PortSide = FixedSide | `${VLFixedSideEnum.AUTO}`

export type ConnectRole = 'source' | 'target' | 'both' | false

/**
 * Extra shift of a port's attachment point, after `offset` along the side
 * and before `clearance` / `endGap`.
 *
 * A number is outward along the resolved side's normal (negative = inward).
 * `{ x, y }` is a CSS-pixel shift in the same space as the layout points.
 */
export type EdgeNudge = number | { x?: number; y?: number }

export interface PortDescriptor {
  id: string
  connect?: ConnectRole
  ariaLabel?: string
  style?: PortStyle
  className?: string
  target?: string | HTMLElement
  side?: PortSide | FixedSide[]
  offset?: number
  /** Strongest `nudge` layer — see `PortsConfig.nudge`. */
  nudge?: EdgeNudge
  anchorBlockId?: string
  anchorEl?: HTMLElement
  spread?: PortSpread
}

export interface PortSpreadOptions {
  gap?: number
  padding?: number
}

export type PortSpread = boolean | PortSpreadOptions

export interface DragBoundsInset {
  top?: number
  right?: number
  bottom?: number
  left?: number
}

export type DragBounds = 'container' | HTMLElement | DragBoundsInset

/**
 * Block-to-block collision while dragging.
 * `false` — this block does not collide (and is not an obstacle).
 * `true` — collide with `DEFAULT_BLOCK_GAP`.
 * `{ gap }` — collide, keeping at least `gap` px of air.
 */
export type CollisionOption =
  | boolean
  | {
      gap?: number
    }

/** Paint plane relative to the blocks. `'over'` is the historical default. */
export type StackingPlane = 'over' | 'under'

/**
 * Instance-wide paint order. Each field defaults to `'over'`.
 * Per-connection `ConnectionStyle.stacking` overrides `lines`.
 * Per-block `BlockDescriptor.stacking.ports` overrides `ports`.
 */
export interface StackingConfig {
  /** Connector strokes and flow animation. */
  lines?: StackingPlane
  /** Port dots. */
  ports?: StackingPlane
  /** Endpoint markers. When lines are `'under'`, `'over'` lifts markers onto the front overlay. */
  markers?: StackingPlane
}

export interface BlockStacking {
  ports?: StackingPlane
}

export interface BlockDescriptor {
  id: string
  el: HTMLElement
  connect?: ConnectRole
  ports?: PortDescriptor[]
  draggable?: boolean
  dragHandle?: string | HTMLElement
  dragBounds?: DragBounds
  /** Overrides `blocks.drag.collision` for this block. */
  collision?: CollisionOption
  portSpread?: PortSpread
  highlightable?: boolean
  stacking?: BlockStacking
  /** Default `nudge` for every port on this block. Port `nudge` wins. */
  nudge?: EdgeNudge
  /**
   * Default stroke opacity for connections **from** this block.
   * Weaker than `ConnectionDescriptor.style.opacity`, stronger than `lines.opacity`.
   */
  opacity?: number
}

export type ConnectionCurve =
  `${VLConnectionCurveEnum.BEZIER | VLConnectionCurveEnum.STRAIGHT | VLConnectionCurveEnum.SMOOTHSTEP}`

export type MarkerShape =
  `${VLMarkerShapeEnum.CIRCLE | VLMarkerShapeEnum.SQUARE | VLMarkerShapeEnum.DIAMOND | VLMarkerShapeEnum.ARROW}`

export type VisualState = 'proxied' | 'highlight' | 'hover' | 'selected' | 'focus'

export type Stateful<T> = T & {
  proxied?: Partial<T>
  highlight?: Partial<T>
  hover?: Partial<T>
  selected?: Partial<T>
  focus?: Partial<T>
}

export interface MarkerArrowConfig {
  color?: string
  gap?: number
}

export interface MarkerStyle {
  shape?: MarkerShape
  size?: number
  color?: string
  strokeColor?: string
  strokeWidth?: number
  opacity?: number
  className?: string
  units?: 'stroke' | 'px'
  svg?: string
  orient?: `${VLOrientEnum.AUTO | VLOrientEnum.FIXED}`
  arrow?: boolean | MarkerArrowConfig
}

export type MarkerConfig = Stateful<MarkerStyle>

export type MarkerInput = false | MarkerShape | MarkerConfig

export interface MarkerSizes {
  circle?: number
  square?: number
  diamond?: number
  arrow?: number
}

export interface MarkersConfig {
  start?: MarkerInput
  end?: MarkerInput
  sizes?: MarkerSizes
}

export interface LineStyle {
  color?: string
  width?: number
  dashed?: boolean
  /**
   * Static stroke opacity, 0..1. Independent of `draw` — a connector can be
   * translucent without a grow/shrink animation. Layers, weakest to strongest:
   * `lines.opacity` → source `BlockDescriptor.opacity` → `style.opacity`.
   */
  opacity?: number
}

export interface ConnectionFlow {
  speed?: number
  direction?: 'forward' | 'backward'
  shape?: 'dashes' | 'dots'
  dash?: number
  gap?: number
  color?: string
  width?: number
}

/**
 * Start and end opacity of a draw fade. Off unless `ConnectionDraw.opacity` is set.
 * `true` is `{ from: 0, to: 1 }`.
 */
export interface ConnectionDrawOpacity {
  /** Opacity at the start of the animation (progress 0). Default 0. Clamped to 0..1. */
  from?: number
  /** Opacity at the end of the animation (progress 1). Default 1. Clamped to 0..1. */
  to?: number
}

/** Grow/shrink a connector from source to target. Off unless requested. */
export type ConnectionDrawEasing = string | { x1: number; y1: number; x2: number; y2: number }

export interface ConnectionDraw {
  /** Full grow or shrink time, milliseconds. Default 400. */
  duration?: number
  /**
   * Fade the visible stroke, flow, markers, port dots, and engine labels
   * with draw progress. Vue overlay slots receive the same multiplier as
   * `opacity`. Off unless requested. `true` is `{ from: 0, to: 1 }`.
   * `{ from, to }` are first-class start (progress 0) and end (progress 1)
   * opacities, clamped 0..1, and merge field-by-field like other style fields.
   * `false` on a connection opts out of a group-level setting.
   * Independent of static `LineStyle.opacity`, which the fade multiplies.
   * The hit path is not faded.
   */
  opacity?: boolean | ConnectionDrawOpacity
  /**
   * Maps raw time 0..1 → progress 0..1. Omit = linear (0.5.3).
   * CSS `cubic-bezier(x1, y1, x2, y2)` string, or `{ x1, y1, x2, y2 }`.
   * `linear` / omit are equivalent. Invalid string → linear + a dev warning.
   */
  easing?: ConnectionDrawEasing
  /**
   * Mask stroke width in px. Omit = 64 (0.5.3).
   * `'auto'` = enough to cover the current line width
   * (`max(width * 8, 8)`), so an 80–200px edge does not get a ~32px
   * along-path cap.
   */
  maskWidth?: number | 'auto'
  /**
   * Optional artistic stepping. Omit / 0 / ≥ display refresh = every rAF
   * (0.5.3). Positive N below refresh quantizes visual progress to N
   * updates per second (stop-motion). Not a performance budget — do not
   * default this, and do not skip `paintDraw` when unset.
   */
  fps?: number
}

export type JumpsOption = boolean | { radius?: number }

export interface BezierConfig {
  curvature?: number
  minReach?: number
  maxReach?: number
  angleBlend?: number
  angleMaxOffset?: number
}

export interface SmoothstepConfig {
  cornerRadius?: number
  maxTrunkReach?: number
  stub?: number
}

export interface RoutingConfig {
  avoidObstacles?: boolean
  padding?: number
}

export interface LineEndGap {
  start?: number
  end?: number
}

export interface ProxiedEnds {
  start?: MarkerInput
  end?: MarkerInput
}

export interface LineOptions {
  curve?: ConnectionCurve
  endGap?: number | LineEndGap
  overlap?: 'stack' | 'offset'
  animated?: boolean | ConnectionFlow
  /**
   * Grow the stroke from the source port to the target (and shrink it back).
   * Off by default; `true` auto-plays when the connection is first drawn.
   * `opacity` on the object is the draw fade (`true` = 0→1, or `{ from, to }`);
   * off unless requested. When on, it also fades port dots and engine labels
   * (Vue slots get `opacity`). Omit it for 0.5.1 mask-only draw. Static stroke
   * translucency is `LineStyle.opacity`, not this field.
   */
  draw?: boolean | ConnectionDraw
  bezier?: BezierConfig
  smoothstep?: SmoothstepConfig
  routing?: RoutingConfig
  jumps?: JumpsOption
}

export type LinesConfig = Omit<Stateful<LineStyle>, 'proxied'> & {
  proxied?: Partial<LineStyle> & ProxiedEnds
  kinds?: Record<string, ConnectionStyle>
} & LineOptions

export interface ConnectionMarkers {
  start?: MarkerInput
  end?: MarkerInput
}

export type ConnectionStyle = LinesConfig & {
  markers?: ConnectionMarkers
  /** Overrides `config.stacking.lines` for this connection. */
  stacking?: StackingPlane
}

export interface PortStyle {
  radius?: number
  fill?: string
  stroke?: string
  strokeWidth?: number
  opacity?: number
}

export type ConnectPortState = 'source' | 'candidate' | 'invalid' | 'target'

export type ConnectPortStates = { [K in ConnectPortState]?: PortStyle }

export type PortRole = 'source' | 'target'

export type PortsConfig = Stateful<PortStyle> & {
  connect?: ConnectPortStates
  source?: Stateful<PortStyle>
  target?: Stateful<PortStyle>
  connected?: PortStyle
  show?: boolean | 'connected' | 'all'
  render?: 'svg' | 'dom'
  clearance?: number | 'auto'
  fadeEdge?: number
  slotPointerEvents?: boolean
  sync?: 'marker'
  sides?: { source?: PortSide | FixedSide[]; target?: PortSide | FixedSide[] }
  side?: PortSide | FixedSide[]
  offset?: number
  /**
   * Instance-wide attachment shift. Overridden by `BlockDescriptor.nudge`,
   * then `PortDescriptor.nudge`. Object layers merge field by field.
   */
  nudge?: EdgeNudge
  spread?: PortSpread
}

export interface LabelStyle {
  background?: string
  border?: string
  color?: string
  fontSize?: number
  paddingX?: number
  paddingY?: number
  opacity?: number
}

export type LabelsConfig = Stateful<LabelStyle>

export interface BlocksConfig {
  draggable?: boolean
  drag?: {
    grid?: number
    bounds?: DragBounds
    /**
     * Keep dragged blocks from overlapping. Off by default.
     * `true` uses `DEFAULT_BLOCK_GAP`; `{ gap }` sets the clearance.
     * A block's own `collision` wins; between two blocks the larger gap is used.
     */
    collision?: CollisionOption
  }
}

export type ConnectMode = 'drag' | 'click' | 'both'
export type ConnectOrigin = 'port' | 'block' | 'both'
export type ConnectHandleVisibility = 'hover' | 'always' | 'never'
export type ConnectVia = 'drag' | 'click' | 'keyboard'
export type ConnectPortRole = 'source' | 'target' | 'both'
export type ConnectCancelReason = 'escape' | 'no-target' | 'invalid' | 'pointer-cancel' | 'api'

export interface ConnectMessageContext {
  from?: ConnectionEndpoint
  to?: ConnectionEndpoint
  message?: string
}

export type ConnectMessage = string | ((context: ConnectMessageContext) => string)

export interface ConnectMessages {
  start?: ConnectMessage
  candidate?: ConnectMessage
  complete?: ConnectMessage
  cancel?: ConnectMessage
  invalid?: ConnectMessage
}

export interface ConnectConfig {
  enabled?: boolean
  mode?: ConnectMode
  from?: ConnectOrigin
  to?: ConnectOrigin
  handle?: ConnectHandleVisibility
  snap?: number
  allowSelf?: boolean
  allowDuplicates?: boolean
  autoScroll?: boolean
  ignore?: string | false
  dimOthers?: boolean | number
  preview?: Stateful<LineStyle> & LineOptions
  announce?: ConnectMessages
  validate?: (from: ConnectionEndpoint, to: ConnectionEndpoint) => boolean | string
}

export interface InteractionConfig {
  hover?: boolean
  highlight?: boolean
  selectable?: boolean
  clipToScrollParents?: boolean | 'pin' | 'hide'
  connect?: ConnectConfig
}

export interface PerformanceConfig {
  cull?: boolean | { margin?: number }
  maxConnectionsForJumps?: number
  maxRoutingNodes?: number
  maxObstacleBlocks?: number
}

export interface Theme {
  line?: string
  lineHover?: string
  lineSelected?: string
  selectedHalo?: string
  focusRing?: string
  portFill?: string
  portStroke?: string
  labelBackground?: string
  labelBorder?: string
  labelText?: string
  connectPreview?: string
  connectValid?: string
  connectInvalid?: string
}

export interface VisualLinkerConfig {
  theme?: Theme
  lines?: LinesConfig
  markers?: MarkersConfig
  ports?: PortsConfig
  labels?: LabelsConfig
  blocks?: BlocksConfig
  interaction?: InteractionConfig
  performance?: PerformanceConfig
  stacking?: StackingConfig
}

export interface ConnectionEndpointRef {
  blockId: string
  portId?: string
}

export interface ConnectionEndpoint {
  blockId: string
  portId?: string
  fallback?: Array<string | ConnectionEndpointRef>
}

export interface ConnectionLabel {
  id: string
  position: 'start' | 'middle' | 'end' | number
  offset?: number
  text?: string
  className?: string
  rotate?: boolean
}

export interface LabelLayout {
  id: string
  point: Point
  angle: number
  rotation: number
  /** Resolved 0..1 along the path (start/end use the 24px inset). */
  position?: number
  text?: string
  className?: string
}

export interface ConnectionDescriptor {
  id: string
  kind?: string
  from: ConnectionEndpoint
  to: ConnectionEndpoint
  style?: ConnectionStyle
  hoverable?: boolean
  ariaLabel?: string
  labels?: ConnectionLabel[]
}

export interface ConnectionLayout {
  id: string
  from: Point
  to: Point
  mid: Point
  fromAngle: number
  toAngle: number
  labels: LabelLayout[]
  fromClipped?: boolean
  toClipped?: boolean
  proxied?: { from?: boolean; to?: boolean }
  /** Present while this connection has a draw state (mask / play / reverse). */
  draw?: { progress: number; opacity: number }
}

export interface PortLayout {
  key: string
  blockId: string
  portId?: string
  point: Point
  role?: ConnectPortRole
  connected?: number
  state?: 'idle' | ConnectPortState
  hovered?: boolean
  /** Draw `pointFactor` when it is not 1. */
  opacity?: number
}

export interface VisualLinkerEventMap {
  'block:dragstart': { blockId: string }
  'block:drag': { blockId: string; x: number; y: number }
  'block:dragend': { blockId: string; x: number; y: number }
  'block:mouseenter': { blockId: string; via?: 'pointer' | 'line' }
  'block:mouseleave': { blockId: string; via?: 'pointer' | 'line' }
  'connection:click': { connection: ConnectionDescriptor }
  'connection:mouseenter': { connection: ConnectionDescriptor }
  'connection:mouseleave': { connection: ConnectionDescriptor }
  'connection:selectionchange': { selectedIds: string[] }
  'connection:delete-request': { connections: ConnectionDescriptor[] }
  layout: { connections: ConnectionLayout[]; ports: PortLayout[] }
  /**
   * Fired from the draw rAF (and play/reverse/pause/restart), not from a full
   * layout pass. `opacity` is the connection fade factor; `ports` are the
   * physical points this id occupies.
   */
  draw: {
    id: string
    progress: number
    opacity: number
    ports: { key: string; opacity: number }[]
  }
  'connect:start': { from: ConnectionEndpoint; via: ConnectVia | 'api' }
  'connect:candidate': { from: ConnectionEndpoint; candidate: ConnectionEndpoint | null; valid: boolean }
  'connection:create-request': {
    from: ConnectionEndpoint
    to: ConnectionEndpoint
    via: ConnectVia
    modifiers: { shift: boolean; ctrl: boolean; alt: boolean; meta: boolean }
  }
  'connection:create-cancel': { from: ConnectionEndpoint; reason: ConnectCancelReason; message?: string }
}
