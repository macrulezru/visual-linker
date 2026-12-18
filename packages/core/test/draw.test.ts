import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  autoDrawMaskWidth,
  computeDrawProgress,
  drawRevealOffset,
  estimatePathLength,
  formatDrawEasing,
  lerpDrawOpacity,
  mergeDraw,
  parseDrawEasing,
  quantizeDrawTime,
  resolveDraw,
  resolveDrawDuration,
  resolveDrawOpacity,
  sampleCubicBezier,
} from '../src/draw'
import { DASH_PATTERN, DEFAULT_DRAW_DURATION, DRAW_MASK_STROKE_WIDTH } from '../src/params'
import { mergeConfig } from '../src/config'
import { createVisualLinker, type VisualLinker } from '../src/visual-linker'

const LINEAR_DRAW = {
  easing: null,
  maskWidth: DRAW_MASK_STROKE_WIDTH,
  fps: null,
}

describe('resolveDraw', () => {
  it('is off unless enabled; own setting beats the default, and `false` opts out of an inherited one', () => {
    expect(resolveDraw(undefined, undefined)).toBeNull()
    expect(resolveDraw(false, true)).toBeNull()
    expect(resolveDraw(undefined, true)).toEqual({ duration: DEFAULT_DRAW_DURATION, opacity: null, ...LINEAR_DRAW })
    expect(resolveDraw({ duration: 120 }, { duration: 10 })!.duration).toBe(120)
  })

  it('clamps a negative duration and fills in the default', () => {
    expect(resolveDraw({ duration: -5 }, undefined)!.duration).toBe(0)
    expect(resolveDraw(true, undefined)!.duration).toBe(DEFAULT_DRAW_DURATION)
  })

  it('still hands play() a duration when draw is not configured', () => {
    expect(resolveDrawDuration(undefined, undefined)).toBe(DEFAULT_DRAW_DURATION)
    expect(resolveDrawDuration(false, true)).toBe(DEFAULT_DRAW_DURATION)
  })

  it('merges duration and opacity field-by-field, and leaves fade off unless requested', () => {
    expect(mergeDraw({ duration: 500, opacity: true }, { duration: 400 })).toEqual({
      duration: 400,
      opacity: true,
    })
    expect(resolveDraw({ duration: 400 }, { duration: 10, opacity: true })).toEqual({
      duration: 400,
      opacity: { from: 0, to: 1 },
      ...LINEAR_DRAW,
    })
    expect(resolveDraw(true, { duration: 90, opacity: true })).toEqual({
      duration: 90,
      opacity: { from: 0, to: 1 },
      ...LINEAR_DRAW,
    })
    expect(resolveDraw({ opacity: false }, { opacity: true })!.opacity).toBeNull()
    expect(resolveDraw({ duration: 400 }, undefined)!.opacity).toBeNull()
    expect(resolveDrawOpacity(undefined, undefined)).toBeNull()
    expect(resolveDrawOpacity(undefined, { duration: 400 })).toBeNull()
    expect(lerpDrawOpacity(0.2, 0.8, 0.5)).toBeCloseTo(0.5)
    expect(mergeDraw({ opacity: { from: 0.2, to: 0.8 } }, { opacity: { to: 0.5 } })).toEqual({
      opacity: { from: 0.2, to: 0.5 },
    })
    expect(resolveDraw({ opacity: { to: 0.5 } }, { opacity: { from: 0.2, to: 0.8 } })!.opacity).toEqual({
      from: 0.2,
      to: 0.5,
    })
    expect(mergeDraw({ opacity: { from: 0.2, to: 0.8 } }, { opacity: true })).toEqual({ opacity: true })
    expect(
      mergeDraw({ duration: 500, easing: 'cubic-bezier(0.2, 0, 0, 1)', maskWidth: 'auto' }, { duration: 200 }),
    ).toEqual({
      duration: 200,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
      maskWidth: 'auto',
    })
    expect(resolveDraw({ duration: 400 }, { easing: 'linear', maskWidth: 64 })!.easing).toBeNull()
    expect(resolveDraw({ maskWidth: 'auto' }, true)!.maskWidth).toBe('auto')
    expect(resolveDraw({ fps: 8 }, true)!.fps).toBe(8)
    expect(resolveDraw({ fps: 0 }, true)!.fps).toBeNull()
  })

  it('clamps fade ends to 0..1 and treats true as 0→1', () => {
    expect(resolveDrawOpacity({ opacity: true }, undefined)).toEqual({ from: 0, to: 1 })
    expect(resolveDrawOpacity({ opacity: { from: -1, to: 2 } }, undefined)).toEqual({ from: 0, to: 1 })
    expect(resolveDrawOpacity({ opacity: { from: Number.NaN, to: Number.POSITIVE_INFINITY } }, undefined)).toEqual({
      from: 0,
      to: 0,
    })
    expect(resolveDrawOpacity({ opacity: { from: 0.2, to: 0.8 } }, undefined)).toEqual({ from: 0.2, to: 0.8 })
  })
})

