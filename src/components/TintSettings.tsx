import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { OptionsOpenContext } from './HeaderControls'
import { TINT_MAX, TINT_MIN, getTintDefault, resetTint, setTint, useTint } from '../lib/tintSettings'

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

type Place = 'side' | 'below'

/**
 * The Tint row of the Options list (top left), just before Morph. It opens a small panel with ONE control: a themed slider
 * from 0 (fully clear glass) to 100 (fully solid). The default is 80 on desktop and tablet and 90 on phones. Every glass
 * surface of the site follows it live, in both the light and the dark theme, and the choice is remembered (see
 * lib/tintSettings.ts for the value, tint.css for the look).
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
    if (shown) panelRef.current?.querySelector<HTMLInputElement>('input[type="range"]')?.focus({ preventScroll: true })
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
      panelRef.current?.querySelectorAll<HTMLElement>('input:not([disabled]), button:not([disabled]):not([tabindex="-1"])') ?? [],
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

  const onChange = (e: ChangeEvent<HTMLInputElement>) => setTint(Number(e.target.value))

  const sliderVars = {
    '--tn-frac': `${tint / TINT_MAX}`,
    '--tn-def': `${tintDefault / TINT_MAX}`,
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
              <span className="tn-value" aria-hidden="true">
                {tint}%
              </span>
            </div>
            <p className="tn-hint" id={hintId}>
              How much colour sits behind the glass buttons and boxes. 0 is fully clear, 100 is fully solid.
            </p>

            <div className="tn-slider-wrap" style={sliderVars}>
              <span className="tn-notch" aria-hidden="true" />
              <input
                type="range"
                className="tn-slider"
                min={TINT_MIN}
                max={TINT_MAX}
                step={1}
                value={tint}
                onChange={onChange}
                aria-label="Tint"
                aria-describedby={hintId}
                aria-valuetext={`${tint} percent`}
                data-cursor-hide
              />
            </div>
            <div className="tn-scale" aria-hidden="true">
              <span>Clear</span>
              <span>Solid</span>
            </div>

            {/* a live sample: a button and a box over some stripes, so the effect is visible even where the panel covers the page */}
            <div className="tn-preview" aria-hidden="true">
              <span className="tn-sample-btn">Button</span>
              <span className="tn-sample-box">Box</span>
            </div>

            <div className="tn-foot">
              <span className="tn-note">Default is {tintDefault}</span>
              <button type="button" className="tn-reset" disabled={tint === tintDefault} onClick={resetTint}>
                Reset
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
