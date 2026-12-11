/** Batches ResizeObserver callbacks for any number of observed elements into one rAF-scheduled notification. */

import { prefersReducedMotion } from './draw'

const FOLLOW_PROPERTY = /\b(transform|translate|rotate|scale|left|top|right|bottom|inset|margin|padding)\b/

const ROOT_EVENTS = [
  'transitionrun',
  'transitionstart',
  'transitionend',
  'animationstart',
  'animationiteration',
  'animationend',
] as const

/** Layout signature is the live box — ancestor translate shows up here even when the node itself has `translate: none`. */
function layoutSignature(el: HTMLElement): string {
  try {
    const rect = el.getBoundingClientRect()
    return `${rect.left},${rect.top},${rect.right},${rect.bottom},${rect.width},${rect.height}`
  } catch {
    return ''
  }
}

function isFollowTransition(event: Event): boolean {
  if (!(event instanceof TransitionEvent) && event.type.startsWith('transition')) return true
  if (!(event instanceof TransitionEvent)) return event.type.startsWith('animation')
  const property = event.propertyName
  return !property || property === 'all' || FOLLOW_PROPERTY.test(property)
}

function ancestorsWithin(el: HTMLElement, root: HTMLElement | undefined): HTMLElement[] {
  if (!root || (el !== root && !root.contains(el))) return [el]
  const chain: HTMLElement[] = []
  let node: HTMLElement | null = el
  while (node) {
    chain.push(node)
    if (node === root) break
    node = node.parentElement
  }
  return chain
}

export function createResizeWatcher(onChange: () => void, root?: HTMLElement) {
  const observed = new Set<HTMLElement>()
  const signatures = new Map<HTMLElement, string>()
  const elementCleanups = new Map<HTMLElement, () => void>()
  const mutationCleanups = new Map<HTMLElement, () => void>()
  let scheduled = false
  let followFrame = 0
  let stableFrames = 0
  let rootAttached = false

  function schedule() {
    if (scheduled) return
    scheduled = true
    requestAnimationFrame(() => {
      scheduled = false
      onChange()
    })
  }

  function sample(): boolean {
    let changed = false
    for (const el of observed) {
      const next = layoutSignature(el)
      if (signatures.get(el) !== next) {
        signatures.set(el, next)
        changed = true
      }
    }
    return changed
  }

  function followLayout() {
    if (prefersReducedMotion()) {
      schedule()
      return
    }
    stableFrames = 0
    if (followFrame) return
    const tick = () => {
      followFrame = 0
      if (sample()) {
        stableFrames = 0
        schedule()
      } else {
        stableFrames++
      }
      if (stableFrames < 2) {
        schedule()
        followFrame = requestAnimationFrame(tick)
      }
    }
    followFrame = requestAnimationFrame(tick)
  }

  function onLayoutEvent(event: Event) {
    if (event.type.startsWith('transition') && !isFollowTransition(event)) return
    sample()
    followLayout()
    schedule()
  }

  function attachMutations(el: HTMLElement) {
    if (mutationCleanups.has(el)) return
    const mutations =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            followLayout()
            schedule()
          })
    mutations?.observe(el, { attributes: true, attributeFilter: ['style', 'class'] })
    mutationCleanups.set(el, () => mutations?.disconnect())
  }

  function detachMutations(el: HTMLElement) {
    mutationCleanups.get(el)?.()
    mutationCleanups.delete(el)
  }

  function syncMutations() {
    const wanted = new Set<HTMLElement>()
    if (root) wanted.add(root)
    for (const el of observed) {
      for (const node of ancestorsWithin(el, root)) wanted.add(node)
    }
    for (const el of [...mutationCleanups.keys()]) {
      if (!wanted.has(el)) detachMutations(el)
    }
    for (const el of wanted) attachMutations(el)
  }

  function attachElement(el: HTMLElement) {
    const onRun = (event: Event) => onLayoutEvent(event)
    el.addEventListener('transitionrun', onRun)
    el.addEventListener('transitionstart', onRun)
    el.addEventListener('animationstart', onRun)
    elementCleanups.set(el, () => {
      el.removeEventListener('transitionrun', onRun)
      el.removeEventListener('transitionstart', onRun)
      el.removeEventListener('animationstart', onRun)
    })
    signatures.set(el, layoutSignature(el))
  }

  function detachElement(el: HTMLElement) {
    elementCleanups.get(el)?.()
    elementCleanups.delete(el)
    signatures.delete(el)
  }

  function attachRoot() {
    if (!root || rootAttached) return
    rootAttached = true
    for (const type of ROOT_EVENTS) {
      root.addEventListener(type, onLayoutEvent, true)
      root.addEventListener(type, onLayoutEvent, false)
    }
  }

  function detachRoot() {
    if (!root || !rootAttached) return
    rootAttached = false
    for (const type of ROOT_EVENTS) {
      root.removeEventListener(type, onLayoutEvent, true)
      root.removeEventListener(type, onLayoutEvent, false)
    }
  }

  attachRoot()

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)

  return {
    observe(el: HTMLElement) {
      if (observed.has(el)) return
      observed.add(el)
      observer?.observe(el)
      attachElement(el)
      syncMutations()
    },
    sync(next: ReadonlySet<HTMLElement>) {
      for (const el of [...observed]) {
        if (!next.has(el)) {
          observer?.unobserve(el)
          detachElement(el)
          observed.delete(el)
        }
      }
      for (const el of next) {
        if (observed.has(el)) continue
        observed.add(el)
        observer?.observe(el)
        attachElement(el)
      }
      syncMutations()
    },
    size: () => observed.size,
    unobserveAll() {
      for (const el of observed) {
        observer?.unobserve(el)
        detachElement(el)
      }
      observed.clear()
      syncMutations()
    },
    scheduleNow: schedule,
    destroy() {
      if (followFrame) cancelAnimationFrame(followFrame)
      followFrame = 0
      detachRoot()
      observer?.disconnect()
      for (const el of observed) detachElement(el)
      observed.clear()
      for (const el of [...mutationCleanups.keys()]) detachMutations(el)
      signatures.clear()
    },
  }
}