describe('path length and reveal offset', () => {
  it('measures a straight segment and a cubic, and maps progress onto dashoffset', () => {
    expect(estimatePathLength('M 0 0 L 100 0')).toBeCloseTo(100)
    expect(estimatePathLength('M 0 0 C 0 0, 100 0, 100 0')).toBeCloseTo(100, 0)
    expect(drawRevealOffset(200, 0)).toBe(200)
    expect(drawRevealOffset(200, 1)).toBe(0)
    expect(drawRevealOffset(200, 0.25)).toBe(150)
    expect(drawRevealOffset(1, 0)).toBe(1)
    expect(drawRevealOffset(1, 1)).toBe(0)
    expect(formatDrawEasing(null)).toBe('linear')
    expect(formatDrawEasing({ x1: 0.2, y1: 0, x2: 0, y2: 1 })).toBe('cubic-bezier(0.2, 0, 0, 1)')
  })
})

describe('connection draw', () => {
  let engine: VisualLinker | undefined
  afterEach(() => {
    engine?.destroy()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  function setup(style: object | undefined = undefined, options: Parameters<typeof createVisualLinker>[1] = {}) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const make = (id: string, left: number) => {
      const el = document.createElement('div')
      el.getBoundingClientRect = () => new DOMRect(left, 0, 100, 40)
      container.appendChild(el)
      return { id, el }
    }
    engine = createVisualLinker(
      container,
      mergeConfig({ ports: { show: false }, markers: { end: { shape: 'arrow' } } }, options),
    )
    engine.setBlocks([make('a', 0), make('b', 300)])
    const connection = { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style }
    engine.setConnections([connection])
    const line = () => container.querySelector('path.vl-connection') as SVGPathElement
    const maskPath = () => container.querySelector('mask path.vl-draw-mask') as SVGPathElement | null
    const flow = () => container.querySelector('path.vl-flow') as SVGPathElement | null
    const hit = () => container.querySelector('path.vl-connection-hit') as SVGPathElement
    return { container, line, maskPath, flow, hit, connection }
  }

  function strokeOpacityOf(el: SVGElement) {
    return el.style.strokeOpacity === '' ? 1 : Number(el.style.strokeOpacity)
  }

  function mockDrawClock() {
    let now = 0
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb)
      return frames.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      frames.length = 0
    })
    return {
      advance(ms: number) {
        now += ms
        const queued = frames.splice(0)
        for (const cb of queued) cb(now)
      },
    }
  }

  it('draws the full line by default, with no reveal mask', () => {
    const { maskPath, line } = setup({})
    expect(maskPath()).toBeNull()
    expect(line().getAttribute('mask')).toBeNull()
  })

  it('auto-plays when draw is requested, hiding the stroke until it grows', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    const { line, maskPath } = setup({ draw: { duration: 1000 } })
    expect(maskPath()).toBeTruthy()
    expect(line().getAttribute('mask')).toMatch(/^url\(#vl-draw-/)
    const length = Number(maskPath()!.getAttribute('data-vl-length'))
    expect(length).toBeGreaterThan(0)
    expect(Number(maskPath()!.style.strokeDasharray)).toBe(1)
    expect(Number(maskPath()!.style.strokeDashoffset)).toBeCloseTo(1)
    expect(maskPath()!.getAttribute('pathLength')).toBe('1')
  })

  it('keeps a dashed stroke looking dashed while the mask grows', () => {
    const { line, maskPath } = setup({ dashed: true, draw: { duration: 800 } })
    expect(line().style.strokeDasharray).toBe(DASH_PATTERN)
    const length = Number(maskPath()!.getAttribute('data-vl-length'))
    expect(length).toBeGreaterThan(10)
    expect(maskPath()!.style.strokeDasharray).toBe('1')
    expect(maskPath()!.style.strokeDasharray).not.toBe(DASH_PATTERN)
  })

  it('play / reverse / pause / restart drive a single line', () => {
    const { line, maskPath } = setup({ draw: { duration: 0 } })
    // duration 0 autoplay finishes immediately — mask is dropped at progress 1
    expect(line().getAttribute('mask')).toBeNull()

    expect(engine!.draw.reverse('ab')).toBe(true)
    expect(line().getAttribute('mask')).toBeTruthy()
    expect(Number(maskPath()!.style.strokeDashoffset)).toBeCloseTo(1)

    expect(engine!.draw.play('ab')).toBe(true)
    expect(line().getAttribute('mask')).toBeNull()

    expect(engine!.draw.restart('ab')).toBe(true)
    expect(Number(maskPath()!.style.strokeDashoffset)).toBeCloseTo(1)

    expect(engine!.draw.pause('ab')).toBe(true)
    expect(engine!.draw.play('missing')).toBe(false)
  })

  it('recalculates path length when the path changes', () => {
    const { maskPath } = setup({ draw: { duration: 1000 } })
    const before = Number(maskPath()!.getAttribute('data-vl-length'))
    engine!.setBlocks([
      {
        id: 'a',
        el: Object.assign(document.createElement('div'), {
          getBoundingClientRect: () => new DOMRect(0, 0, 100, 40),
        }),
      },
      {
        id: 'b',
        el: Object.assign(document.createElement('div'), {
          getBoundingClientRect: () => new DOMRect(800, 0, 100, 40),
        }),
      },
    ])
    const after = Number(maskPath()!.getAttribute('data-vl-length'))
    expect(after).toBeGreaterThan(before)
    expect(maskPath()!.getAttribute('pathLength')).toBe('1')
    expect(Number(maskPath()!.style.strokeDasharray)).toBe(1)
  })

  it('does not auto-play when only play() is used, and play still works', () => {
    const { line, maskPath } = setup({})
    expect(maskPath()).toBeNull()
    expect(engine!.draw.play('ab')).toBe(true)
    expect(line().getAttribute('mask')).toBeTruthy()
  })

  it('jumps to the end under prefers-reduced-motion, with no reveal follow', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    const { line } = setup({ draw: { duration: 1000 } })
    expect(line().getAttribute('mask')).toBeNull()
  })

  it('1. omits fade unless opacity is requested — strokeOpacity stays LineStyle-only', () => {
    const { line } = setup({ draw: { duration: 1000 }, opacity: 0.7 })
    expect(strokeOpacityOf(line())).toBeCloseTo(0.7)
    expect(line().style.strokeOpacity).toBe('0.7')
  })

  it('2. opacity: true fades 0 at progress 0 and the line opacity at progress 1', () => {
    const clock = mockDrawClock()
    const { line } = setup({ draw: { duration: 1000, opacity: true } })
    expect(strokeOpacityOf(line())).toBeCloseTo(0)
    clock.advance(1000)
    expect(strokeOpacityOf(line())).toBeCloseTo(1)
  })

  it('3. { from, to } lerps at mid-progress', () => {
    const clock = mockDrawClock()
    const { line } = setup({ draw: { duration: 1000, opacity: { from: 0.2, to: 0.8 } } })
    expect(strokeOpacityOf(line())).toBeCloseTo(0.2)
    clock.advance(500)
    expect(strokeOpacityOf(line())).toBeCloseTo(0.5)
    expect(engine!.draw.pause('ab')).toBe(true)
    expect(strokeOpacityOf(line())).toBeCloseTo(0.5)
  })

  it('4. reverse from 1 returns opacity to from', () => {
    const { line } = setup({ draw: { duration: 0, opacity: true } })
    expect(strokeOpacityOf(line())).toBeCloseTo(1)
    expect(engine!.draw.reverse('ab')).toBe(true)
    expect(strokeOpacityOf(line())).toBeCloseTo(0)
  })

  it('5. multiplies LineStyle.opacity by the fade', () => {
    const clock = mockDrawClock()
    const { line } = setup({ opacity: 0.5, draw: { duration: 1000, opacity: true } })
    expect(strokeOpacityOf(line())).toBeCloseTo(0)
    clock.advance(1000)
    expect(strokeOpacityOf(line())).toBeCloseTo(0.5)
  })

  it('6. opacity: false opts out of group opacity: true', () => {
    mockDrawClock()
    const { line } = setup(
      { draw: { duration: 1000, opacity: false } },
      { lines: { draw: { duration: 1000, opacity: true } } },
    )
    expect(strokeOpacityOf(line())).toBe(1)
    expect(line().style.strokeOpacity).toBe('')
  })

  it('7. prefers-reduced-motion jumps play to `to` and reverse to `from`', () => {
    vi.spyOn(window, 'requestAnimationFrame')
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    const { line } = setup({ draw: { duration: 1000, opacity: { from: 0.1, to: 0.9 } } })
    expect(strokeOpacityOf(line())).toBeCloseTo(0.9)
    expect(window.requestAnimationFrame).not.toHaveBeenCalled()
    expect(engine!.draw.reverse('ab')).toBe(true)
    expect(strokeOpacityOf(line())).toBeCloseTo(0.1)
    expect(window.requestAnimationFrame).not.toHaveBeenCalled()
  })

  it('8. flow overlay stroke-opacity follows the same lerp', () => {
    const clock = mockDrawClock()
    const { flow } = setup({
      animated: { color: 'gold' },
      draw: { duration: 1000, opacity: { from: 0.2, to: 0.8 } },
    })
    expect(flow()).toBeTruthy()
    expect(strokeOpacityOf(flow()!)).toBeCloseTo(0.2)
    clock.advance(500)
    expect(strokeOpacityOf(flow()!)).toBeCloseTo(0.5)
  })

  it('9. does not fade the hit path or change pointer-events', () => {
    mockDrawClock()
    const { hit } = setup({ draw: { duration: 1000, opacity: true } })
    expect(hit().style.strokeOpacity).toBe('')
    expect(hit().style.opacity).toBe('')
    expect(hit().style.pointerEvents).toBe('')
    expect(hit().getAttribute('class')).toBe('vl-connection-hit')
  })

  it('play() without draw config still has no fade', () => {
    const { line } = setup({})
    expect(engine!.draw.play('ab')).toBe(true)
    expect(line().style.strokeOpacity).toBe('')
  })
})

