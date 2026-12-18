import { useEffect, useState, type RefObject } from 'react'
import { inSafeTriangle, pointInBox, unionBox, type Point } from './safeTriangle'

/**
 * Where the Copy button is a hover pop-up next to the Email button: a mouse (or pen) that can hover, and a wide screen.
 * Keep in sync with the pop-up block in src/email-copy.css. Everywhere else the Copy button is always shown in the row.
 */
export const POPOVER_QUERY = '(hover: hover) and (pointer: fine) and (min-width: 1024px)'

/** Is this media query true right now? (and it follows changes, e.g. resizing the window or docking a tablet keyboard) */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatches(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return matches
}

interface HoverIntentOptions {
  /** The element the pointer hovers to ask for the pop-up (the Email button) */
  trigger: RefObject<HTMLElement | null>
  /** The pop-up (the Copy button). It must stay in the layout while closed (opacity 0, no pointer events), never display: none */
  target: RefObject<HTMLElement | null>
  enabled: boolean
  /** The pointer must rest on the trigger this long before the pop-up opens (ms): a pointer only passing by opens nothing */
  openDelay?: number
  /** Grace time after the pointer clearly heads somewhere else (ms) */
  closeDelay?: number
  /** While the pointer is in the safe triangle but has stopped, give up after this long (ms) */
  idleDelay?: number
}

const PAD = 6 // px of forgiveness around the trigger, the pop-up and the strip between them

/**
 * Hover intent with a safe triangle. Returns true while the pop-up should be shown.
 *
 *  open   the pointer rests on the trigger for `openDelay` ms
 *  stay   the pointer is on the trigger, on the pop-up, or crossing the strip between them (their union box), or it is
 *         inside the safe triangle: from the last point inside to the edge of the pop-up that faces it
 *  close  the pointer heads anywhere else (after `closeDelay`), and at once on: scroll, Escape, the pointer leaving the
 *         window, the window losing focus, the tab being hidden, or the page starting a glide to another section
 *
 * Only a mouse or pen counts. A document-level pointermove listener exists only while the pointer is near the trigger or
 * the pop-up is open, so the rest of the time this costs nothing.
 */
export function useHoverIntent({ trigger, target, enabled, openDelay = 80, closeDelay = 140, idleDelay = 520 }: HoverIntentOptions): boolean {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const triggerEl = trigger.current
    const targetEl = target.current
    if (!enabled || !triggerEl || !targetEl) {
      setOpen(false)
      return
    }

    let isOpen = false
    let tracking = false
    let apex: Point | null = null // the last pointer position that was inside the trigger or the pop-up area
    let openTimer = 0
    let closeTimer = 0
    let closeIsShort = false

    const set = (value: boolean) => {
      if (value === isOpen) return
      isOpen = value
      setOpen(value)
    }
    const clearOpen = () => {
      window.clearTimeout(openTimer)
      openTimer = 0
    }
    const clearClose = () => {
      window.clearTimeout(closeTimer)
      closeTimer = 0
      closeIsShort = false
    }
    const scheduleClose = (ms: number, short: boolean) => {
      window.clearTimeout(closeTimer)
      closeIsShort = short
      closeTimer = window.setTimeout(closeNow, ms)
    }

    function closeNow() {
      clearOpen()
      clearClose()
      apex = null
      set(false)
      stopTracking()
    }

    function onMove(e: PointerEvent) {
      if (e.pointerType === 'touch') return
      const p: Point = { x: e.clientX, y: e.clientY }
      const t = triggerEl!.getBoundingClientRect()

      if (!isOpen) {
        if (pointInBox(p, t, PAD)) {
          apex = p
          if (!openTimer) {
            openTimer = window.setTimeout(() => {
              openTimer = 0
              set(true)
            }, openDelay)
          }
        } else {
          // it left before the pop-up opened: it was only passing by
          clearOpen()
          apex = null
          stopTracking()
        }
        return
      }

      const g = targetEl!.getBoundingClientRect()
      if (pointInBox(p, unionBox(t, g), PAD)) {
        apex = p
        clearClose()
        return
      }
      if (apex && inSafeTriangle(p, apex, g)) {
        // on its way to the pop-up: keep it, but not for ever if the pointer stops half way
        scheduleClose(idleDelay, false)
        return
      }
      if (!closeTimer || !closeIsShort) scheduleClose(closeDelay, true)
    }

    function startTracking() {
      if (tracking) return
      tracking = true
      document.addEventListener('pointermove', onMove, { passive: true })
    }
    function stopTracking() {
      if (!tracking) return
      tracking = false
      document.removeEventListener('pointermove', onMove)
    }

    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      startTracking()
      onMove(e)
    }
    const onScroll = () => {
      if (isOpen) closeNow()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) closeNow()
    }
    const onHidden = () => {
      if (document.hidden) closeNow()
    }

    triggerEl.addEventListener('pointerenter', onEnter)
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', closeNow)
    window.addEventListener('nav-glide-start', closeNow)
    document.addEventListener('visibilitychange', onHidden)
    document.documentElement.addEventListener('pointerleave', closeNow)

    return () => {
      triggerEl.removeEventListener('pointerenter', onEnter)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', closeNow)
      window.removeEventListener('nav-glide-start', closeNow)
      document.removeEventListener('visibilitychange', onHidden)
      document.documentElement.removeEventListener('pointerleave', closeNow)
      stopTracking()
      clearOpen()
      clearClose()
      isOpen = false
      setOpen(false)
    }
  }, [trigger, target, enabled, openDelay, closeDelay, idleDelay])

  return open
}
