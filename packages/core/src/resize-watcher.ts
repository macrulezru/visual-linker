/** Batches ResizeObserver callbacks for any number of observed elements into one rAF-scheduled notification. */

const TRANSFORM_PROPERTY = /\b(transform|translate|rotate|scale)\b/

function layoutSignature(el: HTMLElement): string {
  const inline = `${el.style.transform}|${el.style.translate}|${el.style.rotate}|${el.style.scale}`
  if (typeof getComputedStyle !== 'function') return inline
  try {
    const style = getComputedStyle(el)
    return `${style.transform}|${style.translate}|${style.rotate}|${style.scale}|${inline}`
  } catch {
    return inline
  }
}

function isTransformTransition(event: Event): boolean {
  if (!(event instanceof TransitionEvent) && event.type.startsWith('transition')) return true
  if (!(event instanceof TransitionEvent)) return event.type.startsWith('animation')
  const property = event.propertyName
  return !property || property === 'all' || TRANSFORM_PROPERTY.test(property)
}

export function createResizeWatcher(onChange: () => void) {
  const observed = new Set<HTMLElement>()
  const signatures = new Map<HTMLElement, string>()
  const cleanups = new Map<HTMLElement, () => void>()
  let scheduled = false
  let followFrame = 0
  let stableFrames = 0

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

  function followTransforms() {
    if (followFrame) return
    stableFrames = 0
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

  function onTransformEvent(event: Event) {
    if (event.type.startsWith('transition') && !isTransformTransition(event)) return
    sample()
    followTransforms()
    schedule()
  }

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)

  function attach(el: HTMLElement) {
    const onRun = (event: Event) => onTransformEvent(event)
    el.addEventListener('transitionrun', onRun)
    el.addEventListener('transitionstart', onRun)
    el.addEventListener('animationstart', onRun)
    const mutations =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            followTransforms()
            schedule()
          })
    mutations?.observe(el, { attributes: true, attributeFilter: ['style', 'class'] })
    signatures.set(el, layoutSignature(el))
    cleanups.set(el, () => {
      el.removeEventListener('transitionrun', onRun)
      el.removeEventListener('transitionstart', onRun)
      el.removeEventListener('animationstart', onRun)
      mutations?.disconnect()
    })
  }

  function detach(el: HTMLElement) {
    cleanups.get(el)?.()
    cleanups.delete(el)
    signatures.delete(el)
  }

  return {
    observe(el: HTMLElement) {
      if (observed.has(el)) return
      observed.add(el)
      observer?.observe(el)
      attach(el)
    },
    sync(next: ReadonlySet<HTMLElement>) {
      for (const el of [...observed]) {
        if (!next.has(el)) {
          observer?.unobserve(el)
          detach(el)
          observed.delete(el)
        }
      }
      for (const el of next) {
        if (observed.has(el)) continue
        observed.add(el)
        observer?.observe(el)
        attach(el)
      }
    },
    size: () => observed.size,
    unobserveAll() {
      for (const el of observed) {
        observer?.unobserve(el)
        detach(el)
      }
      observed.clear()
    },
    scheduleNow: schedule,
    destroy() {
      if (followFrame) cancelAnimationFrame(followFrame)
      followFrame = 0
      observer?.disconnect()
      for (const el of observed) detach(el)
      observed.clear()
      signatures.clear()
    },
  }
}
