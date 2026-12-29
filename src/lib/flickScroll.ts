import { useEffect } from 'react'
import { useLenis } from 'lenis/react'
import { shouldReduceMotion } from './motion'

const MIN_DISTANCE = 60 // px dragged up or down
const MIN_SPEED = 1     // px per ms over the last 100 ms: slower drags do nothing
const CARRY_MS = 500    // how far a flick carries: speed x this

/** Mouse only: a very fast up / down drag on the Work cards scrolls the page. Sideways drags stay with the carousel. */
export function useFlickScroll() {
  const lenis = useLenis()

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