describe('draw fade covers ports and labels', () => {
  let engine: VisualLinker | undefined
  afterEach(() => {
    engine?.destroy()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  function opacityOf(el: SVGElement | null) {
    if (!el) return 1
    return el.style.opacity === '' ? 1 : Number(el.style.opacity)
  }

  function mockDrawClock() {
    let now = 0
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb)
      return frames.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      frames.length = 0
    })
    return {
      advance(ms: number) {
        now += ms
        const queued = frames.splice(0)
        for (const cb of queued) cb(now)
      },
    }
  }

  function makeBlock(id: string, left: number, top = 0, parent: HTMLElement = document.body) {
    const el = document.createElement('div')
    el.getBoundingClientRect = () => new DOMRect(left, top, 100, 40)
    parent.appendChild(el)
    return { id, el }
  }

  function portsOf(container: HTMLElement) {
    return [...container.querySelectorAll('circle.vl-port')] as SVGCircleElement[]
  }

  it('1. omit opacity — ports and labels stay as in 0.5.2', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: 'connected' } })
    engine.setBlocks([makeBlock('a', 0, 0, container), makeBlock('b', 300, 0, container)])
    engine.setConnections([
      {
        id: 'ab',
        from: { blockId: 'a' },
        to: { blockId: 'b' },
        style: { draw: { duration: 1000 } },
        labels: [{ id: 'mid', position: 0.5, text: 'go' }],
      },
    ])
    const dots = portsOf(container)
    expect(dots.length).toBe(2)
    for (const dot of dots) expect(dot.style.opacity).toBe('')
    const label = container.querySelector('g.vl-label') as SVGGElement
    expect(label).toBeTruthy()
    expect(label.style.opacity).toBe('')
  })

  it('2. opacity: true — ports 0 at progress 0 and PortStyle at 1', () => {
    const clock = mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: 'connected', opacity: 0.8 } })
    engine.setBlocks([makeBlock('a', 0, 0, container), makeBlock('b', 300, 0, container)])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style: { draw: { duration: 1000, opacity: true } } },
    ])
    const dots = portsOf(container)
    expect(dots.length).toBe(2)
    for (const dot of dots) expect(opacityOf(dot)).toBeCloseTo(0)
    clock.advance(1000)
    for (const dot of dots) expect(opacityOf(dot)).toBeCloseTo(0.8)
  })

  it('3. shared physical point stays opaque while a sibling line draws', () => {
    mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: 'connected' } })
    engine.setBlocks([
      makeBlock('a', 0, 0, container),
      makeBlock('b', 300, 0, container),
      makeBlock('c', 300, 80, container),
    ])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' } },
      { id: 'ac', from: { blockId: 'a' }, to: { blockId: 'c' }, style: { draw: { duration: 1000, opacity: true } } },
    ])
    const byCx = new Map(portsOf(container).map((dot) => [Math.round(Number(dot.getAttribute('cx'))), dot]))
    const hub = byCx.get(100) ?? portsOf(container).find((dot) => Number(dot.getAttribute('cx')) < 150)!
    expect(opacityOf(hub)).toBeCloseTo(1)
  })

  it('4. distinct spread points — only the drawing connection’s port follows it', () => {
    const clock = mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: 'connected', spread: { gap: 20 } } })
    engine.setBlocks([
      makeBlock('a', 0, 0, container),
      makeBlock('b', 300, 0, container),
      makeBlock('c', 300, 80, container),
    ])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' } },
      { id: 'ac', from: { blockId: 'a' }, to: { blockId: 'c' }, style: { draw: { duration: 1000, opacity: true } } },
    ])
    const sourcePorts = portsOf(container).filter((dot) => Number(dot.getAttribute('cx')) < 150)
    expect(sourcePorts.length).toBe(2)
    const opacities = sourcePorts.map((dot) => opacityOf(dot)).sort((x, y) => x - y)
    expect(opacities[0]).toBeCloseTo(0)
    expect(opacities[1]).toBeCloseTo(1)
    clock.advance(1000)
    for (const dot of sourcePorts) expect(opacityOf(dot)).toBeCloseTo(1)
  })

  it('5. reverse on the only occupant returns the port to `from`', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: 'connected' } })
    engine.setBlocks([makeBlock('a', 0, 0, container), makeBlock('b', 300, 0, container)])
    engine.setConnections([
      {
        id: 'ab',
        from: { blockId: 'a' },
        to: { blockId: 'b' },
        style: { draw: { duration: 0, opacity: { from: 0.2, to: 1 } } },
      },
    ])
    for (const dot of portsOf(container)) expect(opacityOf(dot)).toBeCloseTo(1)
    expect(engine.draw.reverse('ab')).toBe(true)
    for (const dot of portsOf(container)) expect(opacityOf(dot)).toBeCloseTo(0.2)
  })

  it('6. fadeEdge 0.5 × draw factor 0.5 → port opacity 0.25', () => {
    const clock = mockDrawClock()
    const container = document.createElement('div')
    container.getBoundingClientRect = () => new DOMRect(0, 0, 800, 400)
    document.body.appendChild(container)
    const scroller = document.createElement('div')
    scroller.style.overflow = 'auto'
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100)
    container.appendChild(scroller)
    const row = document.createElement('div')
    row.getBoundingClientRect = () => new DOMRect(0, 10, 100, 20)
    scroller.appendChild(row)
    const target = document.createElement('div')
    target.getBoundingClientRect = () => new DOMRect(500, 40, 100, 20)
    container.appendChild(target)
    engine = createVisualLinker(container, { ports: { show: 'connected', fadeEdge: 40 } })
    engine.setBlocks([
      { id: 'a', el: row },
      { id: 'b', el: target },
    ])
    engine.setConnections([
      { id: 'x', from: { blockId: 'a' }, to: { blockId: 'b' }, style: { draw: { duration: 1000, opacity: true } } },
    ])
    const source = portsOf(container).find((dot) => Number(dot.getAttribute('cx')) < 200)!
    expect(opacityOf(source)).toBeCloseTo(0)
    clock.advance(500)
    expect(opacityOf(source)).toBeCloseTo(0.25)
  })

  it('7. engine label at position 0.5 stays hidden until progress reaches it', () => {
    const clock = mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: false } })
    engine.setBlocks([makeBlock('a', 0, 0, container), makeBlock('b', 300, 0, container)])
    engine.setConnections([
      {
        id: 'ab',
        from: { blockId: 'a' },
        to: { blockId: 'b' },
        style: { curve: 'straight', draw: { duration: 1000, opacity: true } },
        labels: [{ id: 'mid', position: 0.5, text: 'mid' }],
      },
    ])
    const label = () => container.querySelector('g.vl-label') as SVGGElement
    expect(opacityOf(label())).toBeCloseTo(0)
    clock.advance(400)
    expect(opacityOf(label())).toBeCloseTo(0)
    clock.advance(200)
    expect(opacityOf(label())).toBeGreaterThan(0.5)
    clock.advance(400)
    expect(opacityOf(label())).toBeCloseTo(1)
  })

  it('8. hit path opacity and pointer-events stay unchanged', () => {
    mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: 'connected' } })
    engine.setBlocks([makeBlock('a', 0, 0, container), makeBlock('b', 300, 0, container)])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style: { draw: { duration: 1000, opacity: true } } },
    ])
    const hit = container.querySelector('path.vl-connection-hit') as SVGPathElement
    expect(hit.style.strokeOpacity).toBe('')
    expect(hit.style.opacity).toBe('')
    expect(hit.style.pointerEvents).toBe('')
  })

  it('9. unconnected show:all port is not tied to an unrelated drawing line', () => {
    mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const extra = document.createElement('div')
    extra.getBoundingClientRect = () => new DOMRect(10, 30, 20, 10)
    engine = createVisualLinker(container, { ports: { show: 'all' } })
    const a = makeBlock('a', 0, 0, container)
    a.el.appendChild(extra)
    engine.setBlocks([
      { ...a, ports: [{ id: 'idle', target: extra, side: 'left' }] },
      makeBlock('b', 300, 0, container),
    ])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style: { draw: { duration: 1000, opacity: true } } },
    ])
    const idle = portsOf(container).find((dot) => Number(dot.getAttribute('cx')) < 50)
    expect(idle).toBeTruthy()
    expect(opacityOf(idle!)).toBeCloseTo(1)
  })

  it('11. markers.start + ports.show false — marker fade only, no extra port circle', () => {
    const clock = mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, {
      ports: { show: false },
      markers: { start: { shape: 'circle' } },
    })
    engine.setBlocks([makeBlock('a', 0, 0, container), makeBlock('b', 300, 0, container)])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style: { draw: { duration: 1000, opacity: true } } },
    ])
    expect(portsOf(container)).toHaveLength(0)
    const fade = container.querySelector('g.vl-draw-fade')
    expect(fade).toBeTruthy()
    expect(fade!.getAttribute('opacity')).toBe('0')
    clock.advance(1000)
    expect(container.querySelector('g.vl-draw-fade')!.getAttribute('opacity')).toBe('1')
  })

  it('layout event includes draw snapshot and port opacity while fading', () => {
    mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: 'connected' } })
    let last: { connections: { draw?: { progress: number; opacity: number } }[]; ports: { opacity?: number }[] } = {
      connections: [],
      ports: [],
    }
    engine.on('layout', (payload) => {
      last = payload
    })
    engine.setBlocks([makeBlock('a', 0, 0, container), makeBlock('b', 300, 0, container)])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style: { draw: { duration: 1000, opacity: true } } },
    ])
    expect(last.connections[0]?.draw?.progress).toBeCloseTo(0)
    expect(last.connections[0]?.draw?.opacity).toBeCloseTo(0)
    expect(last.ports.some((port) => port.opacity === 0)).toBe(true)
  })
})

