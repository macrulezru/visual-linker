import { expectTypeOf, test } from 'vitest'
import { VLConnectionCurveEnum, VLFixedSideEnum, VLMarkerShapeEnum, VLOrientEnum } from '../src'
import type {
  BlockDescriptor,
  ConnectionCurve,
  ConnectionDraw,
  ConnectionDrawOpacity,
  ConnectionLayout,
  EdgeNudge,
  FixedSide,
  LineOptions,
  LineStyle,
  MarkerConfig,
  MarkerShape,
  PortDescriptor,
  PortLayout,
  PortsConfig,
  PortSide,
} from '../src'

test('curves accept literals and enum members', () => {
  expectTypeOf<'bezier' | 'straight' | 'smoothstep'>().toMatchTypeOf<ConnectionCurve>()
  expectTypeOf<VLConnectionCurveEnum.STRAIGHT>().toMatchTypeOf<ConnectionCurve>()
  expectTypeOf<'wavy'>().not.toMatchTypeOf<ConnectionCurve>()
})

test('marker shapes accept literals and enum members', () => {
  expectTypeOf<'circle' | 'square' | 'diamond' | 'arrow'>().toMatchTypeOf<MarkerShape>()
  expectTypeOf<VLMarkerShapeEnum.ARROW>().toMatchTypeOf<MarkerShape>()
  expectTypeOf<'star'>().not.toMatchTypeOf<MarkerShape>()
})

test('sides accept literals and enum members', () => {
  expectTypeOf<'top' | 'right' | 'bottom' | 'left'>().toMatchTypeOf<FixedSide>()
  expectTypeOf<VLFixedSideEnum.LEFT>().toMatchTypeOf<FixedSide>()
  expectTypeOf<'auto'>().toMatchTypeOf<PortSide>()
  expectTypeOf<'auto'>().not.toMatchTypeOf<FixedSide>()
  expectTypeOf<{ id: string; side: ['left', 'right'] }>().toMatchTypeOf<PortDescriptor>()
})

test('marker orient accepts literals and enum members', () => {
  expectTypeOf<{ orient: 'fixed' }>().toMatchTypeOf<MarkerConfig>()
  expectTypeOf<{ orient: VLOrientEnum.AUTO }>().toMatchTypeOf<MarkerConfig>()
})

test('draw is an optional line option', () => {
  expectTypeOf<{ draw: true }>().toMatchTypeOf<LineOptions>()
  expectTypeOf<{ duration: 400 }>().toMatchTypeOf<ConnectionDraw>()
  expectTypeOf<{ duration: 400; opacity: true }>().toMatchTypeOf<ConnectionDraw>()
  expectTypeOf<{ from: 0; to: 1 }>().toMatchTypeOf<ConnectionDrawOpacity>()
  expectTypeOf<{ opacity: { from: 0.2; to: 0.8 } }>().toMatchTypeOf<ConnectionDraw>()
  expectTypeOf<{ opacity: false }>().toMatchTypeOf<ConnectionDraw>()
  expectTypeOf<{ easing: 'cubic-bezier(0.2, 0, 0, 1)' }>().toMatchTypeOf<ConnectionDraw>()
  expectTypeOf<{ easing: { x1: 0.2; y1: 0; x2: 0; y2: 1 } }>().toMatchTypeOf<ConnectionDraw>()
  expectTypeOf<{ maskWidth: 'auto' }>().toMatchTypeOf<ConnectionDraw>()
  expectTypeOf<{ maskWidth: 24 }>().toMatchTypeOf<ConnectionDraw>()
  expectTypeOf<{ fps: 12 }>().toMatchTypeOf<ConnectionDraw>()
})

test('nudge is a number or {x,y} on config, block and port', () => {
  expectTypeOf<8>().toMatchTypeOf<EdgeNudge>()
  expectTypeOf<{ x: 4; y: -2 }>().toMatchTypeOf<EdgeNudge>()
  expectTypeOf<{ id: string; nudge: 8 }>().toMatchTypeOf<PortDescriptor>()
  expectTypeOf<{ id: string; el: HTMLElement; nudge: { x: 4 } }>().toMatchTypeOf<BlockDescriptor>()
  expectTypeOf<{ nudge: { y: 2 } }>().toMatchTypeOf<PortsConfig>()
})

test('static line opacity is on lines, the source block, and connection style', () => {
  expectTypeOf<{ opacity: 0.4 }>().toMatchTypeOf<LineStyle>()
  expectTypeOf<{ id: string; el: HTMLElement; opacity: 0.4 }>().toMatchTypeOf<BlockDescriptor>()
})

test('layout draw snapshot and port pointFactor are additive', () => {
  expectTypeOf<{
    id: string
    from: { x: 0; y: 0 }
    to: { x: 1; y: 1 }
    mid: { x: 0.5; y: 0.5 }
    fromAngle: 0
    toAngle: 0
    labels: []
    draw: { progress: 0.5; opacity: 0.5 }
  }>().toMatchTypeOf<ConnectionLayout>()
  expectTypeOf<{ key: string; blockId: string; point: { x: 0; y: 0 }; opacity: 0.25 }>().toMatchTypeOf<PortLayout>()
})
