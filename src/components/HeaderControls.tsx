import { Children, createContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import ThemeToggle from './ThemeToggle'

/** Is the Options list open? Rows that open something of their own (the Cursor and Tint panels) fold it away when the list closes. */
export const OptionsOpenContext = createContext(true)

interface HeaderControlsProps {
  /** The extra buttons that live inside "Options" (e.g. <AnimationsToggle className="hdr-btn" />). Add more any time: each child becomes one row of the list. */
  children?: ReactNode
}

/**
 * The top-bar controls as ONE collapsed button.
 *
 *   [ Theme | Options ]      <- always visible: the left half is the Theme button, the right half opens the rest
 *        [ Animations ]      <- a vertical list that opens under the Options half (add more children, they stack below)
 *
 * Why the list opens DOWNWARD and not sideways: the top bar is a three-column grid, [ controls | nav pill | share ], and the
 * nav pill must stay exactly centred. A list that grew sideways would run into the pill (or force the grid to resize and push
 * the pill off-centre). The list is absolutely positioned under the button, so it takes no space in the bar, never touches the
 * pill, and is as wide as the Options half (10rem on desktop, a round 2.75rem icon on tablet / phone). It simply covers a little
 * of the page below, like a menu.
 *
 * Opening: the rows dissolve in (blur -> sharp, transparent -> solid) while sliding out of the button, one after the other.
 * Closing: the reverse, the last row leaves first. The look (border, inner ring, glow, joined radii) is in header-pair.css.
 */
export default function HeaderControls({ children }: HeaderControlsProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const launcherRef = useRef<HTMLButtonElement>(null)
  const trayId = useId()
  const items = Children.toArray(children)
  const count = items.length

  // Fold away on: a click elsewhere, Escape, resizing, or the page gliding to another section
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const n = e.target as Element | null
      if (n && rootRef.current?.contains(n)) return
      // the Cursor and Tint settings panels live in <body>, but they belong to the list
      if (n?.closest?.('.cs-panel, .tn-panel, .mo-panel')) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // while the Cursor or Tint panel is open, this Escape closes that panel first
      if (document.querySelector('.cs-panel[data-state="open"], .tn-panel[data-state="open"], .mo-panel[data-state="open"]')) return
      if (rootRef.current?.contains(document.activeElement)) launcherRef.current?.focus()
      setOpen(false)
    }
    const away = () => setOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', away)
    window.addEventListener('nav-glide-start', away)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', away)
      window.removeEventListener('nav-glide-start', away)
    }
  }, [open])

  // Nothing to open: just the Theme button
  if (count === 0) return <ThemeToggle className="hdr-btn" compact />

  return (
    <div ref={rootRef} data-open={open} className="hcx-root relative w-max">
      <div className="header-toggle-pair flex items-center">
        <ThemeToggle className="hdr-btn" compact />

        <button
          ref={launcherRef}
          type="button"
          data-magnetic
          data-cursor-hide
          aria-label={open ? 'Close more options' : 'Open more options'}
          aria-expanded={open}
          aria-controls={trayId}
          onClick={() => setOpen((o) => !o)}
          className="hdr-btn btn btn-ghost pointer-events-auto items-center gap-2 border border-white/15 backdrop-blur-md hover:border-white/30"
        >
          {/* the sliders icon and the fold-back arrow swap places inside one slot */}
          <span className="hcx-logo" aria-hidden="true">
            <span className="hcx-ico" data-show={!open}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
                <circle cx="15" cy="7" r="2" />
                <circle cx="9" cy="17" r="2" />
              </svg>
            </span>
            <span className="hcx-ico" data-show={open}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                <path d="m6 15 6-6 6 6" />
              </svg>
            </span>
          </span>
          <span className="hcx-label font-medium tracking-wide">Options</span>
        </button>
      </div>

      <div id={trayId} role="group" aria-label="More options" data-open={open} className="hcx-tray">
        <OptionsOpenContext.Provider value={open}>
          {items.map((child, i) => (
            <div
              key={i}
              className="hcx-item"
              style={{ '--hcx-in': `${i * 70}ms`, '--hcx-out': `${(count - 1 - i) * 50}ms` } as CSSProperties}
            >
              {child}
            </div>
          ))}
        </OptionsOpenContext.Provider>
      </div>
    </div>
  )
}
