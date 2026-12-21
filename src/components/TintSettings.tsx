import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { OptionsOpenContext } from './HeaderControls'
import { TINT_MAX, TINT_MIN, commitTintPreview, getTintDefault, previewTint, useTint } from '../lib/tintSettings'
import '../tint-drag.css'

interface TintSettingsProps {
  /** Classes of the row button, so it carries the same look as the other rows of the Options list (e.g. "hdr-btn") */
  className?: string
}

const PANEL_W = 300 // px
const GAP = 10 // px between the row (or the list) and the panel
const EDGE = 12 // px kept free between the panel and the screen edge
const PANEL_FULL_H = 340 // px, about how tall the panel is when nothing needs to scroll
const PHONE_MAX = 767 // px, same breakpoint as the rest of the site
const CLOSE_MS = 220 // matches the closing transition in tint.css
/* Dragging the knob: slower than SLOW_PER_S (percent per second, smoothed) applies every percent live. Faster than that, the
   site waits and applies the value once the knob has settled (no movement for SETTLE_MS) or is let go. */
const SLOW_PER_S = 90
const SETTLE_MS = 140
const MIN_DT = 8 // ms, so two events fired in the same frame do not look infinitely fast

type Place = 'side' | 'below'

/**
 * The Tint row of the Options list (top left), just before Morph. It opens a small panel with ONE control: a themed slider
 * from 0 (fully clear glass) to 100 (fully solid). The default is 80 on desktop and tablet and 90 on phones. Every glass
 * surface of the site follows it, in both the light and the dark theme, and the choice is remembered (see
 * lib/tintSettings.ts for the value, tint.css for the look).
 *
 * Preview first, whole site on close: while the panel is open the slider only tints the Theme | Options button, the list and
 * the settings panels (a few elements, so dragging stays smooth). When the panel closes, for any reason, the value is saved
 * and the whole website takes it.
 *
 * Like the Cursor panel, it is drawn into <body> so no parent with overflow, filter or transform can clip or blur it.
 *  - Desktop and tablet: the panel opens beside the row, to its right, so it never covers the list.
 *  - Phones: the list is only as wide as the Theme | Options button, so the panel opens UNDER the list instead.
 * It carries data-lenis-prevent, otherwise the page's smooth-scroll library takes the wheel / touch from it.
 */
