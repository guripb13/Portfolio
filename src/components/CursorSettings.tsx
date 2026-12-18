import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useLiteMode } from '../lib/liteMode'
import { OptionsOpenContext } from './HeaderControls'
import { CURSOR_MODES, setCursorMode, useCursorMode, type CursorMode } from '../lib/cursorSettings'

interface CursorSettingsProps {
  /** Is the custom cursor on? */
  enabled: boolean
  /** Turns the custom cursor on / off */
  onToggle?: () => void
  /** Classes of the row button, so it carries the same look as the other rows of the Options list (e.g. "hdr-btn") */
  className?: string
}

const PANEL_W = 320 // px
const GAP = 10 // px between the button and the panel
const CLOSE_MS = 220 // matches the closing transition in the CSS
const EDGE_MARGIN = 12 // px kept clear of every viewport edge
const MIN_PANEL_HEIGHT = 160 // px: never shrink the scrollable area below this, even on a very short screen

const ICON_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className: 'h-[1.05rem] w-[1.05rem]',
}

const MODES: Record<CursorMode, { label: string; desc: string; isDefault?: boolean; icon: ReactNode }> = {
  optimized: {
    label: 'Optimized',
    isDefault: true,
    desc: 'The circle melts into the dot over cards, the nav bar and other busy spots.',
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="12" r="8.5" strokeDasharray="2.3 3.4" />
        <circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  max: {
    label: 'Max',
    desc: 'The circle never disappears. It stays on every section, no exceptions.',
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  efficiency: {
    label: 'Efficiency',
    desc: 'Same hiding as Optimized, but no liquid physics. The ring simply follows you.',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M13.2 3 5.5 13.2h5.6L10.4 21l8.1-10.4h-5.7L13.2 3Z" />
      </svg>
    ),
  },
  dot: {
    label: 'Dot only',
    desc: 'Just the centre dot. The outer circle is removed completely.',
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
}

/*
 * Colours: the panel is NEUTRAL (dark graphite in the dark theme, soft white-grey in the light theme). It has no blue of its own:
 * the surfaces, the selected option, the icon tiles, the status pill, the switch and the radio dots all use plain white / ink tints.
 * Only the keyboard focus ring keeps the site's accent, so it stays easy to see.
 *
 * --cs-bg / --cs-border / the backdrop-filter below are pulled from the same --tg-panel-* / --tg-border* tokens the rest of the
 * site's glass (buttons, nav, content boxes) uses, with a plain fallback for each in case transparent-glass.css is ever skipped.
 * That keeps this panel's glass reading exactly like the rest of the site instead of its own, more opaque, one-off value.
 */
const CSS = `
.cs-panel{
  --cs-bg: linear-gradient(180deg, var(--tg-panel-cap, rgb(255 255 255 / .1)) 0%, rgb(255 255 255 / 0) 40%), var(--tg-panel-fill, rgb(255 255 255 / .06));
  --cs-border: var(--tg-border, rgb(255 255 255 / .14));
  --cs-edge: var(--tg-border-hover, rgb(255 255 255 / .22));
  --cs-shadow: 0 28px 64px -14px rgb(0 0 0 / .65), 0 8px 24px rgb(0 0 0 / .35);
  --cs-ink: var(--color-frost);
  --cs-dim: var(--color-mist);
  --cs-line: rgb(255 255 255 / .09);
  --cs-chip: rgb(255 255 255 / .05);
  --cs-chip-hover: rgb(255 255 255 / .09);
  --cs-track: rgb(255 255 255 / .2);
  --cs-on-soft: rgb(255 255 255 / .1);
  --cs-on-line: rgb(255 255 255 / .42);
  --cs-accent: rgb(236 240 248);
  --cs-accent-ink: #0d0f16;
  --cs-tile: rgb(255 255 255 / .08);
  --cs-tile-on: rgb(255 255 255 / .16);
  position: fixed; z-index: 60; box-sizing: border-box; max-height: calc(100svh - 7rem); overflow-y: auto; overscroll-behavior: contain;
  padding: .85rem; border-radius: 1.4rem; color: var(--cs-ink);
  background: var(--cs-bg); border: 1px solid var(--cs-border);
  -webkit-backdrop-filter: blur(var(--tg-panel-blur, 30px)) saturate(150%); backdrop-filter: blur(var(--tg-panel-blur, 30px)) saturate(150%);
  box-shadow: var(--cs-shadow), inset 0 1px 0 var(--cs-edge);
  font-size: .8125rem; line-height: 1.4; text-align: left;
  transform-origin: 2rem 100%;
  opacity: 0; transform: translateY(10px) scale(.96); pointer-events: none;
  transition: opacity .22s ease, transform .32s cubic-bezier(.16, 1, .3, 1);
}
html[data-theme="light"] .cs-panel{
  --cs-bg: linear-gradient(180deg, var(--tg-panel-cap, rgb(255 255 255 / .6)) 0%, rgb(255 255 255 / 0) 40%), var(--tg-panel-fill, rgb(255 255 255 / .4));
  --cs-border: var(--tg-border, rgb(15 23 42 / .14));
  --cs-edge: var(--tg-border-hover, rgb(255 255 255 / .95));
  --cs-shadow: 0 28px 60px -16px rgb(15 23 42 / .28), 0 8px 22px rgb(15 23 42 / .1);
  --cs-line: rgb(15 23 42 / .1);
  --cs-chip: rgb(15 23 42 / .035);
  --cs-chip-hover: rgb(15 23 42 / .07);
  --cs-track: rgb(15 23 42 / .22);
  --cs-on-soft: rgb(15 23 42 / .07);
  --cs-on-line: rgb(15 23 42 / .38);
  --cs-accent: rgb(17 24 39);
  --cs-accent-ink: #fff;
  --cs-tile: rgb(15 23 42 / .06);
  --cs-tile-on: rgb(15 23 42 / .12);
}
.cs-panel{ transform-origin: 0 1.25rem; transform: translateX(-12px) scale(.96); }
.cs-panel[data-state="open"]{ opacity: 1; transform: none; pointer-events: auto; }
.cs-panel button{ font: inherit; color: inherit; text-align: left; }

.cs-head{ display: flex; align-items: center; justify-content: space-between; padding: .1rem .3rem .65rem; }
.cs-title{ font-family: var(--font-display); font-weight: 700; font-size: .95rem; letter-spacing: -.01em; }
.cs-status{
  font-size: .6rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; padding: .15rem .5rem; border-radius: 999px;
  background: var(--cs-tile-on); color: var(--cs-ink);
}
.cs-status[data-on="false"]{ background: var(--cs-tile); color: var(--cs-dim); }

.cs-row{
  display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .7rem .75rem;
  border-radius: 1rem; background: var(--cs-chip); border: 1px solid var(--cs-line);
}
.cs-label{ display: block; font-weight: 600; }
.cs-sub{ display: block; font-size: .72rem; color: var(--cs-dim); }

.cs-switch{
  position: relative; flex: none; width: 2.65rem; height: 1.5rem; padding: 0; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--cs-line); background: var(--cs-track);
  transition: background-color .25s ease, border-color .25s ease, box-shadow .25s ease;
}
.cs-switch[aria-checked="true"]{
  background: var(--cs-accent); border-color: var(--cs-on-line);
}
.cs-knob{
  position: absolute; top: 50%; left: .18rem; width: 1.1rem; height: 1.1rem; margin-top: -.55rem; border-radius: 50%;
  background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / .35); transition: transform .32s cubic-bezier(.34, 1.56, .64, 1), background-color .25s ease;
}
.cs-switch[aria-checked="true"] .cs-knob{ transform: translateX(1.12rem); background: var(--cs-accent-ink); box-shadow: none; }

.cs-eyebrow{
  margin: .95rem .35rem .5rem; font-size: .66rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: var(--cs-dim);
}
.cs-group{ display: grid; gap: .45rem; transition: opacity .25s ease; }
.cs-group[data-disabled="true"]{ opacity: .45; }

.cs-opt{
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .75rem; width: 100%; cursor: pointer;
  padding: .7rem .75rem; border-radius: 1rem; background: var(--cs-chip); border: 1px solid var(--cs-line);
  transition: background-color .2s ease, border-color .2s ease, box-shadow .25s ease;
}
@media (hover: hover){ .cs-opt:hover:not(:disabled){ background: var(--cs-chip-hover); } }
.cs-opt:disabled{ cursor: default; }
.cs-opt[aria-checked="true"]{
  background: var(--cs-on-soft); border-color: var(--cs-on-line);
  box-shadow: inset 0 0 0 1px var(--cs-line);
}
.cs-ico{
  display: grid; place-items: center; width: 2.05rem; height: 2.05rem; border-radius: .7rem;
  background: var(--cs-tile); color: var(--cs-ink); transition: background-color .2s ease;
}
.cs-opt[aria-checked="true"] .cs-ico{ background: var(--cs-tile-on); }
.cs-name{ display: flex; align-items: center; gap: .45rem; font-weight: 600; }
.cs-def{
  font-size: .56rem; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; padding: .1rem .4rem; border-radius: 999px;
  background: var(--cs-tile); color: var(--cs-dim);
}
.cs-desc{ display: block; margin-top: .1rem; font-size: .72rem; line-height: 1.35; color: var(--cs-dim); }
.cs-radio{
  position: relative; width: 1.05rem; height: 1.05rem; border-radius: 50%; border: 1.5px solid var(--cs-dim);
  transition: border-color .2s ease;
}
.cs-radio::after{
  content: ""; position: absolute; inset: 2px; border-radius: 50%; background: var(--cs-accent);
  transform: scale(0); transition: transform .3s cubic-bezier(.34, 1.56, .64, 1);
}
.cs-opt[aria-checked="true"] .cs-radio{ border-color: var(--cs-accent); }
.cs-opt[aria-checked="true"] .cs-radio::after{ transform: scale(1); }

.cs-note{ margin: .75rem .35rem .1rem; font-size: .72rem; color: var(--cs-dim); }

/* the page-wide focus style rounds every focused element to 8px: keep our own shapes */
.cs-panel button:focus-visible{ outline: 2px solid var(--color-neon-soft); outline-offset: 2px; }
.cs-panel .cs-switch:focus-visible{ border-radius: 999px; }
.cs-panel .cs-opt:focus-visible{ border-radius: 1rem; }

@media (prefers-reduced-motion: reduce){
  .cs-panel, .cs-switch, .cs-knob, .cs-opt, .cs-radio::after{ transition-duration: 0s !important; }
}
html.lite-mode .cs-panel, html.lite-mode .cs-switch, html.lite-mode .cs-knob, html.lite-mode .cs-opt, html.lite-mode .cs-radio::after{
  transition-duration: 0s !important;
}
`

/**
 * The Cursor row of the Options list (top left). It opens a small settings panel beside itself with two controls:
 *  1. the custom cursor on / off switch
 *  2. the OUTER CIRCLE mode: Optimized (default), Max, Efficiency or Dot only (see lib/cursorSettings.ts)
 *
 * The panel is drawn into <body> (like the cursor itself), so no parent with overflow, filter or transform can clip or blur it.
 */
export default function CursorSettings({ enabled, onToggle, className = '' }: CursorSettingsProps) {
  const mode = useCursorMode()
  const lite = useLiteMode()
  const uid = useId()
  const panelId = `${uid}-panel`
  const switchLabelId = `${uid}-switch`
  const groupLabelId = `${uid}-group`

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const groupRef = useRef<HTMLDivElement>(null)
  const scrollAt = useRef(0)

  const [open, setOpen] = useState(false) // what the person asked for
  const [present, setPresent] = useState(false) // the panel is in the page (kept a moment after closing, for the exit animation)
  const [shown, setShown] = useState(false) // the panel is in its open look (drives the CSS transition)
  // maxHeight travels with left/top/width: whatever vertical room is actually left below the panel's chosen top,
  // so the row list can always be reached by scrolling inside the panel instead of running off the bottom of the screen.
  const [pos, setPos] = useState({ left: 12, top: 12, width: PANEL_W, maxHeight: 400 })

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
      const width = Math.min(PANEL_W, vw - EDGE_MARGIN * 2)
      const top = Math.round(Math.max(EDGE_MARGIN, Math.min(r.top, vh - 200)))
      setPos({
        // beside the row (to its right), so it never covers the list
        left: Math.round(Math.max(EDGE_MARGIN, Math.min(r.right + GAP, vw - width - EDGE_MARGIN))),
        top,
        width,
        // Whatever room is left between `top` and the bottom edge, minus a clear margin. Without this the panel could
        // be taller than the space actually below it (its CSS max-height assumes the panel starts near the top of the
        // screen), so the bottom rows - Optimized / Max / Efficiency / Dot only - would run past the viewport with no
        // way to scroll down to them.
        maxHeight: Math.max(MIN_PANEL_HEIGHT, vh - top - EDGE_MARGIN),
      })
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

  // Keyboard users land on the first control as soon as the panel is open
  useEffect(() => {
    if (shown) panelRef.current?.querySelector<HTMLElement>('[role="switch"]')?.focus({ preventScroll: true })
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
      panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"])') ?? [],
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

  // Arrow keys move the choice, like any radio group
  const onGroupKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!enabled) return
    const dir = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
    if (!dir) return
    e.preventDefault()
    const next = CURSOR_MODES[(CURSOR_MODES.indexOf(mode) + dir + CURSOR_MODES.length) % CURSOR_MODES.length]
    setCursorMode(next)
    requestAnimationFrame(() => groupRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
  }

  const note = lite
    ? 'Animations are off, so the custom cursor stays hidden until you turn them back on.'
    : !enabled
      ? 'Turn the custom cursor on to choose how its circle behaves.'
      : null

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-cursor-hide
        aria-label={`Cursor settings, custom cursor ${enabled ? 'on' : 'off'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title="Cursor settings"
        onClick={() => (open ? close(false) : openPanel())}
        className={`hero-fade btn btn-ghost pointer-events-auto backdrop-blur-md items-center gap-2 border border-white/15 hover:border-white/30 ${className}`}
      >
        <span className="relative flex items-center justify-center size-4" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" className={`size-3.5 transition-colors duration-300 ${enabled ? 'text-neon-soft' : 'text-mist'}`}>
            <path d="M5 3.5v17l5-4.5 3.2 4.5 2.2-1.6-3.1-4.5H19L5 3.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </span>
        <span className="font-medium tracking-wide">{enabled ? 'Cursor: On' : 'Cursor: Off'}</span>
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
          <>
            <style>{CSS}</style>
            <div
              ref={panelRef}
              id={panelId}
              role="dialog"
              aria-label="Cursor settings"
              data-cursor-hide
              data-state={shown ? 'open' : 'closed'}
              className="cs-panel"
              style={{ left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight }}
              onKeyDown={onPanelKeyDown}
            >
              <div className="cs-head">
                <span className="cs-title">Cursor</span>
                <span className="cs-status" data-on={enabled}>
                  {enabled ? 'On' : 'Off'}
                </span>
              </div>

              {/* 1 · on / off */}
              <div className="cs-row">
                <div>
                  <span className="cs-label" id={switchLabelId}>
                    Custom cursor
                  </span>
                  <span className="cs-sub">Swap the system pointer for the liquid one</span>
                </div>
                <button type="button" role="switch" aria-checked={enabled} aria-labelledby={switchLabelId} onClick={onToggle} className="cs-switch">
                  <span className="cs-knob" aria-hidden="true" />
                </button>
              </div>

              {/* 2 · outer circle */}
              <p className="cs-eyebrow" id={groupLabelId}>
                Outer circle
              </p>
              <div
                ref={groupRef}
                role="radiogroup"
                aria-labelledby={groupLabelId}
                aria-disabled={!enabled}
                data-disabled={!enabled}
                className="cs-group"
                onKeyDown={onGroupKeyDown}
              >
                {CURSOR_MODES.map((m) => {
                  const info = MODES[m]
                  const selected = mode === m
                  return (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-describedby={`${uid}-${m}`}
                      tabIndex={selected ? 0 : -1}
                      disabled={!enabled}
                      onClick={() => setCursorMode(m)}
                      className="cs-opt"
                    >
                      <span className="cs-ico" aria-hidden="true">
                        {info.icon}
                      </span>
                      <span>
                        <span className="cs-name">
                          {info.label}
                          {info.isDefault && <span className="cs-def">Default</span>}
                        </span>
                        <span className="cs-desc" id={`${uid}-${m}`}>
                          {info.desc}
                        </span>
                      </span>
                      <span className="cs-radio" aria-hidden="true" />
                    </button>
                  )
                })}
              </div>

              {note && <p className="cs-note">{note}</p>}
            </div>
          </>,
          document.body,
        )}
    </>
  )
}
