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
import { MORPH_DEFAULT, MORPH_MODES, setMorphMode, useMorphMode, type MorphMode } from '../lib/morphSettings'
import '../mo.css'

const PANEL_W = 300 // px
const GAP = 10 // px between the row (or the list) and the panel
const EDGE = 12 // px kept free between the panel and the screen edge
const PANEL_FULL_H = 300 // px, about how tall the panel is
const PHONE_MAX = 767 // px, same breakpoint as the rest of the site
const CLOSE_MS = 220 // matches the closing transition in mo.css

type Place = 'side' | 'below'

const COPY: Record<MorphMode, { row: string; name: string; desc: string }> = {
  off: { row: 'Off', name: 'Off', desc: 'Sections only dissolve softly. No card or heading morphs.' },
  same: {
    row: 'Same',
    name: 'Same section',
    desc: "Click the nav button of the section you're already on and its cards and headings morph in place.",
  },
  on: { row: 'All', name: 'All sections', desc: 'Cards and headings morph in place, and also flow from one section into the next.' },
}

/** Two cards: the second one is solid, dashed or missing, to show how much morphs */
function Icon({ mode }: { mode: MorphMode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
      <rect x="3" y="4" width="9" height="9" rx="2.5" />
      <rect
        x="12"
        y="11"
        width="9"
        height="9"
        rx="2.5"
        strokeDasharray={mode === 'on' ? undefined : '2.2 2.6'}
        opacity={mode === 'off' ? 0.45 : 1}
      />
      {mode === 'same' && <path d="M7.5 8.5h.01" strokeWidth="3" />}
      {mode === 'on' && <path d="M12.5 8.5l3 0m0 0l-1.4-1.4m1.4 1.4l-1.4 1.4" />}
    </svg>
  )
}

/**
 * The Morph row of the Options list (just under Cursor, after Animations and Tint). It opens a panel with ONE horizontal three-point switch
 * (Off, Same section = default, All sections): drag the knob or tap a point, and the description follows. The panel is drawn into <body> like the Cursor and Tint panels, so nothing can clip it.
 */
export default function MorphToggle({ className = '' }: { className?: string }) {
  const mode = useMorphMode()
  const uid = useId()
  const panelId = `${uid}-panel`
  const titleId = `${uid}-title`

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const scrollAt = useRef(0)

  const [open, setOpen] = useState(false)
  const [present, setPresent] = useState(false)
  const [shown, setShown] = useState(false)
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
        const tray = (t.closest('.hcx-tray') ?? t).getBoundingClientRect()
        const top = Math.round(Math.max(EDGE, Math.min(tray.bottom + GAP, vh - 240 - EDGE)))
        setPos({
          left: Math.round(Math.max(EDGE, Math.min(tray.left, vw - width - EDGE))),
          top,
          width,
          maxHeight: Math.max(160, vh - top - EDGE),
          place: 'below',
        })
      } else {
        const want = Math.min(PANEL_FULL_H, vh - 2 * EDGE)
        const top = Math.round(Math.max(EDGE, Math.min(r.top, vh - want - EDGE)))
        setPos({
          left: Math.round(Math.max(EDGE, Math.min(r.right + GAP, vw - width - EDGE))),
          top,
          width,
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

  // Keyboard users land on the chosen option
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

  // The three-point switch: drag the knob (or press / tap a stop); it snaps to Off, Same section or All sections
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragFrac, setDragFrac] = useState<number | null>(null) // 0..1 while the knob is being dragged
  const idx = MORPH_MODES.indexOf(mode)
  const last = MORPH_MODES.length - 1

  const fracAt = (clientX: number) => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r || r.width <= 0) return idx / last
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width))
  }
  const choose = (f: number) => setMorphMode(MORPH_MODES[Math.round(f * last)])
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.currentTarget.setPointerCapture(e.pointerId)
    const f = fracAt(e.clientX)
    setDragFrac(f)
    choose(f)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragFrac === null) return
    const f = fracAt(e.clientX)
    setDragFrac(f)
    choose(f)
  }
  const onUp = () => setDragFrac(null)
  const onSliderKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    let next = -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(last, idx + 1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0, idx - 1)
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    if (next < 0) return
    e.preventDefault()
    setMorphMode(MORPH_MODES[next])
  }
  const knobFrac = dragFrac ?? idx / last
  const swVars = { '--mo-f': knobFrac, '--mo-i': idx } as CSSProperties

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-cursor-hide
        aria-label={`Section morph: ${COPY[mode].name}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title="Morph: when cards and headings morph while you use the nav"
        onClick={() => (open ? close(false) : openPanel())}
        className={`hero-fade btn btn-ghost pointer-events-auto backdrop-blur-md items-center gap-2 border border-white/15 hover:border-white/30 ${className}`}
      >
        <span className={`relative flex items-center justify-center size-4 ${mode === 'off' ? 'text-mist' : 'text-neon-soft'}`} aria-hidden="true">
          <Icon mode={mode} />
        </span>
        <span className="font-medium tracking-wide">Morph: {COPY[mode].row}</span>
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
            className="mo-panel"
            style={{ left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight }}
          >
            <div className="mo-head">
              <span className="mo-title" id={titleId}>
                Morph
              </span>
              <span className="mo-status" data-on={mode !== 'off'} aria-hidden="true">
                {COPY[mode].name}
              </span>
            </div>
            <p className="mo-hint">When cards and headings morph into each other as you use the section buttons.</p>

            <div
              className="mo-sw"
              data-drag={dragFrac !== null}
              style={swVars}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              <div className="mo-track" ref={trackRef}>
                <span className="mo-fill" aria-hidden="true" />
                {MORPH_MODES.map((m, i) => (
                  <span key={m} className="mo-stop" data-on={i <= idx} style={{ left: `${(i / last) * 100}%` }} aria-hidden="true" />
                ))}
                <div
                  className="mo-knob2"
                  role="slider"
                  tabIndex={0}
                  data-cursor-hide
                  aria-labelledby={titleId}
                  aria-valuemin={0}
                  aria-valuemax={last}
                  aria-valuenow={idx}
                  aria-valuetext={COPY[mode].name}
                  onKeyDown={onSliderKeyDown}
                />
              </div>
              <div className="mo-labels" aria-hidden="true">
                {MORPH_MODES.map((m, i) => (
                  <span key={m} className="mo-lab" data-on={i === idx} data-pos={i === 0 ? 'start' : i === last ? 'end' : 'mid'}>
                    {COPY[m].row}
                  </span>
                ))}
              </div>
            </div>

            <div className="mo-card" key={mode} aria-live="polite">
              <span className="mo-ico" aria-hidden="true">
                <Icon mode={mode} />
              </span>
              <span>
                <span className="mo-name">
                  {COPY[mode].name}
                  {mode === MORPH_DEFAULT && <span className="mo-def">Default</span>}
                </span>
                <span className="mo-desc">{COPY[mode].desc}</span>
              </span>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