export default function TintSettings({ className = '' }: TintSettingsProps) {
  const tint = useTint()
  const tintDefault = getTintDefault() // 90 on a phone, 80 elsewhere (read on each render, so it follows a rotation)
  const uid = useId()
  const panelId = `${uid}-panel`
  const titleId = `${uid}-title`
  const hintId = `${uid}-hint`

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const scrollAt = useRef(0)

  const [open, setOpen] = useState(false) // what the person asked for
  const [present, setPresent] = useState(false) // the panel is in the page (kept a moment after closing, for the exit animation)
  const [shown, setShown] = useState(false) // the panel is in its open look (drives the CSS transition)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number; place: Place }>({
    left: EDGE,
    top: EDGE,
    width: PANEL_W,
    maxHeight: 420,
    place: 'side',
  })

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }, [])

  // The Options list that holds this row folded away: the panel goes with it
  const listOpen = useContext(OptionsOpenContext)
  useEffect(() => {
    if (!listOpen) setOpen(false)
  }, [listOpen])

  const openPanel = () => {
    const t = triggerRef.current
    if (t) {
      const r = t.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      const width = Math.min(PANEL_W, vw - 2 * EDGE)
      if (vw <= PHONE_MAX) {
        // Phone: under the whole list, lined up with its left edge
        const tray = (t.closest('.hcx-tray') ?? t).getBoundingClientRect()
        const top = Math.round(Math.max(EDGE, Math.min(tray.bottom + GAP, vh - 220 - EDGE)))
        setPos({
          left: Math.round(Math.max(EDGE, Math.min(tray.left, vw - width - EDGE))),
          top,
          width,
          maxHeight: Math.max(160, vh - top - EDGE),
          place: 'below',
        })
      } else {
        // Desktop / tablet: beside the row (to its right), sliding up far enough that a full-height panel still fits
        const want = Math.min(PANEL_FULL_H, vh - 2 * EDGE)
        const top = Math.round(Math.max(EDGE, Math.min(r.top, vh - want - EDGE)))
        setPos({
          left: Math.round(Math.max(EDGE, Math.min(r.right + GAP, vw - width - EDGE))),
          top,
          width,
          // whatever does not fit scrolls INSIDE the panel
          maxHeight: Math.max(160, vh - top - EDGE),
          place: 'side',
        })
      }
    }
    scrollAt.current = window.scrollY
    setOpen(true)
  }

  // The panel closed (click outside, Escape, scrolling away, the list folding, unmount): the whole site takes the tint now
  useEffect(() => {
    if (!open) return
    return () => commitTintPreview()
  }, [open])

  // Mount first, then flip to the open look one frame later so the entrance can animate. Closing does the reverse.
  useEffect(() => {
    if (open) {
      setPresent(true)
      let raf2 = 0
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setShown(true))
      })
      return () => {
        cancelAnimationFrame(raf1)
        cancelAnimationFrame(raf2)
      }
    }
    setShown(false)
    const id = window.setTimeout(() => setPresent(false), CLOSE_MS)
    return () => window.clearTimeout(id)
  }, [open])

  // Keyboard users land on the slider as soon as the panel is open
  useEffect(() => {
    if (shown) panelRef.current?.querySelector<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true })
  }, [shown])

  // Close on: a click outside, Escape, scrolling away, resizing, or the page gliding to another section
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const n = e.target as Node | null
      if (n && (panelRef.current?.contains(n) || triggerRef.current?.contains(n))) return
      close(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close(true)
      }
    }
    const onScroll = () => {
      if (Math.abs(window.scrollY - scrollAt.current) > 24) close(false)
    }
    const onAway = () => close(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onAway)
    window.addEventListener('nav-glide-start', onAway)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onAway)
      window.removeEventListener('nav-glide-start', onAway)
    }
  }, [open, close])

  // Tab stays inside the open panel
  const onPanelKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('[role="slider"], button:not([disabled]):not([tabindex="-1"])') ?? [],
    )
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (e.shiftKey && active === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  // The draggable bar (same look as the Morph switch). The knob follows the finger at once; the site follows by speed.
  const trackRef = useRef<HTMLDivElement>(null)
  const motion = useRef({ t: 0, v: 0, speed: 0, f: 0, timer: 0 })
  const [dragFrac, setDragFrac] = useState<number | null>(null) // 0..1 while the knob is held
  const [waiting, setWaiting] = useState(false) // dragging too fast: the site waits for the knob to settle

  // Moves the preview (Theme | Options area only). The whole site is only touched when the panel closes.
  const commit = useCallback((f: number) => {
    window.clearTimeout(motion.current.timer)
    setWaiting(false)
    previewTint(Math.round(f * TINT_MAX))
  }, [])
  useEffect(() => () => window.clearTimeout(motion.current.timer), [])

  const fracAt = (clientX: number) => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r || r.width <= 0) return tint / TINT_MAX
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width))
  }
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.currentTarget.setPointerCapture(e.pointerId)
    const f = fracAt(e.clientX)
    const m = motion.current
    m.t = performance.now()
    m.v = f * TINT_MAX
    m.speed = 0
    m.f = f
    setDragFrac(f)
    commit(f) // a tap or the first touch applies at once
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragFrac === null) return
    const f = fracAt(e.clientX)
    const m = motion.current
    const now = performance.now()
    const v = f * TINT_MAX
    const inst = (Math.abs(v - m.v) / Math.max(MIN_DT, now - m.t)) * 1000
    m.speed = m.speed * 0.5 + inst * 0.5 // smoothed, so one jittery event does not flip slow and fast
    m.t = now
    m.v = v
    m.f = f
    setDragFrac(f)
    window.clearTimeout(m.timer)
    if (m.speed <= SLOW_PER_S) {
      commit(f) // slow: every percent is applied and shown as it changes
    } else {
      setWaiting(true) // fast: hold the site still until the knob comes to rest on one point
      m.timer = window.setTimeout(() => commit(f), SETTLE_MS)
    }
  }
  const onUp = () => {
    if (dragFrac === null) return
    commit(motion.current.f) // let go: apply the final point now
    setDragFrac(null)
  }
  const onSliderKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    let next = tint
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = tint + 1
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = tint - 1
    else if (e.key === 'PageUp') next = tint + 10
    else if (e.key === 'PageDown') next = tint - 10
    else if (e.key === 'Home') next = TINT_MIN
    else if (e.key === 'End') next = TINT_MAX
    else return
    e.preventDefault()
    previewTint(next)
  }

  const sliderVars = {
    '--tn-f': dragFrac ?? tint / TINT_MAX,
    '--tn-d': tintDefault / TINT_MAX,
  } as CSSProperties

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-cursor-hide
        aria-label={`Tint settings, ${tint} percent`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title="Tint: how much colour sits behind the glass"
        onClick={() => (open ? close(false) : openPanel())}
        className={`hero-fade btn btn-ghost pointer-events-auto backdrop-blur-md items-center gap-2 border border-white/15 hover:border-white/30 ${className}`}
      >
        <span className="relative flex items-center justify-center size-4" aria-hidden="true">
          {/* a drop that fills up as the tint grows */}
          <svg viewBox="0 0 24 24" fill="none" className="size-3.5 text-neon-soft">
            <path
              d="M12 3.2c3.4 4.1 6 7.1 6 10.3a6 6 0 0 1-12 0c0-3.2 2.6-6.2 6-10.3Z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="currentColor"
              fillOpacity={0.08 + (tint / TINT_MAX) * 0.72}
            />
          </svg>
        </span>
        <span className="font-medium tracking-wide">Tint: {tint}%</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="ml-auto hidden h-3 w-3 transition-transform duration-300 lg:block"
          style={{ transform: open ? 'rotate(180deg)' : 'none' }}
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>

      {present &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-labelledby={titleId}
            data-cursor-hide
            data-lenis-prevent
            data-place={pos.place}
            data-state={shown ? 'open' : 'closed'}
            className="tn-panel"
            style={{ left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight }}
            onKeyDown={onPanelKeyDown}
          >
            <div className="tn-head">
              <span className="tn-title" id={titleId}>
                Tint
              </span>
              <span className="tn-value" data-wait={waiting} aria-hidden="true">
                {tint}%
              </span>
            </div>
            <p className="tn-hint" id={hintId}>
              How much colour sits behind the glass buttons and boxes. 0 is fully clear, 100 is fully solid. The whole site
              takes it when you close this panel.
            </p>

            <div
              className="tn-sw"
              data-drag={dragFrac !== null}
              data-wait={waiting}
              style={sliderVars}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              <div className="tn-track" ref={trackRef}>
                <span className="tn-fill" aria-hidden="true" />
                <span className="tn-mark" aria-hidden="true" />
                <div
                  className="tn-knob"
                  role="slider"
                  tabIndex={0}
                  data-cursor-hide
                  aria-labelledby={titleId}
                  aria-describedby={hintId}
                  aria-valuemin={TINT_MIN}
                  aria-valuemax={TINT_MAX}
                  aria-valuenow={tint}
                  aria-valuetext={`${tint} percent`}
                  onKeyDown={onSliderKeyDown}
                />
              </div>
              <div className="tn-ends" aria-hidden="true">
                <span style={{ left: 0 }}>Clear</span>
                <span style={{ left: '100%' }}>Solid</span>
              </div>
            </div>

            {/* a live sample: a button and a box over some stripes, so the effect is visible even where the panel covers the page */}
            <div className="tn-preview" aria-hidden="true">
              <span className="tn-sample-btn">Button</span>
              <span className="tn-sample-box">Box</span>
            </div>

            <div className="tn-foot">
              <span className="tn-note">Default is {tintDefault}</span>
              <button type="button" className="tn-reset" disabled={tint === tintDefault} onClick={() => previewTint(tintDefault, true)}>
                Reset
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
