import { afterEach, describe, expect, it } from 'vitest'
import { applyEdgeNudge, resolveEdgeNudge } from '../src/nudge'
import { VLFixedSideEnum } from '../src/enums'
import { createVisualLinker, type VisualLinker } from '../src/visual-linker'
import type { BlockDescriptor, VisualLinkerConfig } from '../src/types'

describe('resolveEdgeNudge', () => {
  it('lets later layers win, and merges {x,y} objects field by field', () => {
    expect(resolveEdgeNudge(4, undefined, 10)).toBe(10)
    expect(resolveEdgeNudge(4, { x: 1 }, { y: 2 })).toEqual({ x: 1, y: 2 })
    expect(resolveEdgeNudge({ x: 4 }, { y: -2 })).toEqual({ x: 4, y: -2 })
    expect(resolveEdgeNudge({ x: 4, y: 1 }, 8)).toBe(8)
    expect(resolveEdgeNudge(undefined, undefined)).toBeUndefined()
  })
})

describe('applyEdgeNudge', () => {
  const origin = { x: 100, y: 50 }

  it('treats a number as outward along the side normal', () => {
    expect(applyEdgeNudge(origin, VLFixedSideEnum.RIGHT, 8)).toEqual({ x: 108, y: 50 })
    expect(applyEdgeNudge(origin, VLFixedSideEnum.LEFT, 8)).toEqual({ x: 92, y: 50 })
    expect(applyEdgeNudge(origin, VLFixedSideEnum.TOP, 8)).toEqual({ x: 100, y: 42 })
    expect(applyEdgeNudge(origin, VLFixedSideEnum.BOTTOM, -4)).toEqual({ x: 100, y: 46 })
  })

  it('applies {x,y} in CSS pixels', () => {
    expect(applyEdgeNudge(origin, VLFixedSideEnum.TOP, { x: 6, y: -2 })).toEqual({ x: 106, y: 48 })
    expect(applyEdgeNudge(origin, VLFixedSideEnum.TOP, { x: 3 })).toEqual({ x: 103, y: 50 })
  })
})

describe('nudge layers on ports and lines', () => {
  let engine: VisualLinker | undefined
  afterEach(() => {
    engine?.destroy()
    document.body.innerHTML = ''
  })

  function rectOf(left: number, top: number, width: number, height: number): DOMRect {
    return {
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height,
      x: left,
      y: top,
      toJSON() {},
    }
  }

  function setup(config: VisualLinkerConfig, src: Partial<BlockDescriptor> = {}, dst: Partial<BlockDescriptor> = {}) {
    const container = document.createElement('div')
    container.getBoundingClientRect = () => rectOf(0, 0, 800, 400)
    document.body.appendChild(container)
    const a = document.createElement('div')
    const b = document.createElement('div')
    a.getBoundingClientRect = () => rectOf(0, 0, 100, 40)
    b.getBoundingClientRect = () => rectOf(300, 0, 100, 40)
    container.append(a, b)
    engine = createVisualLinker(container, {
      ...config,
      ports: { show: true, ...config.ports },
      lines: { curve: 'straight', ...config.lines },
    })
    const srcPorts = src.ports ?? [{ id: 'out', side: 'right' as const }]
    const dstPorts = dst.ports ?? [{ id: 'in', side: 'left' as const }]
    engine.setBlocks([
      { id: 'a', el: a, ...src, ports: srcPorts },
      { id: 'b', el: b, ...dst, ports: dstPorts },
    ])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a', portId: srcPorts[0]!.id }, to: { blockId: 'b', portId: dstPorts[0]!.id } },
    ])
    const line = () => container.querySelector('path.vl-connection') as SVGPathElement
    const portA = () =>
      [...container.querySelectorAll('circle.vl-port')].find(
        (el) => Number(el.getAttribute('cx')) < 200,
      ) as SVGCircleElement
    return { container, line, portA }
  }

  function parseStart(d: string) {
    const [, x, y] = d.match(/^M ([\d.-]+) ([\d.-]+)/)!
    return { x: Number(x), y: Number(y) }
  }

  it('uses offset along the side before a number nudge, and shares that point with the port', () => {
    const { line, portA } = setup({ ports: { offset: 0.25, nudge: 10 } })
    // right side, offset 0.25 of height 40 → y = 10; +10 outward → x = 110
    const start = parseStart(line().getAttribute('d')!)
    expect(start.x).toBeCloseTo(110, 5)
    expect(start.y).toBeCloseTo(10, 5)
    expect(Number(portA().getAttribute('cx'))).toBeCloseTo(110, 5)
    expect(Number(portA().getAttribute('cy'))).toBeCloseTo(10, 5)
  })

  it('lets port nudge win over block, and block over config', () => {
    const { line } = setup({ ports: { nudge: 4 } }, { nudge: 20, ports: [{ id: 'out', side: 'right', nudge: 8 }] })
    expect(parseStart(line().getAttribute('d')!).x).toBeCloseTo(108, 5)
  })

  it('uses the block layer when the port has no nudge of its own', () => {
    const { line } = setup({ ports: { nudge: 4 } }, { nudge: 20 })
    expect(parseStart(line().getAttribute('d')!).x).toBeCloseTo(120, 5)
  })

  it('applies clearance after nudge, leaving the port on the nudged point', () => {
    const { line, portA } = setup({ ports: { nudge: 8, clearance: 5 }, lines: { endGap: 0 } })
    expect(Number(portA().getAttribute('cx'))).toBeCloseTo(108, 5)
    expect(parseStart(line().getAttribute('d')!).x).toBeCloseTo(113, 5)
  })

  it('merges {x,y} layers from config and port', () => {
    const { line } = setup({ ports: { nudge: { x: 4 } } }, { ports: [{ id: 'out', side: 'right', nudge: { y: 6 } }] })
    const start = parseStart(line().getAttribute('d')!)
    expect(start.x).toBeCloseTo(104, 5)
    expect(start.y).toBeCloseTo(26, 5)
  })
})
