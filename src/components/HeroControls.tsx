import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import CursorSettings from './CursorSettings'
import MorphToggle from './MorphToggle'

interface HeroControlsProps {
  /** Is the custom cursor on? */
  cursorEnabled: boolean
  /** Turns the custom cursor on / off */
  onCursorToggle?: () => void
}

/*
 * The tray sits right of the launcher and never takes space of its own (absolute), so the launcher never moves.
 * Opening: the two buttons dissolve in (blur -> sharp, transparent -> solid) while sliding out of the launcher, one after the other.
 * Closing: the reverse, the far button leaves first.
 * At rest (open) the items carry no filter / transform, so the glass blur of the buttons works normally.
 *
 * Joined look (a split button): once open, the launcher and the two buttons form ONE row of equal height.
 * Only the two outer ends are full pills. Every edge where two buttons meet has a small radius, with a thin gap in between.
 * Closed, the launcher is a plain round button again (its radius animates between the two shapes).
 */
const CSS = `
.hc-root{ --hc-ri: .72rem; --hc-gap: .2rem; }

.hc-tray{
  position: absolute; left: calc(100% + var(--hc-gap)); top: 50%; width: max-content; white-space: nowrap;
  display: flex; align-items: center; gap: var(--hc-gap); transform: translateY(-50%);
}
.hc-item{
  opacity: 0; transform: translateX(var(--hc-x, -1.6rem)) scale(.82); transform-origin: left center; filter: blur(10px); visibility: hidden;
  transition:
    opacity .26s ease var(--hc-out, 0ms),
    transform .34s cubic-bezier(.5, 0, .9, .4) var(--hc-out, 0ms),
    filter .26s ease var(--hc-out, 0ms),
    visibility 0s linear calc(.34s + var(--hc-out, 0ms));
}
.hc-tray[data-open="true"] .hc-item{
  opacity: 1; transform: none; filter: none; visibility: visible;
  transition:
    opacity .42s ease var(--hc-in, 0ms),
    transform .75s cubic-bezier(.16, 1, .3, 1) var(--hc-in, 0ms),
    filter .55s ease var(--hc-in, 0ms),
    visibility 0s linear var(--hc-in, 0ms);
}

/* ── the joined row: same height, small radius on every inner edge, full pill on the two outer ends ── */
.hc-root .hc-launcher, .hc-root .hc-item > button{ box-sizing: border-box; height: 2.5rem; }
.hc-root .hc-item > button{ padding-block: 0; padding-inline: .95rem; border-radius: var(--hc-ri); }
.hc-root .hc-item:last-child > button{ border-radius: var(--hc-ri) 999px 999px var(--hc-ri); }
.hc-root .hc-launcher{
  border-radius: 999px;
  transition:
    border-radius .6s cubic-bezier(.16, 1, .3, 1),
    background-color .2s ease, border-color .2s ease, color .2s ease, box-shadow .2s ease;
}
.hc-root[data-open="true"] .hc-launcher{ border-radius: 999px var(--hc-ri) var(--hc-ri) 999px; }

/* the two logos inside the launcher swap places: the pair dissolves, the fold-back arrow dissolves in */
.hc-ico{
  position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none;
  opacity: 0; transform: rotate(-60deg) scale(.5); filter: blur(4px);
  transition: opacity .3s ease, transform .5s cubic-bezier(.16, 1, .3, 1), filter .3s ease;
}
.hc-ico[data-show="true"]{ opacity: 1; transform: none; filter: none; }

@media (prefers-reduced-motion: reduce){
  .hc-item, .hc-tray[data-open="true"] .hc-item, .hc-ico, .hc-root .hc-launcher{ transition-duration: 0s !important; transition-delay: 0s !important; }
}
html.lite-mode .hc-item, html.lite-mode .hc-tray[data-open="true"] .hc-item, html.lite-mode .hc-ico, html.lite-mode .hc-root .hc-launcher{
  transition-duration: 0s !important; transition-delay: 0s !important;
}
`

const itemStyle = (inMs: number, outMs: number, x: string) =>
  ({ '--hc-in': `${inMs}ms`, '--hc-out': `${outMs}ms`, '--hc-x': x }) as CSSProperties

/**
 * One launcher button in the hero (just the Cursor and Morph logos). Clicking it opens the Cursor and Morph buttons
 * sideways out of it, so the page shows a single quiet button until the person asks for the controls.
 */
export default function HeroControls({ cursorEnabled, onCursorToggle }: HeroControlsProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const launcherRef = useRef<HTMLButtonElement>(null)
  const scrollAt = useRef(0)
  const trayId = useId()

  const toggle = () => {
    scrollAt.current = window.scrollY
    setOpen((o) => !o)
  }

  // Fold away on: a click elsewhere, Escape, scrolling off the hero, resizing, or the page gliding to another section
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const el = e.target as Element | null
      if (!el) return
      // the Cursor settings panel lives in <body>, but it belongs to this launcher
      if (rootRef.current?.contains(el) || el.closest('.cs-panel')) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // while the Cursor panel is open, this Escape closes that panel first
      if (document.querySelector('.cs-panel[data-state="open"]')) return
      if (rootRef.current?.contains(document.activeElement)) launcherRef.current?.focus()
      setOpen(false)
    }
    const onScroll = () => {
      if (Math.abs(window.scrollY - scrollAt.current) > 24) setOpen(false)
    }
    const away = () => setOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', away)
    window.addEventListener('nav-glide-start', away)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', away)
      window.removeEventListener('nav-glide-start', away)
    }
  }, [open])

  return (
    <div ref={rootRef} data-open={open} className="hc-root relative inline-flex items-center">
      <style>{CSS}</style>

      <button
        ref={launcherRef}
        type="button"
        data-cursor-hide
        aria-label="Cursor and morph settings"
        aria-expanded={open}
        aria-controls={trayId}
        title="Cursor & Morph"
        onClick={toggle}
        className="hc-launcher cursor-toggle-glide btn btn-ghost pointer-events-auto relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center border border-white/15 p-0 backdrop-blur-md transition-colors hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70"
      >
        {/* both logos in one: the cursor arrow and the morphing (dashed) square */}
        <span className="hc-ico" data-show={!open} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-[1.15rem] w-[1.15rem]">
            <path d="M5 3.5v17l5-4.5 3.2 4.5 2.2-1.6-3.1-4.5H19L5 3.5Z" transform="translate(1 1) scale(.62)" vectorEffect="non-scaling-stroke" />
            <rect x="12.5" y="12.5" width="8.5" height="8.5" rx="2.4" strokeDasharray="2.2 2.4" />
          </svg>
        </span>
        <span className="hc-ico" data-show={open} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[1.1rem] w-[1.1rem]">
            <path d="m14.5 6-6 6 6 6" />
          </svg>
        </span>
      </button>

      <div id={trayId} role="group" aria-label="Cursor and morph settings" data-open={open} className="hc-tray">
        <div className="hc-item" style={itemStyle(0, 80, '-1.6rem')}>
          <CursorSettings enabled={cursorEnabled} onToggle={onCursorToggle} collapsed={!open} />
        </div>
        <div className="hc-item" style={itemStyle(90, 0, '-3.4rem')}>
          <MorphToggle className="cursor-toggle-glide" />
        </div>
      </div>
    </div>
  )
}
