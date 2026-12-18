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
 * Only the two outer ends are full pills. Every edge where two buttons meet has a gentle radius (--hc-ri), with a thin gap in between.
 * It is kept small on purpose: the more rounded the touching corners, the more the buttons look like separate bubbles.
 * Closed, the launcher is a single pill with its logo and the word "Customization" (its radii animate between the two shapes).
 *
 * Radii: a pill end is written as half the button height (--hc-full), NEVER as 999px. When a 999px corner shares a side with a
 * small one, CSS scales EVERY radius of the box down until the pair fits that side, which squeezed the soft inner corners to
 * under 1px (sharp squares). With --hc-full the radii on every side add up to at most the side's length, so nothing is scaled.
 *
 * Border: every button has the same double edge, an outer 1px border plus an INNER ring and a soft inner glow, with a bright
 * top edge (the look of the Theme / Animations buttons). The look comes from the --hc-* variables below (dark and light).
 * The light theme forces .btn-ghost colours with !important, so these rules use !important and a higher specificity.
 */
const CSS = `
.hc-root{
  --hc-h: 2.5rem; --hc-full: 1.25rem; --hc-ri: .75rem; --hc-gap: .18rem;
  --hc-bd: rgb(255 255 255 / .17);
  --hc-bd-h: rgb(255 255 255 / .34);
  --hc-bd-on: rgb(125 180 255 / .55);
  --hc-bg: linear-gradient(180deg, rgb(255 255 255 / .11) 0%, rgb(255 255 255 / .04) 100%);
  --hc-bg-h: linear-gradient(180deg, rgb(255 255 255 / .17) 0%, rgb(255 255 255 / .07) 100%);
  --hc-sh:
    inset 0 1px 0 rgb(255 255 255 / .28),
    inset 0 0 0 1px rgb(255 255 255 / .05),
    inset 0 0 14px -2px rgb(125 180 255 / .16),
    0 8px 22px -10px rgb(0 0 0 / .55);
  --hc-sh-h:
    inset 0 1px 0 rgb(255 255 255 / .36),
    inset 0 0 0 1px rgb(255 255 255 / .08),
    inset 0 0 16px -2px rgb(125 180 255 / .26),
    0 10px 24px -10px rgb(0 0 0 / .6);
}
html[data-theme="light"] .hc-root{
  --hc-bd: rgb(37 99 235 / .18);
  --hc-bd-h: rgb(37 99 235 / .36);
  --hc-bd-on: rgb(37 99 235 / .5);
  --hc-bg: linear-gradient(180deg, rgb(255 255 255 / .97) 0%, rgb(230 239 255 / .93) 100%);
  --hc-bg-h: linear-gradient(180deg, rgb(255 255 255 / 1) 0%, rgb(222 235 255 / .96) 100%);
  --hc-sh:
    inset 0 1px 0 rgb(255 255 255 / 1),
    inset 0 0 0 1px rgb(255 255 255 / .85),
    inset 0 0 14px -2px rgb(59 130 246 / .22),
    0 8px 20px -10px rgb(37 99 235 / .3);
  --hc-sh-h:
    inset 0 1px 0 rgb(255 255 255 / 1),
    inset 0 0 0 1px rgb(255 255 255 / .9),
    inset 0 0 16px -2px rgb(59 130 246 / .32),
    0 10px 24px -10px rgb(37 99 235 / .4);
}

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

/* ── the joined row: same height, a gentle radius on every inner edge, a full pill on the two outer ends ── */
.hc-root button.hc-launcher, .hc-root .hc-item > button{ box-sizing: border-box; height: var(--hc-h); }
.hc-root .hc-item > button{ padding-block: 0; padding-inline: .95rem; border-radius: var(--hc-ri); }
.hc-root .hc-item:last-child > button{ border-radius: var(--hc-ri) var(--hc-full) var(--hc-full) var(--hc-ri); }
.hc-root button.hc-launcher{ padding-block: 0; padding-inline: .95rem 1.05rem; gap: .55rem; white-space: nowrap; border-radius: var(--hc-full); }
.hc-root[data-open="true"] button.hc-launcher{ border-radius: var(--hc-full) var(--hc-ri) var(--hc-ri) var(--hc-full); }

/* ── the border: outer border + inner ring + inner glow (same on all three buttons) ── */
html .hc-root button.hc-launcher, html .hc-root .hc-item > button{
  border-style: solid; border-width: 1px;
  border-color: var(--hc-bd) !important;
  background: var(--hc-bg) !important;
  box-shadow: var(--hc-sh) !important;
  transition: border-color .2s ease, box-shadow .25s ease, color .2s ease, border-radius .6s cubic-bezier(.16, 1, .3, 1);
}
html .hc-root button.hc-launcher:hover, html .hc-root .hc-item > button:hover{
  border-color: var(--hc-bd-h) !important;
  background: var(--hc-bg-h) !important;
  box-shadow: var(--hc-sh-h) !important;
}
/* the launcher is tinted while the row is open */
html .hc-root[data-open="true"] button.hc-launcher{ border-color: var(--hc-bd-on) !important; }

/* the logo slot of the launcher: the two logos swap places inside it (the pair dissolves, the fold-back arrow dissolves in) */
.hc-logo{ position: relative; display: block; flex: none; width: 1.15rem; height: 1.15rem; }
.hc-ico{
  position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none;
  opacity: 0; transform: rotate(-60deg) scale(.5); filter: blur(4px);
  transition: opacity .3s ease, transform .5s cubic-bezier(.16, 1, .3, 1), filter .3s ease;
}
.hc-ico[data-show="true"]{ opacity: 1; transform: none; filter: none; }

@media (prefers-reduced-motion: reduce){
  .hc-item, .hc-tray[data-open="true"] .hc-item, .hc-ico, html .hc-root button.hc-launcher{ transition-duration: 0s !important; transition-delay: 0s !important; }
}
html.lite-mode .hc-item, html.lite-mode .hc-tray[data-open="true"] .hc-item, html.lite-mode .hc-ico, html.lite-mode .hc-root button.hc-launcher{
  transition-duration: 0s !important; transition-delay: 0s !important;
}
`

