import { afterEach, describe, expect, it } from 'vitest'
import { clientRectWithTransform, cssTransformTranslation } from '../src/geometry'
import { createVisualLinker, type VisualLinker } from '../src/visual-linker'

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

describe('cssTransformTranslation', () => {
  it('reads matrix, translate() and the CSS translate property', () => {
    const el = document.createElement('div')
    el.style.transform = 'matrix(1, 0, 0, 1, 40, 12)'
    expect(cssTransformTranslation(el)).toEqual({ x: 40, y: 12 })

    el.style.transform = 'translate(8px, 9px)'
    expect(cssTransformTranslation(el)).toEqual({ x: 8, y: 9 })

    el.style.transform = ''
    el.style.translate = '15px 4px'
    expect(cssTransformTranslation(el)).toEqual({ x: 15, y: 4 })
  })
})

describe('clientRectWithTransform', () => {
  it('adds the CSS offset when getBoundingClientRect is mocked (test DOM)', () => {
    const el = document.createElement('div')
    el.getBoundingClientRect = () => rectOf(100, 50, 80, 40)
    el.style.transform = 'translate(40px, 10px)'
    const box = clientRectWithTransform(el)
    expect(box.left).toBe(140)
    expect(box.top).toBe(60)
    expect(box.width).toBe(80)
    expect(box.height).toBe(40)
  })
})

describe('ports and lines follow CSS transform', () => {
  let engine: VisualLinker | undefined
  afterEach(() => {
    engine?.destroy()
    document.body.innerHTML = ''
  })

  it('includes a block transform in port and line coordinates', () => {
    const container = document.createElement('div')
    container.getBoundingClientRect = () => rectOf(0, 0, 800, 400)
    document.body.appendChild(container)
    const a = document.createElement('div')
    const b = document.createElement('div')
    a.getBoundingClientRect = () => rectOf(0, 0, 100, 40)
    b.getBoundingClientRect = () => rectOf(300, 0, 100, 40)
    a.style.transform = 'translate(40px, 0px)'
    container.append(a, b)

    engine = createVisualLinker(container, { ports: { show: true }, lines: { curve: 'straight' } })
    engine.setBlocks([
      { id: 'a', el: a },
      { id: 'b', el: b },
    ])
    engine.setConnections([{ id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' } }])

    const d = container.querySelector('path.vl-connection')!.getAttribute('d')!
    const startX = Number(d.split(' ')[1])
    expect(startX).toBeCloseTo(140, 0)

    let layout: { ports: { blockId: string; point: { x: number } }[] } | undefined
    engine.on('layout', (payload) => {
      layout = payload
    })
    engine.refresh()
    const portA = layout!.ports.find((port) => port.blockId === 'a')
    expect(portA?.point.x).toBeCloseTo(140, 0)
  })

  it('re-renders when a watched block transform changes', async () => {
    const container = document.createElement('div')
    container.getBoundingClientRect = () => rectOf(0, 0, 800, 400)
    document.body.appendChild(container)
    const a = document.createElement('div')
    const b = document.createElement('div')
    a.getBoundingClientRect = () => rectOf(0, 0, 100, 40)
    b.getBoundingClientRect = () => rectOf(300, 0, 100, 40)
    container.append(a, b)

    engine = createVisualLinker(container, { ports: { show: false }, lines: { curve: 'straight' } })
    engine.setBlocks([
      { id: 'a', el: a },
      { id: 'b', el: b },
    ])
    engine.setConnections([{ id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' } }])

    const startX = () => Number(container.querySelector('path.vl-connection')!.getAttribute('d')!.split(' ')[1])
    expect(startX()).toBeCloseTo(100, 0)

    a.style.transform = 'translate(50px, 0px)'
    await new Promise((resolve) => setTimeout(resolve, 20))
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await new Promise((resolve) => requestAnimationFrame(resolve))

    expect(startX()).toBeCloseTo(150, 0)
  })
})
