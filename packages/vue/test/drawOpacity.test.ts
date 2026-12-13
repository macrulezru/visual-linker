import { defineComponent, h, ref, withDirectives } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConnectionDescriptor } from '@macrulez/visual-linker-core'
import { VisualLinker } from '../src/VisualLinker'
import { vVlBlock } from '../src/directives'

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('style.draw.opacity is reactive', () => {
  it('applies fade when style.draw.opacity is set and drops it when omitted', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    const connections = ref<ConnectionDescriptor[]>([
      {
        id: 'ab',
        from: { blockId: 'a' },
        to: { blockId: 'b' },
        style: { draw: { duration: 0, opacity: true } },
      },
    ])

    const Host = defineComponent({
      setup() {
        return () =>
          h(VisualLinker, { connections: connections.value }, () => [
            withDirectives(h('div', { class: 'card-a' }, 'A'), [[vVlBlock, 'a']]),
            withDirectives(h('div', { class: 'card-b' }, 'B'), [[vVlBlock, 'b']]),
          ])
      },
    })
    const wrapper = mount(Host, { attachTo: document.body })
    await flushPromises()

    const line = () => document.querySelector('path.vl-connection') as SVGPathElement
    expect(line()).toBeTruthy()
    expect(Number(line().style.strokeOpacity || 1)).toBeCloseTo(1)

    connections.value = [
      {
        id: 'ab',
        from: { blockId: 'a' },
        to: { blockId: 'b' },
        style: { draw: { duration: 0 } },
      },
    ]
    await flushPromises()
    expect(line().style.strokeOpacity).toBe('')

    connections.value = [
      {
        id: 'ab',
        from: { blockId: 'a' },
        to: { blockId: 'b' },
        style: { draw: { duration: 0, opacity: { from: 0.2, to: 0.8 } } },
      },
    ]
    await flushPromises()
    expect(Number(line().style.strokeOpacity)).toBeCloseTo(0.8)

    wrapper.unmount()
  })
})

describe('static line opacity', () => {
  it('paints source-block opacity on a connector that has no draw', async () => {
    const connections = ref<ConnectionDescriptor[]>([
      { id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' }, style: { opacity: 0.8 } },
    ])

    const Host = defineComponent({
      setup() {
        return () =>
          h(VisualLinker, { connections: connections.value }, () => [
            withDirectives(h('div', { 'data-vl-opacity': '0.4' }, 'A'), [[vVlBlock, 'a']]),
            withDirectives(h('div', {}, 'B'), [[vVlBlock, 'b']]),
          ])
      },
    })
    const wrapper = mount(Host, { attachTo: document.body })
    await flushPromises()

    const line = () => document.querySelector('path.vl-connection') as SVGPathElement
    expect(Number(line().style.strokeOpacity)).toBeCloseTo(0.8)

    connections.value = [{ id: 'ab', from: { blockId: 'a' }, to: { blockId: 'b' } }]
    await flushPromises()
    expect(Number(line().style.strokeOpacity)).toBeCloseTo(0.4)

    wrapper.unmount()
  })
})

describe('style.draw easing / maskWidth / fps are JSON-serializable', () => {
  it('accepts cubic-bezier, maskWidth auto, and fps on a connection', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    const connections = ref<ConnectionDescriptor[]>([
      {
        id: 'ab',
        from: { blockId: 'a' },
        to: { blockId: 'b' },
        style: {
          draw: {
            duration: 0,
            opacity: true,
            easing: 'cubic-bezier(0.2, 0, 0, 1)',
            maskWidth: 'auto',
            fps: 12,
          },
        },
      },
    ])
    expect(() => JSON.stringify(connections.value)).not.toThrow()

    const Host = defineComponent({
      setup() {
        return () =>
          h(VisualLinker, { connections: connections.value }, () => [
            withDirectives(h('div', { class: 'card-a' }, 'A'), [[vVlBlock, 'a']]),
            withDirectives(h('div', { class: 'card-b' }, 'B'), [[vVlBlock, 'b']]),
          ])
      },
    })
    const wrapper = mount(Host, { attachTo: document.body })
    await flushPromises()
    expect(document.querySelector('path.vl-connection')).toBeTruthy()
    wrapper.unmount()
  })
})
