export { createVisualLinker } from './visual-linker'
export type { ConnectionDrawControls, VisualLinker, VisualLinkerStats } from './visual-linker'

export { VLConnectionCurveEnum, VLMarkerShapeEnum, VLFixedSideEnum, VLOrientEnum } from './enums'

export { lightTheme, darkTheme, defineTheme } from './theme'
export { mergeConfig, patchConfig, mergeMarkerInputs } from './config'
export { resolveEdgeNudge, applyEdgeNudge } from './nudge'
export { resolveCollisionOption, separateBox } from './collision'
export type { CollisionBox } from './collision'

export type {
  PortSide,
  FixedSide,
  EdgeNudge,
  PortDescriptor,
  BlockDescriptor,
  ConnectionCurve,
  ConnectionStyle,
  ConnectionMarkers,
  MarkerShape,
  MarkerStyle,
  MarkerConfig,
  MarkerInput,
  MarkerSizes,
  MarkersConfig,
  MarkerArrowConfig,
  LineStyle,
  LineOptions,
  LinesConfig,
  BezierConfig,
  SmoothstepConfig,
  RoutingConfig,
  PortStyle,
  PortsConfig,
  LabelStyle,
  LabelsConfig,
  BlocksConfig,
  InteractionConfig,
  Theme,
  Stateful,
  VisualState,
  VisualLinkerConfig,
  StackingPlane,
  StackingConfig,
  BlockStacking,
  ConnectionFlow,
  ConnectionDraw,
  ConnectionDrawOpacity,
  JumpsOption,
  ConnectionLabel,
  LabelLayout,
  ConnectionEndpoint,
  ConnectionDescriptor,
  ConnectionLayout,
  PortLayout,
  VisualLinkerEventMap,
  DragBounds,
  CollisionOption,
  PortSpread,
  PortSpreadOptions,
  DragBoundsInset,
  ConnectRole,
  ConnectMode,
  ConnectOrigin,
  ConnectHandleVisibility,
  ConnectVia,
  ConnectCancelReason,
  ConnectMessage,
  ConnectMessageContext,
  ConnectMessages,
  ConnectConfig,
  ConnectPortState,
  ConnectPortStates,
  ConnectionEndpointRef,
  PerformanceConfig,
} from './types'

export type { Point } from './geometry'