const itemStyle = (inMs: number, outMs: number, x: string) =>
  ({ '--hc-in': `${inMs}ms`, '--hc-out': `${outMs}ms`, '--hc-x': x }) as CSSProperties

/**
 * One launcher button in the hero: the Cursor and Morph logos with the word "Customization" beside them. Clicking it opens
 * the Cursor and Morph buttons sideways out of it, so the page shows a single quiet button until the person asks for the controls.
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
        aria-label="Customization: cursor and morph settings"
        aria-expanded={open}
        aria-controls={trayId}
        title="Customization"
        onClick={toggle}
        className="hc-launcher cursor-toggle-glide btn btn-ghost pointer-events-auto relative z-10 inline-flex shrink-0 items-center justify-center border border-white/15 text-xs font-medium backdrop-blur-md transition-colors hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70"
      >
        {/* both logos in one: the cursor arrow and the morphing (dashed) square. Open: they swap for the fold-back arrow */}
        <span className="hc-logo" aria-hidden="true">
          <span className="hc-ico" data-show={!open}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-[1.15rem] w-[1.15rem]">
              <path d="M5 3.5v17l5-4.5 3.2 4.5 2.2-1.6-3.1-4.5H19L5 3.5Z" transform="translate(1 1) scale(.62)" vectorEffect="non-scaling-stroke" />
              <rect x="12.5" y="12.5" width="8.5" height="8.5" rx="2.4" strokeDasharray="2.2 2.4" />
            </svg>
          </span>
          <span className="hc-ico" data-show={open}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[1.1rem] w-[1.1rem]">
              <path d="m14.5 6-6 6 6 6" />
            </svg>
          </span>
        </span>
        <span>Customization</span>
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
