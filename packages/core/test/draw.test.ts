import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  drawRevealOffset,
  estimatePathLength,
  lerpDrawOpacity,
  mergeDraw,
  resolveDraw,
  resolveDrawDuration,
  resolveDrawOpacity,
} from '../src/draw'
import { DASH_PATTERN, DEFAULT_DRAW_DURATION } from '../src/params'
import { mergeConfig } from '../src/config'
import { createVisualLinker, type VisualLinker } from '../src/visual-linker'

describe('resolveDraw', () => {
  it('is off unless enabled; own setting beats the default, and `false` opts out of an inherited one', () => {
    expect(resolveDraw(undefined, undefined)).toBeNull()
    expect(resolveDraw(false, true)).toBeNull()
    expect(resolveDraw(undefined, true)).toEqual({ duration: DEFAULT_DRAW_DURATION, opacity: null })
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
    })
    expect(resolveDraw(true, { duration: 90, opacity: true })).toEqual({
      duration: 90,
      opacity: { from: 0, to: 1 },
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
    const length = Number(maskPath()!.style.strokeDasharray)
    expect(length).toBeGreaterThan(0)
    expect(Number(maskPath()!.style.strokeDashoffset)).toBeCloseTo(length)
    expect(maskPath()!.getAttribute('pathLength')).toBe(String(length))
  })

  it('keeps a dashed stroke looking dashed while the mask grows', () => {
    const { line, maskPath } = setup({ dashed: true, draw: { duration: 800 } })
    expect(line().style.strokeDasharray).toBe(DASH_PATTERN)
    const length = Number(maskPath()!.style.strokeDasharray)
    expect(length).toBeGreaterThan(10)
    expect(maskPath()!.style.strokeDasharray).not.toBe(DASH_PATTERN)
  })

  it('play / reverse / pause / restart drive a single line', () => {
    const { line, maskPath } = setup({ draw: { duration: 0 } })
    // duration 0 autoplay finishes immediately — mask is dropped at progress 1
    expect(line().getAttribute('mask')).toBeNull()

    expect(engine!.draw.reverse('ab')).toBe(true)
    expect(line().getAttribute('mask')).toBeTruthy()
    expect(Number(maskPath()!.style.strokeDashoffset)).toBeCloseTo(Number(maskPath()!.style.strokeDasharray))

    expect(engine!.draw.play('ab')).toBe(true)
    expect(line().getAttribute('mask')).toBeNull()

    expect(engine!.draw.restart('ab')).toBe(true)
    expect(Number(maskPath()!.style.strokeDashoffset)).toBeCloseTo(Number(maskPath()!.style.strokeDasharray))

    expect(engine!.draw.pause('ab')).toBe(true)
    expect(engine!.draw.play('missing')).toBe(false)
  })

  it('recalculates path length when the path changes', () => {
    const { maskPath } = setup({ draw: { duration: 1000 } })
    const before = Number(maskPath()!.style.strokeDasharray)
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
    const after = Number(maskPath()!.style.strokeDasharray)
    expect(after).toBeGreaterThan(before)
    expect(maskPath()!.getAttribute('pathLength')).toBe(String(after))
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
