import { useEffect } from 'react'
import { useLenis } from 'lenis/react'
import { shouldReduceMotion } from './motion'

const MIN_DISTANCE = 60 // px dragged up or down
const MIN_SPEED = 1     // px per ms over the last 100 ms: slower drags do nothing
const CARRY_MS = 500    // how far a flick carries: speed x this
const TICK_WAIT = 150   // a wheel tick followed by another within this many ms is a fast scroll
const FAST_HOLD = 300   // a fast scroll stays "fast" until the wheel has been quiet this long
const MIN_TICK = 40     // smaller wheel steps come from a trackpad swipe, not a mouse notch

/**
 * Mouse wheel on a Work card: ONE tick moves the cards sideways by one; a fast scroll moves only the page.
 * It takes the wheel before the carousel's own handler (Projects.tsx) does, and steps the carousel by handing that
 * handler a sideways tick. At the first / last card the handler declines it, and the page scrolls instead.
 */
function useWheelOnCards() {
  const lenis = useLenis()

  useEffect(() => {
    if (!lenis) return
    let pending: { delta: number; timer: number } | null = null
    let fastUntil = 0
    let target = 0
    let lastScroll = -Infinity

    const scrollPage = (delta: number) => {
      const now = performance.now()
      target = (now - lastScroll < FAST_HOLD ? target : lenis.scroll) + delta
      target = Math.max(0, Math.min(lenis.limit, target))
      lastScroll = now
      lenis.scrollTo(target, { immediate: shouldReduceMotion() })
    }
    const drop = () => {
      if (pending) window.clearTimeout(pending.timer)
      pending = null
    }

    const onWheel = (e: WheelEvent) => {
      const stage = (e.target as Element).closest?.('.work-stage')
      // Sideways swipes and pinch-zoom stay as they were
      if (!stage || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
      e.preventDefault()
      e.stopPropagation()

      const now = performance.now()
      const onCard = (e.target as Element).closest('[data-card]')
      if (pending || now < fastUntil || Math.abs(delta) < MIN_TICK || !onCard) {
        const held = pending?.delta ?? 0
        if (pending || now < fastUntil) fastUntil = now + FAST_HOLD
        drop()
        scrollPage(held + delta)
        return
      }
      pending = {
        delta,
        timer: window.setTimeout(() => {
          pending = null
          const step = new WheelEvent('wheel', { deltaX: Math.sign(delta) * 100, cancelable: true })
          if (stage.dispatchEvent(step)) scrollPage(delta) // nobody took it: end of the row
        }, TICK_WAIT),
      }
    }

    window.addEventListener('wheel', onWheel, { capture: true, passive: false })
    return () => {
      drop()
      window.removeEventListener('wheel', onWheel, true)
    }
  }, [lenis])
}

/** Mouse only: a very fast up / down drag on the Work cards scrolls the page. Sideways drags stay with the carousel. */
export function useFlickScroll() {
  const lenis = useLenis()
  useWheelOnCards()

  useEffect(() => {
    if (!lenis) return
    let start: { x: number; y: number } | null = null
    let samples: { y: number; t: number }[] = []

    const down = (e: PointerEvent) => {
      const onCards = (e.target as Element).closest?.('.work-stage')
      start = e.pointerType === 'mouse' && e.button === 0 && onCards ? { x: e.clientX, y: e.clientY } : null
      samples = [{ y: e.clientY, t: e.timeStamp }]
    }
    const move = (e: PointerEvent) => {
      if (!start) return
      samples.push({ y: e.clientY, t: e.timeStamp })
      if (samples.length > 8) samples.shift()
    }
    const up = (e: PointerEvent) => {
      const from = start
      start = null
      if (!from) return
      const dx = e.clientX - from.x
      const dy = e.clientY - from.y
      const first = samples.find((s) => e.timeStamp - s.t < 100)
      if (!first || Math.abs(dy) < MIN_DISTANCE || Math.abs(dy) < Math.abs(dx) * 1.5) return
      const speed = (e.clientY - first.y) / Math.max(e.timeStamp - first.t, 1)
      if (Math.abs(speed) < MIN_SPEED || Math.sign(speed) !== Math.sign(dy)) return

      // The release must not also count as a click that opens a certificate
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallow, true))

      // Drag up = page moves down, like swiping a touch screen
      const limit = window.innerHeight * 1.5
      const distance = Math.max(-limit, Math.min(limit, -speed * CARRY_MS))
      lenis.scrollTo(lenis.scroll + distance, { immediate: shouldReduceMotion() })
    }
    const cancel = () => { start = null }

    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', cancel, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', cancel, true)
    }
  }, [lenis])
}