describe('draw easing, maskWidth auto, fps stepping (0.5.4)', () => {
  // Spec tests 1–7: docs/TECH_SPEC.md §3.11. Omit new fields = 0.5.3.
  let engine: VisualLinker | undefined
  afterEach(() => {
    engine?.destroy()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  function mockDrawClock() {
    let now = 0
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb)
      return frames.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      frames.length = 0
    })
    return {
      now: () => now,
      advance(ms: number) {
        now += ms
        const queued = frames.splice(0)
        for (const cb of queued) cb(now)
      },
    }
  }

  function makeBlock(id: string, left: number, parent: HTMLElement, width = 100, height = 40) {
    const el = document.createElement('div')
    el.getBoundingClientRect = () => new DOMRect(left, 0, width, height)
    parent.appendChild(el)
    return { id, el }
  }

  function setup(
    style: object,
    options: Parameters<typeof createVisualLinker>[1] = {},
    blocks?: { a: number; b: number },
  ) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, mergeConfig({ ports: { show: false } }, options))
    const aLeft = blocks?.a ?? 0
    const bLeft = blocks?.b ?? 300
    engine.setBlocks([makeBlock('a', aLeft, container), makeBlock('b', bLeft, container)])
    engine.setConnections([{ id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style }])
    const line = () => container.querySelector('path.vl-connection') as SVGPathElement
    const maskPath = () => container.querySelector('mask path.vl-draw-mask') as SVGPathElement | null
    const hit = () => container.querySelector('path.vl-connection-hit') as SVGPathElement
    return { container, line, maskPath, hit }
  }

  function refEase(x: number, x1: number, y1: number, x2: number, y2: number): number {
    let lo = 0
    let hi = 1
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      const u = 1 - mid
      const xm = 3 * u * u * mid * x1 + 3 * u * mid * mid * x2 + mid * mid * mid
      if (xm < x) lo = mid
      else hi = mid
    }
    const t = (lo + hi) / 2
    const u = 1 - t
    return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t
  }

  it('1. omit new fields — mask 64, linear t, same as 0.5.3', () => {
    const clock = mockDrawClock()
    const { maskPath, line } = setup({ draw: { duration: 1000, opacity: { from: 0.2, to: 0.8 } } })
    expect(maskPath()!.getAttribute('stroke-width')).toBe(String(DRAW_MASK_STROKE_WIDTH))
    expect(resolveDraw({ duration: 1000 }, undefined)).toEqual({
      duration: 1000,
      opacity: null,
      ...LINEAR_DRAW,
    })
    clock.advance(500)
    expect(Number(line().style.strokeOpacity)).toBeCloseTo(0.5)
    expect(Number(maskPath()!.style.strokeDashoffset)).toBeCloseTo(0.5)
  })

  it('2. path length 100px, width 1.3, maskWidth auto — cap is not ~32px', () => {
    mockDrawClock()
    const { maskPath } = setup(
      { curve: 'straight', width: 1.3, draw: { duration: 1000, maskWidth: 'auto' } },
      {},
      { a: 0, b: 200 },
    )
    const length = Number(maskPath()!.getAttribute('data-vl-length'))
    expect(length).toBeCloseTo(100, 0)
    expect(Number(maskPath()!.style.strokeDasharray)).toBe(1)
    const width = Number(maskPath()!.getAttribute('stroke-width'))
    expect(width).toBeCloseTo(autoDrawMaskWidth(1.3))
    expect(width).toBeLessThan(20)
    expect(width / 2).toBeLessThan(length * 0.1 + 1e-6)
  })

  it('2b. at progress 0.2 the auto mask tip is not ~30px ahead of a 32px cap', () => {
    const clock = mockDrawClock()
    const { maskPath } = setup(
      { curve: 'straight', width: 1.3, draw: { duration: 1000, maskWidth: 'auto' } },
      {},
      { a: 0, b: 200 },
    )
    clock.advance(200)
    const length = Number(maskPath()!.getAttribute('data-vl-length'))
    const revealed = length * (1 - Number(maskPath()!.style.strokeDashoffset))
    const cap = Number(maskPath()!.getAttribute('stroke-width')) / 2
    expect(revealed).toBeCloseTo(length * 0.2, 0)
    expect(cap).toBeCloseTo(autoDrawMaskWidth(1.3) / 2)
    expect(revealed + cap).toBeLessThan(length * 0.2 + 32 - 5)
  })

  it('3. cubic-bezier(0.2, 0, 0, 1) at raw 0.2 matches CSS bezier; reverse uses the same ease(u)', () => {
    const curve = parseDrawEasing('cubic-bezier(0.2, 0, 0, 1)')!
    const expected = refEase(0.2, 0.2, 0, 0, 1)
    expect(sampleCubicBezier(curve, 0.2)).toBeCloseTo(expected, 2)
    expect(Math.abs(sampleCubicBezier(curve, 0.2) - expected)).toBeLessThan(0.02)

    const clock = mockDrawClock()
    const { maskPath } = setup({
      draw: { duration: 1000, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    })
    clock.advance(200)
    const progress = 1 - Number(maskPath()!.style.strokeDashoffset)
    expect(progress).toBeCloseTo(expected, 1)
    expect(Math.abs(progress - expected)).toBeLessThan(0.02)

    clock.advance(800)
    expect(engine!.draw.reverse('ab')).toBe(true)
    clock.advance(200)
    const reverseProgress = 1 - Number(maskPath()!.style.strokeDashoffset)
    expect(reverseProgress).toBeCloseTo(1 - expected, 1)
  })

  it('4. unset fps — paintDraw / rAF over 200ms is ~refresh×0.2, not ~8–12', () => {
    const clock = mockDrawClock()
    let paints = 0
    const { container } = setup({ draw: { duration: 1000 } })
    engine!.on('draw', () => {
      paints++
    })
    paints = 0
    engine!.draw.restart('ab')
    const startPaints = paints
    for (let i = 0; i < 12; i++) clock.advance(1000 / 60)
    const ticks = paints - startPaints
    expect(ticks).toBeGreaterThan(10)
    expect(ticks).toBeLessThan(16)
    expect(container.querySelector('mask path.vl-draw-mask')).toBeTruthy()
  })

  it('5. fps: 8 holds progress in ~8 steps over 1s; omit fps does not', () => {
    const clock = mockDrawClock()
    const stepped: number[] = []
    setup({ draw: { duration: 1000, fps: 8 } })
    engine!.on('draw', ({ progress }) => {
      stepped.push(Math.round(progress * 1000) / 1000)
    })
    engine!.draw.restart('ab')
    stepped.length = 0
    for (let i = 0; i < 60; i++) clock.advance(1000 / 60)
    const uniqueStepped = new Set(stepped)
    expect(uniqueStepped.size).toBeGreaterThan(6)
    expect(uniqueStepped.size).toBeLessThan(12)

    engine?.destroy()
    const linear: number[] = []
    setup({ draw: { duration: 1000 } })
    engine!.on('draw', ({ progress }) => {
      linear.push(Math.round(progress * 1000) / 1000)
    })
    engine!.draw.restart('ab')
    linear.length = 0
    for (let i = 0; i < 12; i++) clock.advance(1000 / 60)
    expect(new Set(linear).size).toBeGreaterThan(8)
  })

  it('6. opacity: true still multiplies eased progress; hit path unchanged', () => {
    const clock = mockDrawClock()
    const curve = parseDrawEasing('cubic-bezier(0.2, 0, 0, 1)')!
    const { line, hit } = setup({
      opacity: 0.5,
      draw: { duration: 1000, opacity: true, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    })
    clock.advance(200)
    const eased = sampleCubicBezier(curve, 0.2)
    expect(Number(line().style.strokeOpacity)).toBeCloseTo(0.5 * eased, 2)
    expect(hit().style.strokeOpacity).toBe('')
    expect(hit().style.opacity).toBe('')
    expect(hit().style.pointerEvents).toBe('')
  })

  it('play without draw config still has duration 400, no easing, no fps, mask 64', () => {
    mockDrawClock()
    const { maskPath, line } = setup({})
    expect(engine!.draw.play('ab')).toBe(true)
    expect(maskPath()!.getAttribute('stroke-width')).toBe(String(DRAW_MASK_STROKE_WIDTH))
    expect(line().style.strokeOpacity).toBe('')
    expect(quantizeDrawTime(0.2, 200, 1000, null)).toBeCloseTo(0.2)
    expect(computeDrawProgress(0, 1, 0.2, 200, 1000, null, null)).toBeCloseTo(0.2)
  })

  it('paintDraw with fade off does not rewrite a resting sibling port', () => {
    const clock = mockDrawClock()
    const container = document.createElement('div')
    document.body.appendChild(container)
    engine = createVisualLinker(container, { ports: { show: 'connected' } })
    engine.setBlocks([makeBlock('a', 0, container), makeBlock('b', 300, container), makeBlock('c', 600, container)])
    engine.setConnections([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style: { draw: { duration: 1000 } } },
      { id: 'ac', from: { blockId: 'a' }, to: { blockId: 'c' } },
    ])
    const dots = () => [...container.querySelectorAll('circle.vl-port')] as SVGCircleElement[]
    const resting = dots().map((dot) => dot.style.opacity)
    clock.advance(200)
    expect(dots().map((dot) => dot.style.opacity)).toEqual(resting)
  })

  it('invalid easing string falls back to linear and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(parseDrawEasing('ease-in-out')).toBeNull()
    expect(parseDrawEasing('not-a-curve')).toBeNull()
    expect(warn).toHaveBeenCalled()
    expect(computeDrawProgress(0, 1, 0.2, 200, 1000, parseDrawEasing('bogus'), null)).toBeCloseTo(0.2)
  })
})
