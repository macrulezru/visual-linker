import { defineComponent, h, withDirectives } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConnectionDescriptor } from '@macrulez/visual-linker-core'
import { VisualLinker } from '../src/VisualLinker'
import { vVlBlock } from '../src/directives'

afterEach(() => {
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
    advance(ms: number) {
      now += ms
      const queued = frames.splice(0)
      for (const cb of queued) cb(now)
    },
  }
}

describe('#port scope opacity tracks play/reverse', () => {
  it('passes pointFactor as opacity and follows play / reverse', async () => {
    const clock = mockDrawClock()
    const seen: number[] = []
    const connections: ConnectionDescriptor[] = [
      {
        id: 'ab',
        from: { blockId: 'a' },
        to: { blockId: 'b' },
        style: { draw: { duration: 1000, opacity: true } },
      },
    ]

    const Host = defineComponent({
      setup() {
        return () =>
          h(
            VisualLinker,
            {
              connections,
              config: { ports: { show: 'connected' } },
            },
            {
              default: () => [
                withDirectives(h('div', { class: 'card-a' }, 'A'), [[vVlBlock, 'a']]),
                withDirectives(h('div', { class: 'card-b' }, 'B'), [[vVlBlock, 'b']]),
              ],
              port: ({ opacity }: { opacity: number }) => {
                seen.push(opacity)
                return h('i', { class: 'dot', style: { opacity: String(opacity) } })
              },
            },
          )
      },
    })
    const wrapper = mount(Host, { attachTo: document.body })
    await flushPromises()

    expect(seen.length).toBeGreaterThan(0)
    expect(seen.at(-1)).toBeCloseTo(0)

    clock.advance(1000)
    await flushPromises()
    expect(seen.at(-1)).toBeCloseTo(1)

    const linker = wrapper.findComponent(VisualLinker)
    const draw = (linker.vm as unknown as { draw: { reverse(id: string): boolean } }).draw
    expect(draw.reverse('ab')).toBe(true)
    clock.advance(1000)
    await flushPromises()
    expect(seen.at(-1)).toBeCloseTo(0)

    wrapper.unmount()
  })
})
