import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  createFlight,
  FLY_DURATION,
  FLY_EASE,
  readBox,
  readGridBox,
  type CertificateFlipState,
  type Flight,
} from '../lib/certificateFlip'
import { gsap } from '../lib/gsap'
import { resume } from '../data/resume'
import GlassCard from './GlassCard'
import ProjectArt from './ProjectArt'
import ImageLightbox, { type ZoomState } from './ImageLightbox'

/*
 * OPEN  : the certificate picture flies from its carousel card to the detail panel (a "flight" element,
 *         see lib/certificateFlip.ts) while the text fades in next to it.
 * CLOSE : the text fades out, the picture flies back into its carousel card, the viewer fades away.
 * The real cards are only hidden / shown, never transformed, so nothing can stretch, clip or snap.
 */
interface ProjectViewerProps {
  initialIndex: number | null
  isOpen: boolean
  flipState: CertificateFlipState | null
  /** called when the opening animation has finished (with or without a flying picture) */
  onFlipComplete: () => void
  /** called when the closing animation starts: the page behind the viewer must be visible again */
  onCloseStart: () => void
  /** called when the closing animation has finished */
  onClose: () => void
  onContact: () => void
  onActiveIndexChange: (idx: number) => void
}

/** Everything inside a panel that fades in / out around the flying picture */
const TEXT_SELECTOR = '.project-detail-content > *, .pv-caption'
// Only the OS setting counts here: the site's Animations button never changes how a certificate opens or closes
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function TextScroller({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // true only while there is hidden text below the visible area
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 8)
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', check)
      ro.disconnect()
    }
  }, [])

  const scrollDown = () => {
    const el = ref.current
    if (el) el.scrollBy({ top: el.clientHeight * 0.6, behavior: 'smooth' })
  }

  return (
    <div className="pv-text relative order-2 flex flex-col lg:order-1 lg:col-span-6 lg:min-h-0">
      <div
        ref={ref}
        className="viewer-text-scroll pv-textscroll flex flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-y-contain lg:pb-28 lg:pr-4 lg:pt-28 lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden lg:[-webkit-mask-image:linear-gradient(to_bottom,transparent_0,#000_5rem,#000_calc(100%_-_5rem),transparent_100%)] lg:[mask-image:linear-gradient(to_bottom,transparent_0,#000_5rem,#000_calc(100%_-_5rem),transparent_100%)]"
      >
        {children}
      </div>

      {/* Scroll hint: plain down arrow, visible only while more text is below */}
      <button
        type="button"
        onClick={scrollDown}
        tabIndex={more ? 0 : -1}
        aria-hidden={!more}
        aria-label="Scroll down for more"
        className={`pv-hint absolute bottom-8 left-1/2 z-10 -ml-5 hidden h-10 w-10 items-center justify-center !rounded-full bg-transparent p-0 text-neon-soft transition-opacity duration-300 lg:flex ${
          more ? 'cursor-pointer opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <svg
          className="h-6 w-6 motion-safe:animate-bounce"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
    </div>
  )
}

/**
 * Phones turned sideways get the SAME design as a tablet in landscape:
 * text column on the left (scrolls on its own), certificate image on the right, controls bottom right.
 * (Real tablets in landscape already use this through the lg: classes; this only copies it to short, narrower screens.)
 */
const LANDSCAPE_CSS = `
.pv-controls{transition:transform .65s cubic-bezier(.22,1,.36,1)}
@media (min-width:1024px){
  /* centre of the right-hand column: 75% of the row + a quarter of the 3.5rem column gap */
  .pv-controls-right{transform:translateX(calc(25% + .875rem))}
}
@media (orientation:landscape) and (max-height:520px) and (max-width:1023px){
  .pv-header{position:absolute !important;left:0;right:0;top:0;padding:.5rem 1.25rem !important;pointer-events:none}
  .pv-cred{right:1.25rem !important;top:.5rem !important}
  .pv-panel{overflow-y:hidden !important;padding:0 1.25rem !important}
  .pv-grid{margin-top:0 !important;margin-bottom:0 !important;height:100%;grid-template-columns:repeat(12,minmax(0,1fr)) !important;grid-template-rows:minmax(0,1fr) !important;align-items:stretch !important;gap:1.5rem !important}
  .pv-text{order:1 !important;grid-column:span 6 / span 6 !important;min-height:0 !important}
  .pv-textscroll{min-height:0 !important;flex:1 1 0% !important;overflow-y:auto !important;overscroll-behavior-y:contain;padding:3.25rem .75rem 3.25rem 0 !important;scrollbar-width:none;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 2.75rem,#000 calc(100% - 2.75rem),transparent 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 2.75rem,#000 calc(100% - 2.75rem),transparent 100%)}
  .pv-textscroll::-webkit-scrollbar{display:none}
  .pv-textinner{margin-top:auto;margin-bottom:auto}
  .pv-hint{display:flex !important;bottom:.6rem !important}
  .pv-kicker{font-size:.65rem !important}
  .pv-title{font-size:clamp(1.3rem,4.6vw,1.9rem) !important;margin-top:.3rem !important;line-height:1.15 !important}
  .pv-desc{font-size:.8rem !important;margin-top:.6rem !important;line-height:1.5 !important}
  .pv-hl{margin-top:.8rem !important}
  .pv-hl ul{font-size:.76rem !important}
  .pv-chips{margin-top:.8rem !important}
  .pv-chips li{font-size:.68rem !important;padding:.2rem .6rem !important}
  .pv-link{margin-top:1rem !important}
  .pv-visual-col{order:2 !important;grid-column:span 6 / span 6 !important;margin:0 !important;max-width:none !important;display:flex !important;flex-direction:column !important;height:100% !important;min-height:0 !important;align-items:center !important;justify-content:center !important;padding:3.25rem 0 3.5rem !important}
  .pv-visual-col .viewer-visual{aspect-ratio:16/10 !important;border-radius:1.25rem !important}
  .pv-footer{position:absolute !important;left:0;right:0;bottom:.5rem !important;padding:0 1.25rem !important}
  .pv-footer-inner{display:grid !important;grid-template-columns:repeat(12,minmax(0,1fr));gap:1.5rem}
  .pv-controls{grid-column:1 / -1 !important}
  .pv-controls-right{transform:translateX(calc(25% + .375rem))} /* the same, with this layout's 1.5rem gap */
  .viewer-controls-bar nav button{white-space:nowrap} /* keeps "← Prev" and "Next →" on one line */
  .pv-close{overflow-y:auto !important;padding:3.25rem 2.5rem .75rem !important} /* 2.5rem left + right keeps the conclusion card off the screen edges */
  .pv-close-card{padding:1.1rem 1.5rem !important}
  .pv-close-card h2{font-size:1.4rem !important;margin-top:.6rem !important}
  .pv-close-card p{font-size:.82rem !important;margin-top:.4rem !important;line-height:1.45 !important}
  .pv-close-card > div{margin-top:.9rem !important}
  .pv-close-card .btn{padding:.55rem 1.1rem !important;font-size:.8rem !important}
}
/* page dots + blue bar: the same scrubber as the certificate carousel */
.pv-dot{background:rgb(255 255 255/.25)}
html[data-theme="light"] .pv-dot{background:rgb(14 19 38/.3)}
.pv-rail{outline:none}
.pv-rail::before{content:"";position:absolute;inset:-6px -4px}
.pv-bubble{background:rgb(8 12 28/.9);color:#fff;border:1px solid rgb(255 255 255/.18);box-shadow:0 8px 20px -8px rgb(0 0 0/.6)}
html[data-theme="light"] .pv-bubble{background:rgb(255 255 255/.97);color:#0e1326;border-color:rgb(37 99 235/.28);box-shadow:0 8px 20px -8px rgb(37 99 235/.45)}
@media (prefers-reduced-motion:reduce){
  .pv-controls{transition:none}
}
/* while the certificate picture is flying, the real cards underneath must not react to the pointer */
.project-viewer[data-flying="true"] .viewer-visual{pointer-events:none}
`

/* ───────── Page dots + blue bar ─────────
 * The same scrubber as the certificate carousel on the home page: small dots, a blue bar that opens one gap in the row,
 * drag the bar (or press a dot) to jump to a project, a bubble above the bar says which one you are on. Touch screens
 * get roomier dots and a bigger bar. The viewer itself does the sliding between projects: this only picks the index. */
interface ScrubGeo { touch: boolean; pitch: number; open: number; barHalf: number; pad: number; grab: number; dot: number }
const SG_DESKTOP: ScrubGeo = { touch: false, pitch: 12, open: 26, barHalf: 14, pad: 12, grab: 24, dot: 6 }
const SG_TOUCH: ScrubGeo = { touch: true, pitch: 20, open: 38, barHalf: 18, pad: 14, grab: 40, dot: 8 }
const SG_MIN_PITCH = 6
const sgDotX = (i: number, pos: number, g: ScrubGeo) => {
  const k = (Math.max(-1, Math.min(1, i - pos)) + 1) / 2
  return i * g.pitch + g.open * (k * k * (3 - 2 * k) - 0.5)
}

function ViewerScrubber({ total, active, onSelect, labelFor }: { total: number; active: number; onSelect: (i: number) => void; labelFor: (i: number) => string }) {
  const MAXI = total - 1
  const wrapRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLSpanElement>(null)
  const dotEls = useRef<(HTMLSpanElement | null)[]>([])
  const [geo, setGeo] = useState<ScrubGeo>(SG_DESKTOP)
  const geoRef = useRef(geo)
  geoRef.current = geo
  const [scrubbing, setScrubbing] = useState(false)
  const [shown, setShown] = useState(active)
  const vis = useRef({ v: active })                    // where the bar is drawn (fractional while it moves)
  const rail = useRef({ down: false, offset: 0, last: active })
  const activeRef = useRef(active)
  activeRef.current = active
  const clamp = (v: number) => Math.max(0, Math.min(MAXI, v))

  const layout = (p: number) => {
    const g = geoRef.current
    const cp = clamp(p)
    if (thumbRef.current) thumbRef.current.style.left = `${cp * g.pitch}px`
    dotEls.current.forEach((el, i) => {
      if (!el) return
      const x = sgDotX(i, cp, g)
      el.style.transform = `translate(${x.toFixed(2)}px,-50%)`
      // a dot the bar passes over fades out instead of peeking out from under its edge
      el.style.opacity = String(Math.max(0, Math.min(1, (Math.abs(x - cp * g.pitch) - (g.barHalf - 2)) / 6)))
    })
  }
  /** The bar glides to dot `to` (or jumps there when the OS asks for reduced motion) */
  const glide = (to: number) => {
    gsap.killTweensOf(vis.current)
    if (prefersReducedMotion()) { vis.current.v = to; layout(to); return }
    gsap.to(vis.current, { v: to, duration: 0.5, ease: 'power3.out', onUpdate: () => layout(vis.current.v) })
  }

  // Geometry: roomy on touch screens, compact with a mouse; the pitch shrinks only if the dots would not fit
  useLayoutEffect(() => {
    const el = wrapRef.current
    const mq = window.matchMedia('(pointer: coarse)')
    const update = () => {
      const base = mq.matches ? SG_TOUCH : SG_DESKTOP
      const avail = el?.clientWidth || MAXI * base.pitch + base.pad * 2
      const pitch = Math.max(SG_MIN_PITCH, Math.min(base.pitch, (avail - base.pad * 2) / Math.max(MAXI, 1)))
      const next: ScrubGeo = { ...base, pitch, open: base.open * (pitch / base.pitch) }
      setGeo((g) => (g.touch === next.touch && Math.abs(g.pitch - next.pitch) < 0.05 ? g : next))
    }
    update()
    const ro = el && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    if (el) ro?.observe(el)
    mq.addEventListener?.('change', update)
    return () => { ro?.disconnect(); mq.removeEventListener?.('change', update) }
  }, [MAXI])
  useLayoutEffect(() => { layout(vis.current.v) }, [geo, total]) // eslint-disable-line react-hooks/exhaustive-deps

  // The viewer moved to another project (buttons, keys, swipe, wheel): the bar follows
  useEffect(() => {
    if (!rail.current.down) { glide(active); setShown(active) }
  }, [active]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { gsap.killTweensOf(vis.current) }, [])

  const scrubTo = (x: number) => {
    const box = trackRef.current?.getBoundingClientRect()
    if (!box) return
    const f = clamp((x + rail.current.offset - box.left) / geoRef.current.pitch)
    rail.current.last = f
    gsap.killTweensOf(vis.current)
    vis.current.v = f
    layout(f)
    setShown(Math.round(f))
  }
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const r = rail.current
    const g = geoRef.current
    const thumb = thumbRef.current?.getBoundingClientRect()
    const grab = e.pointerType === 'mouse' ? g.grab : Math.max(g.grab, SG_TOUCH.grab)
    const cx = thumb ? thumb.left + thumb.width / 2 : e.clientX
    if (Math.abs(e.clientX - cx) <= grab) {
      r.offset = cx - e.clientX // grabbing the bar itself: it stays under the pointer
    } else {
      // pressed beside the bar: take the dot that is really under the pointer (the dots are shifted around the bar)
      const box = trackRef.current?.getBoundingClientRect()
      let near = 0
      let best = Infinity
      dotEls.current.forEach((el, i) => {
        if (!el) return
        const q = el.getBoundingClientRect()
        const dist = Math.abs(q.left + q.width / 2 - e.clientX)
        if (dist < best) { best = dist; near = i }
      })
      r.offset = box ? box.left + near * g.pitch - e.clientX : 0
    }
    r.down = true
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setScrubbing(true)
    scrubTo(e.clientX)
  }
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => { if (rail.current.down) scrubTo(e.clientX) }
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = rail.current
    if (!r.down) return
    r.down = false
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    setScrubbing(false)
    const target = Math.round(r.last)
    glide(target)
    if (target !== activeRef.current) onSelect(target)
    // if the viewer could not switch (it is busy opening or closing) the bar goes back to the project that is on screen
    window.setTimeout(() => { if (!rail.current.down) { glide(activeRef.current); setShown(activeRef.current) } }, 900)
  }

  const naturalW = MAXI * (geo.touch ? SG_TOUCH.pitch : SG_DESKTOP.pitch) + geo.pad * 2
  return (
    <div ref={wrapRef} aria-hidden="true" className="pv-scrub" style={{ width: naturalW, flex: '0 1 auto', minWidth: 0, height: '100%' }}>
      <div
        data-cursor-hide
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="pv-rail relative h-full w-full cursor-pointer select-none"
        style={{ touchAction: 'pan-y', pointerEvents: 'auto', WebkitTapHighlightColor: 'transparent', WebkitTouchCallout: 'none' }}
      >
        <div ref={trackRef} className="absolute inset-y-0" style={{ left: geo.pad, right: geo.pad }}>
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              ref={(el) => { dotEls.current[i] = el }}
              className="pv-dot absolute top-1/2 rounded-full"
              style={{ width: geo.dot, height: geo.dot, left: -geo.dot / 2 }}
            />
          ))}
          <span
            ref={thumbRef}
            style={{ width: geo.barHalf * 2 }}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-neon shadow-[0_0_14px_rgb(var(--accent)/.5)] transition-[height] duration-150 ${
              scrubbing ? `${geo.touch ? 'h-5' : 'h-3.5'} cursor-grabbing` : `${geo.touch ? 'h-3.5' : 'h-2.5'} cursor-grab`
            }`}
          >
            {/* bubble above the bar while dragging: says which project it is on */}
            <span
              className={`pv-bubble pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[11px] leading-none transition-[opacity,transform] duration-150 ${
                scrubbing ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
              }`}
              style={{ bottom: geo.touch ? 'calc(100% + 22px)' : 'calc(100% + 16px)' }}
            >
              {labelFor(shown)}
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}

export default function ProjectViewer({ initialIndex, isOpen, flipState, onFlipComplete, onCloseStart, onClose, onContact, onActiveIndexChange }: ProjectViewerProps) {
  const projects = resume.projects
  const totalPanels = projects.length + 1 // Projects + Closing panel

  const rootRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const panelRefs = useRef<(HTMLElement | null)[]>([])
  const openTlRef = useRef<gsap.core.Timeline | null>(null)
  const closeTlRef = useRef<gsap.core.Timeline | null>(null)
  const kickRafRef = useRef<number | null>(null)
  const flightRef = useRef<Flight | null>(null)
  const hiddenSourceRef = useRef<HTMLElement | null>(null)
  const currentRef = useRef(0)             // the certificate on screen RIGHT NOW (state lags a render behind)
  const slideTlRef = useRef<gsap.core.Timeline | null>(null)
  const slidingRef = useRef(false)         // a left / right slide is running
  const queuedRef = useRef<number | null>(null) // a panel requested while a slide was running
  const openingFlipPendingRef = useRef(false)
  const closingRef = useRef(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [zoom, setZoom] = useState<ZoomState | null>(null)
  const [closeZoomReq, setCloseZoomReq] = useState(0)
  const [isClosing, setIsClosing] = useState(false)

  // Header buttons: icon-only after the first scroll, text returns on hover / while an image is enlarged
  const [compact, setCompact] = useState(false)
  const [hoverClose, setHoverClose] = useState(false)
  const [hoverCred, setHoverCred] = useState(false)
  const armedRef = useRef(false)           // ignores the automatic scroll that happens while opening

  const pushedRef = useRef(false)          // did we add a history entry for the viewer?
  const zoomPushedRef = useRef(false)      // did we add a history entry for the enlarged certificate?
  const isProgrammaticBack = useRef(false) // prevents popstate from triggering onClose when history.back() is called programmatically
  const openRef = useRef(isOpen)           // always-current isOpen
  const onCloseRef = useRef(onClose)       // always-current callbacks
  const onCloseStartRef = useRef(onCloseStart)
  const onFlipCompleteRef = useRef(onFlipComplete)
  const closeRequestRef = useRef<() => void>(() => {})
  const activeRef = useRef(0)              // always-current activeIdx (for the wheel handler)
  const zoomRef = useRef<ZoomState | null>(null)
  openRef.current = isOpen
  onCloseRef.current = onClose
  onCloseStartRef.current = onCloseStart
  onFlipCompleteRef.current = onFlipComplete
  activeRef.current = activeIdx
  zoomRef.current = zoom

  const openZoom = (p: (typeof projects)[number], idx: number, card: HTMLElement) => {
    const img = card.querySelector('img')
    if (!img || !p.image) return
    setZoom({
      idx,
      el: card,
      low: p.image,
      alt: p.title,
      ratio: img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 4 / 3,
    })
  }

  /* ───────── helpers for the fly transition ───────── */

  /** Hides the carousel picture that is "in flight" (only visibility: it keeps its place in the layout). */
  const hideSource = (el: HTMLElement | null) => {
    if (hiddenSourceRef.current && hiddenSourceRef.current !== el) showSource()
    if (el) {
      el.style.visibility = 'hidden'
      hiddenSourceRef.current = el
    }
  }
  const showSource = () => {
    hiddenSourceRef.current?.style.removeProperty('visibility')
    hiddenSourceRef.current = null
  }

  /** Stops every running open / close animation and removes the flying picture. */
  const stopMotion = () => {
    if (kickRafRef.current !== null) cancelAnimationFrame(kickRafRef.current)
    kickRafRef.current = null
    openTlRef.current?.kill()
    openTlRef.current = null
    closeTlRef.current?.kill()
    closeTlRef.current = null
    flightRef.current?.destroy()
    flightRef.current = null
    slideTlRef.current?.kill()
    slideTlRef.current = null
    slidingRef.current = false
    queuedRef.current = null
    rootRef.current?.removeAttribute('data-flying')
  }

  /* ───────── helpers for the left / right slide between certificates ───────── */

  /** Puts every panel in its resting state: only `idx` is shown, nothing is offset. */
  const settlePanels = (idx: number) => {
    panelRefs.current.forEach((el, i) => {
      if (!el) return
      gsap.set(el, { clearProps: 'transform,opacity' })
      // 'inherit' (not 'visible'): the active panel can never show through a closed (hidden) viewer
      el.style.visibility = i === idx ? 'inherit' : 'hidden'
    })
  }
  const resetPanelScroll = (el: HTMLElement | null | undefined) => {
    if (!el) return
    el.scrollTop = 0
    const textScroll = el.querySelector('.viewer-text-scroll')
    if (textScroll) textScroll.scrollTop = 0
  }

  const beginClose = () => {
    const root = rootRef.current
    if (!isOpen || closingRef.current || !root) return
    closingRef.current = true
    setIsClosing(true)

    // An opening animation that is still running is stopped; its flying picture (if any) is reused below
    if (kickRafRef.current !== null) cancelAnimationFrame(kickRafRef.current)
    kickRafRef.current = null
    openTlRef.current?.kill()
    openTlRef.current = null
    openingFlipPendingRef.current = false

    // A slide that is still running is stopped where it is: the certificate being slid in is the one we close from
    slideTlRef.current?.kill()
    slideTlRef.current = null
    slidingRef.current = false
    queuedRef.current = null
    const idx = currentRef.current
    settlePanels(idx)
    const onCertificate = idx < projects.length
    const panel = panelRefs.current[idx]
    const card = onCertificate ? panel?.querySelector<HTMLElement>('.certificate-detail-flip-target') ?? null : null
    const texts = panel ? Array.from(panel.querySelectorAll<HTMLElement>(TEXT_SELECTOR)) : []
    const src = onCertificate ? projects[idx].image : undefined
    const gridTarget = onCertificate
      ? document.querySelector<HTMLElement>(`.work-stage .certificate-grid-flip-target[data-flip-id="cert-${idx}"]`)
      : null

    onCloseStartRef.current() // the page behind the viewer becomes visible again
    root.style.transition = 'none' // from here on GSAP fades the viewer (a CSS transition would lag behind it)

    const reduce = prefersReducedMotion()
    const gridBox = gridTarget && !reduce ? readGridBox(gridTarget) : null

    // The flying picture: reuse the one from an unfinished opening, otherwise start it exactly on the detail picture
    let flight = flightRef.current
    if (!flight && card && src && gridBox) {
      gsap.killTweensOf(card)
      gsap.set(card, { clearProps: 'transform' })
      const from = readBox(card)
      if (from) {
        flight = createFlight(src, from)
        flightRef.current = flight
        gsap.set(flight.el, { opacity: 0 })
      }
    }
    if (flight && !(card && gridBox && gridTarget)) {
      flight.destroy()
      flightRef.current = null
      flight = null
    }

    const finish = () => {
      closeTlRef.current = null
      flightRef.current?.destroy()
      flightRef.current = null
      showSource()
      root.removeAttribute('data-flying')
      onCloseRef.current()
    }
    const tl = gsap.timeline({ paused: true, onComplete: finish })
    closeTlRef.current = tl

    if (flight && card && gridBox && gridTarget) {
      const fly = FLY_DURATION * 0.88
      const flyStart = 0.08
      root.dataset.flying = 'true'
      gsap.killTweensOf(flight.el)
      hideSource(gridTarget)

      // the flying picture takes the place of the real one (cross-fade, so the border / shadow do not pop away)
      tl.to(flight.el, { opacity: 1, duration: 0.1, ease: 'none' }, 0)
      tl.set(card, { opacity: 0 }, 0.1)
      tl.to(texts, { opacity: 0, scale: 0.98, duration: 0.2, stagger: 0.02, ease: 'power2.in' }, 0)
      tl.to(flight.el, { ...flight.vars(gridBox), duration: fly, ease: FLY_EASE }, flyStart)
      tl.to(root, { opacity: 0, duration: 0.42, ease: 'power1.inOut' }, 0.2)
      // landed: the real carousel picture comes back under the flying one, which then fades out
      tl.add(showSource, flyStart + fly - 0.04)
      tl.to(flight.el, { opacity: 0, duration: 0.16, ease: 'none' }, flyStart + fly - 0.04)
    } else {
      tl.to(texts, { opacity: 0, duration: reduce ? 0.01 : 0.18, ease: 'power2.in' }, 0)
      tl.to(root, { opacity: 0, duration: reduce ? 0.01 : 0.32, ease: 'power1.inOut' }, 0)
    }
    tl.play()
  }
  closeRequestRef.current = beginClose

  // Manage browser history for the enlarged certificate
  useEffect(() => {
    if (!isOpen || !zoom) return

    if (!zoomPushedRef.current) {
      history.pushState({ projectViewerZoom: true }, '')
      zoomPushedRef.current = true
    }
  }, [isOpen, zoom])

  // If the whole viewer closes, drop the enlarged image
  useEffect(() => {
    if (!isOpen) {
      setZoom(null)
      zoomPushedRef.current = false
    }
  }, [isOpen])

  // Phone / browser Back button or swipe-back gesture:
  // 1. If a certificate is enlarged, return it smoothly to its original position first.
  // 2. If no certificate is enlarged, close the whole project viewer.
  useEffect(() => {
    if (!isOpen) return

    // stop the browser from jumping the main page's scroll position when the history entry is removed
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

    if (!pushedRef.current) {
      history.pushState({ projectViewer: true }, '')
      pushedRef.current = true
    }

    const onPop = () => {
      // If we popped history programmatically (e.g. user clicked/tapped to close), ignore this popstate event
      if (isProgrammaticBack.current) {
        isProgrammaticBack.current = false
        return
      }

      // If a certificate is currently enlarged, the back gesture returns it smoothly to its card
      if (zoomRef.current) {
        zoomPushedRef.current = false   // the entry was already popped by the browser back gesture
        setCloseZoomReq((c) => c + 1)   // triggers ImageLightbox return animation
        return
      }

      // Otherwise, the back gesture closes the viewer
      pushedRef.current = false         // the entry was already popped by the browser back gesture
      closeRequestRef.current()
    }
    window.addEventListener('popstate', onPop)

    return () => {
      window.removeEventListener('popstate', onPop)
      // Closed with a button (not Back): remove our history entry.
      // Deferred so React StrictMode's dev double-run doesn't trigger it.
      setTimeout(() => {
        if (!openRef.current) {
          let steps = 0
          if (zoomPushedRef.current) {
            zoomPushedRef.current = false
            steps++
          }
          if (pushedRef.current) {
            pushedRef.current = false
            steps++
          }
          if (steps > 0) {
            isProgrammaticBack.current = true
            history.go(-steps)
          }
        }
      }, 0)
    }
  }, [isOpen])

  // Credential link of the project currently on screen (none on the closing panel)
  const credentialUrl = activeIdx < projects.length ? projects[activeIdx].credentialUrl : undefined

  // A button shows its text when the header is not compact, while hovered/focused,
  // and (credential button) while an image is enlarged
  const closeExpanded = !compact || hoverClose
  const credExpanded = !compact || hoverCred || !!zoom

  /** Slides from the current certificate to `next`: the old one leaves, the new one arrives from the same side. */
  const startSlide = (next: number) => {
    const cur = currentRef.current
    const dir = next > cur ? 1 : -1
    const from = panelRefs.current[cur]
    const to = panelRefs.current[next]
    currentRef.current = next
    setActiveIdx(next)
    onActiveIndexChange(next)
    resetPanelScroll(to)
    if (!from || !to || prefersReducedMotion()) {
      settlePanels(next)
      return
    }

    slidingRef.current = true
    to.style.visibility = 'inherit'
    gsap.set(to, { xPercent: 100 * dir, x: 0, opacity: 1 })
    const tl = gsap.timeline({
      onComplete: () => {
        slideTlRef.current = null
        slidingRef.current = false
        settlePanels(next)
        // clicks made during the slide are not lost: go to the last requested certificate
        const queued = queuedRef.current
        queuedRef.current = null
        if (queued !== null && queued !== next) showPanel(queued)
      },
    })
    slideTlRef.current = tl
    tl.to(from, { xPercent: -100 * dir, duration: 0.55, ease: 'power3.inOut' }, 0)
    tl.to(to, { xPercent: 0, duration: 0.55, ease: 'power3.inOut' }, 0)
  }

  const showPanel = (idx: number) => {
    if (openingFlipPendingRef.current || closingRef.current) return
    const next = Math.max(0, Math.min(totalPanels - 1, idx))
    if (slidingRef.current) {
      queuedRef.current = next
      return
    }
    if (next !== currentRef.current) startSlide(next)
  }

  const goNext = () => showPanel(currentRef.current + 1)
  const goPrev = () => showPanel(currentRef.current - 1)

  /*
   * OPEN. Runs before the first paint after the viewer is switched on:
   * the selected panel is positioned, the real certificate picture is hidden, and the flying picture
   * (a copy of the carousel picture) is started exactly on top of the carousel card.
   */
  useLayoutEffect(() => {
    if (!isOpen) return
    const root = rootRef.current
    const idx = initialIndex ?? 0

    stopMotion()
    closingRef.current = false
    setActiveIdx(idx)
    onActiveIndexChange(idx)
    currentRef.current = idx
    panelRefs.current.forEach(resetPanelScroll)
    settlePanels(idx)
    openingFlipPendingRef.current = true

    const panel = panelRefs.current[idx]
    const card = panel?.querySelector<HTMLElement>('.certificate-detail-flip-target') ?? null
    const texts = panel ? Array.from(panel.querySelectorAll<HTMLElement>(TEXT_SELECTOR)) : []
    const reduce = prefersReducedMotion()

    // Where the picture has to land (measured on the real, still hidden, detail picture)
    let flight: Flight | null = null
    let target: ReturnType<typeof readBox> = null
    if (flipState && card && !reduce) {
      gsap.killTweensOf(card)
      gsap.set(card, { clearProps: 'transform' }) // no leftover hover tilt: the measurement must be exact
      target = readBox(card)
      if (target) {
        flight = createFlight(flipState.src, flipState.box)
        flightRef.current = flight
        hideSource(flipState.source)
        gsap.set(card, { opacity: 0 })
        if (root) root.dataset.flying = 'true'
      }
    }

    const complete = () => {
      openingFlipPendingRef.current = false
      root?.removeAttribute('data-flying')
      onFlipCompleteRef.current()
    }
    const tl = gsap.timeline({ paused: true, onComplete: complete })
    openTlRef.current = tl

    if (reduce) {
      tl.to({}, { duration: 0.3 }) // no motion: only the viewer's own short fade
    } else {
      gsap.set(texts, { opacity: 0, scale: 0.98, transformOrigin: '0% 50%' })
      if (flight && target && card) {
        const landed = FLY_DURATION
        tl.to(flight.el, { ...flight.vars(target), duration: FLY_DURATION, ease: FLY_EASE }, 0)
        // the real picture appears under the (almost landed) flying one, which then fades out: no pop
        tl.set(card, { opacity: 1 }, landed - 0.1)
        tl.to(flight.el, { opacity: 0, duration: 0.2, ease: 'none' }, landed - 0.06)
        tl.set(card, { clearProps: 'opacity' }, landed + 0.15)
        const thisFlight = flight
        tl.add(() => {
          thisFlight.destroy()
          if (flightRef.current === thisFlight) flightRef.current = null
        }, landed + 0.15)
      }
      tl.to(
        texts,
        { opacity: 1, scale: 1, duration: 0.5, stagger: 0.045, ease: 'power2.out', clearProps: 'opacity,transform,transformOrigin' },
        flight ? 0.24 : 0,
      )
    }

    // start on the next frame, so the first (heavy) frame of the viewer opening can not eat the start of the motion
    kickRafRef.current = requestAnimationFrame(() => {
      kickRafRef.current = null
      tl.play()
    })

    return () => {
      if (kickRafRef.current !== null) cancelAnimationFrame(kickRafRef.current)
      kickRafRef.current = null
      tl.kill()
      if (openTlRef.current === tl) openTlRef.current = null
      openingFlipPendingRef.current = false
      if (flight) {
        flight.destroy()
        if (flightRef.current === flight) flightRef.current = null
      }
      if (card) gsap.set(card, { clearProps: 'opacity' })
      gsap.set(texts, { clearProps: 'opacity,transform,transformOrigin' })
      root?.removeAttribute('data-flying')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialIndex])

  // Viewer fully closed: reset everything the closing animation left behind
  useEffect(() => {
    if (isOpen) return
    closingRef.current = false
    openingFlipPendingRef.current = false
    setIsClosing(false)
    stopMotion()
    showSource()
    const root = rootRef.current
    if (root) {
      gsap.set(root, { clearProps: 'opacity' })
      root.style.removeProperty('transition')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  // Never leave a flying picture or a hidden card behind
  useEffect(() => () => {
    stopMotion()
    showSource()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Reset scroll when activeIdx changes
  useEffect(() => {
    const el = panelRefs.current[activeIdx]
    if (el) {
      el.scrollTop = 0
      const textScroll = el.querySelector('.viewer-text-scroll')
      if (textScroll) textScroll.scrollTop = 0
    }
  }, [activeIdx])

  // Mouse wheel / trackpad: switch panels without moving the viewer.
  useEffect(() => {
    const container = containerRef.current
    if (!container || !isOpen) return

    let locked = false          // true while a slide animation is running
    let acc = 0                 // accumulated wheel distance (for trackpads)
    let accTimer: number | undefined
    let lockTimer: number | undefined
    let lastTextWheel = 0       // last time the wheel was used over scrollable text

    const handleWheel = (e: WheelEvent) => {
      const vertical = Math.abs(e.deltaY) >= Math.abs(e.deltaX)
      const delta = vertical ? e.deltaY : e.deltaX
      if (delta === 0) return
      const now = performance.now()

      // 1) Over scrollable text: let it scroll until it reaches its end
      let overText = false
      if (vertical) {
        let el = e.target as HTMLElement | null
        while (el && el !== container) {
          if (el.scrollHeight > el.clientHeight + 1) {
            const oy = getComputedStyle(el).overflowY
            if (oy === 'auto' || oy === 'scroll') {
              overText = true
              const atTop = el.scrollTop <= 0
              const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1
              if ((delta < 0 && !atTop) || (delta > 0 && !atBottom)) {
                lastTextWheel = now
                return
              }
              break
            }
          }
          el = el.parentElement
        }
      }

      // 2) Otherwise: switch to the neighbouring project without scrolling the viewer.
      const justScrolledText = now - lastTextWheel < 250
      if (overText) lastTextWheel = now   // stops one long flick from scrolling text AND changing slide
      e.preventDefault()
      if (locked || justScrolledText) return

      acc += delta
      window.clearTimeout(accTimer)
      accTimer = window.setTimeout(() => { acc = 0 }, 150)
      if (Math.abs(acc) < 40) return

      const dir = acc > 0 ? 1 : -1
      acc = 0
      const next = currentRef.current + dir
      if (openingFlipPendingRef.current) return
      if (next < 0 || next > totalPanels - 1) return

      locked = true
      showPanel(next)
      lockTimer = window.setTimeout(() => { locked = false }, 650)
    }

    container.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      container.removeEventListener('wheel', handleWheel)
      window.clearTimeout(accTimer)
      window.clearTimeout(lockTimer)
    }
  }, [isOpen, totalPanels])

  // Each time the viewer opens: show full buttons, and start listening after the opening transition
  useEffect(() => {
    if (!isOpen) {
      armedRef.current = false
      return
    }
    setCompact(false)
    const t = setTimeout(() => { armedRef.current = true }, 900)
    return () => clearTimeout(t)
  }, [isOpen])

  // First scroll of anything inside the viewer (switching certificates OR the text column) -> compact buttons
  useEffect(() => {
    const container = containerRef.current
    if (!container || !isOpen) return
    const onAnyScroll = () => {
      if (armedRef.current) setCompact(true)
    }
    // capture = true so scrolling inside the text column is also caught
    container.addEventListener('scroll', onAnyScroll, { capture: true, passive: true })
    return () => container.removeEventListener('scroll', onAnyScroll, true)
  }, [isOpen])

  // Touch swipe (phones / tablets): the certificates follow the finger left / right; let go and the nearest one settles.
  useEffect(() => {
    const container = containerRef.current
    if (!container || !isOpen) return

    const s = { id: -1, x0: 0, y0: 0, axis: '' as '' | 'x' | 'y', dx: 0, nb: -1, width: 1, samples: [] as { x: number; t: number }[] }
    let lastSwipe = 0

    const setNeighbour = (nb: number, dir: number) => {
      if (nb === s.nb) return
      if (s.nb >= 0) {
        const old = panelRefs.current[s.nb]
        if (old) { gsap.set(old, { clearProps: 'transform' }); old.style.visibility = 'hidden' }
      }
      s.nb = nb
      const el = nb >= 0 ? panelRefs.current[nb] : null
      if (el) {
        resetPanelScroll(el)
        el.style.visibility = 'inherit'
        gsap.set(el, { x: dir * s.width, xPercent: 0 })
      }
    }

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      if (openingFlipPendingRef.current || closingRef.current || slidingRef.current || zoomRef.current) return
      s.id = e.pointerId
      s.x0 = e.clientX
      s.y0 = e.clientY
      s.axis = ''
      s.dx = 0
      s.nb = -1
      s.width = container.clientWidth || window.innerWidth
      s.samples = [{ x: e.clientX, t: performance.now() }]
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== s.id) return
      const dx = e.clientX - s.x0
      const dy = e.clientY - s.y0
      if (!s.axis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
        s.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y'
        if (s.axis === 'x') container.setPointerCapture?.(e.pointerId)
      }
      if (s.axis !== 'x') return

      s.dx = dx
      s.samples.push({ x: e.clientX, t: performance.now() })
      if (s.samples.length > 8) s.samples.shift()

      const cur = currentRef.current
      const dir = dx < 0 ? 1 : -1 // swiping left shows the next certificate
      const nb = cur + dir
      const hasNeighbour = nb >= 0 && nb <= totalPanels - 1
      setNeighbour(hasNeighbour ? nb : -1, dir)
      const curEl = panelRefs.current[cur]
      if (curEl) gsap.set(curEl, { x: hasNeighbour ? dx : dx * 0.28, xPercent: 0 }) // little resistance at both ends
      if (hasNeighbour) {
        const nbEl = panelRefs.current[nb]
        if (nbEl) gsap.set(nbEl, { x: dir * s.width + dx, xPercent: 0 })
      }
    }

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== s.id) return
      s.id = -1
      if (s.axis !== 'x') return
      container.releasePointerCapture?.(e.pointerId)
      lastSwipe = performance.now()

      const cur = currentRef.current
      const dir = s.dx < 0 ? 1 : -1
      const nb = s.nb
      const now = performance.now()
      const recent = s.samples.filter((q) => now - q.t < 120)
      let v = 0 // px per ms, positive = moving right
      if (recent.length > 1) v = (recent[recent.length - 1].x - recent[0].x) / Math.max(recent[recent.length - 1].t - recent[0].t, 1)
      const flick = Math.abs(v) > 0.45 && Math.sign(v) === -dir
      const commit = nb >= 0 && (Math.abs(s.dx) > s.width * 0.22 || flick)

      const curEl = panelRefs.current[cur]
      const nbEl = nb >= 0 ? panelRefs.current[nb] : null
      slidingRef.current = true
      const target = commit ? nb : cur
      if (commit) {
        currentRef.current = nb
        setActiveIdx(nb)
        onActiveIndexChange(nb)
      }
      const tl = gsap.timeline({
        onComplete: () => {
          slideTlRef.current = null
          slidingRef.current = false
          settlePanels(target)
        },
      })
      slideTlRef.current = tl
      const dur = commit ? 0.36 : 0.32
      const ease = 'power3.out'
      if (curEl) tl.to(curEl, { x: commit ? -dir * s.width : 0, duration: dur, ease }, 0)
      if (nbEl) tl.to(nbEl, { x: commit ? 0 : dir * s.width, duration: dur, ease }, 0)
      if (!curEl && !nbEl) tl.to({}, { duration: 0.01 })
    }

    // the finger-up of a swipe must not also "click" whatever is under it
    const onClickCapture = (e: Event) => {
      if (performance.now() - lastSwipe < 350) {
        e.stopPropagation()
        e.preventDefault()
      }
    }

    container.addEventListener('pointerdown', onDown, { passive: true })
    container.addEventListener('pointermove', onMove, { passive: true })
    container.addEventListener('pointerup', onUp, { passive: true })
    container.addEventListener('pointercancel', onUp, { passive: true })
    container.addEventListener('click', onClickCapture, true)
    return () => {
      container.removeEventListener('pointerdown', onDown)
      container.removeEventListener('pointermove', onMove)
      container.removeEventListener('pointerup', onUp)
      container.removeEventListener('pointercancel', onUp)
      container.removeEventListener('click', onClickCapture, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, totalPanels])

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return
    if (zoom) return // lightbox handles keys while enlarged

    const handleKeyDown = (e: KeyboardEvent) => {
      if (closingRef.current) return
      if (e.key === 'Escape') {
        e.preventDefault()
        closeRequestRef.current()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        showPanel(currentRef.current + 1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        showPanel(currentRef.current - 1)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, totalPanels, zoom])

  return (
    <div
      ref={rootRef}
      id="project-viewer-modal"
      className={`project-viewer fixed inset-0 min-h-[100dvh] z-50 flex flex-col overflow-hidden bg-void transition-[opacity,visibility] duration-300 ${
        isOpen ? `visible opacity-100 ${isClosing ? 'pointer-events-none' : ''}` : 'invisible pointer-events-none opacity-0'
      }`}
      data-project-viewer-open={isOpen ? 'true' : 'false'}
      aria-modal="true"
      role="dialog"
      aria-label="Project details viewer"
      data-lenis-prevent
    >
      <style>{LANDSCAPE_CSS}</style>

      {/* Ambient background blur (theme-aware, sits behind everything) */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        aria-hidden="true"
        style={{ background: 'radial-gradient(circle 55vmax at 0% 0%, rgb(var(--accent) / .24) 0%, rgb(var(--accent) / .15) 18%, rgb(var(--accent) / .075) 36%, rgb(var(--accent) / .026) 55%, transparent 74%)' }}
      />

      {/* Top bar: Close (left) + project number (centre). Lives OUTSIDE the scrolling track, so it never moves. */}
      <header className="pv-header relative z-20 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3 sm:px-6 md:pointer-events-none md:absolute md:inset-x-0 md:top-0 md:px-12 md:py-6 lg:px-20">
        <div className="justify-self-start">
          <button
            type="button"
            onClick={beginClose}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHoverClose(true) }}
            onPointerLeave={() => setHoverClose(false)}
            onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setHoverClose(true) }}
            onBlur={() => setHoverClose(false)}
            data-magnetic
            className={`pointer-events-auto glass glass-pill flex h-10 cursor-pointer items-center text-xs sm:text-sm text-mist transition-all duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-white md:border md:border-white/20 md:bg-[#080c1a]/90 md:shadow-2xl ${
              closeExpanded ? 'px-[13px] md:px-4' : 'px-[13px]'
            }`}
            aria-label="Close project viewer"
          >
            <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
            </svg>
            <span
              className={`inline-flex items-center gap-2 overflow-hidden whitespace-nowrap transition-all duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                closeExpanded
                  ? 'ml-0 max-w-0 opacity-0 md:ml-2 md:max-w-[12rem] md:opacity-100'
                  : 'ml-0 max-w-0 opacity-0'
              }`}
            >
              <span>Close</span>
              <kbd className="hidden rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-frost xl:inline-block">Esc</kbd>
            </span>
          </button>
        </div>

        <span className="pointer-events-auto glass glass-pill flex h-10 select-none items-center whitespace-nowrap px-4 text-xs sm:text-sm font-medium text-frost md:border md:border-white/20 md:bg-[#080c1a]/90 md:shadow-2xl">
          {activeIdx < projects.length ? `Project ${activeIdx + 1} of ${projects.length}` : 'Conclusion'}
        </span>

        {/* empty cell keeps the project number perfectly centred */}
        <div aria-hidden="true" />
      </header>

      {/* Show credential: top-right. Sits above the enlarged-image overlay, so it stays visible and clickable. */}
      <div className="pv-cred pointer-events-none absolute right-4 top-3 z-40 sm:right-6 md:right-12 md:top-6 lg:right-20">
        <a
          href={credentialUrl || undefined}
          target="_blank"
          rel="noreferrer noopener"
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHoverCred(true) }}
          onPointerLeave={() => setHoverCred(false)}
          onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setHoverCred(true) }}
          onBlur={() => setHoverCred(false)}
          data-magnetic
          tabIndex={credentialUrl ? 0 : -1}
          aria-hidden={!credentialUrl}
          aria-label={`Show credential for ${projects[activeIdx]?.title ?? 'this project'}, opens in a new tab`}
          className={`glass glass-pill flex h-10 items-center whitespace-nowrap text-xs font-medium text-frost transition-all ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-white sm:text-sm md:border md:border-white/20 md:bg-[#080c1a]/90 md:shadow-2xl ${
            zoom ? 'duration-[2600ms]' : 'duration-[1500ms]'
          } ${
            zoom ? 'px-4' : credExpanded ? 'px-3 md:px-4' : 'px-3'
          } ${
            credentialUrl
              ? 'pointer-events-auto opacity-100'
              : 'pointer-events-none opacity-0'
          }`}
        >
          <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
            />
          </svg>
          <span
            className={`overflow-hidden whitespace-nowrap transition-all ease-[cubic-bezier(0.22,1,0.36,1)] ${
              zoom ? 'duration-[2600ms]' : 'duration-[1500ms]'
            } ${
              zoom
                ? 'ml-2 max-w-[12rem] opacity-100'
                : credExpanded
                  ? 'ml-0 max-w-0 opacity-0 md:ml-2 md:max-w-[12rem] md:opacity-100'
                  : 'ml-0 max-w-0 opacity-0'
            }`}
          >
            Show credential
          </span>
        </a>
      </div>

      {/* Stacked detail panels. Next / Prev, the wheel, the arrow keys and a swipe slide them left / right. */}
      <div
        ref={containerRef}
        className="relative z-10 min-h-0 w-full flex-1 overflow-hidden"
        style={{ touchAction: 'pan-y' }}
      >
        {projects.map((p, i) => (
          <section
            key={p.title}
            ref={(el) => { panelRefs.current[i] = el }}
            className="pv-panel absolute inset-0 flex h-full w-full min-w-0 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 pt-5 pb-10 sm:px-8 md:px-12 md:pt-24 md:pb-24 lg:overflow-y-hidden lg:px-20 lg:py-0"
            aria-hidden={activeIdx !== i}
            aria-label={`${p.title} details`}
          >
            <div className="pv-grid mx-auto my-auto grid w-full max-w-7xl items-start gap-8 lg:my-0 lg:h-full lg:grid-cols-12 lg:grid-rows-1 lg:items-stretch lg:gap-14">
              {/* Left Column: Details. On desktop ONLY this column scrolls (text), the image stays put. */}
              <TextScroller>
                <div className="pv-textinner project-detail-content lg:my-auto">
                  <p className="pv-kicker text-xs sm:text-sm font-medium tracking-wide uppercase text-neon-soft">
                    {p.year} &bull; {p.role}
                  </p>
                  <h2 className="pv-title mt-2 text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-display font-bold leading-tight text-white">
                    {p.title}
                  </h2>
                  <p className="pv-desc mt-5 text-base sm:text-lg text-mist leading-relaxed">
                    {p.description}
                  </p>

                  {p.highlights && p.highlights.length > 0 && (
                    <div className="pv-hl mt-6 space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-neon-soft">Key Highlights</h3>
                      <ul className="space-y-2 text-sm sm:text-base text-mist" aria-label="Key highlights">
                        {p.highlights.map((h, hi) => (
                          <li key={hi} className="flex items-start gap-2.5">
                            <span className="mt-2 h-1.5 w-1.5 rounded-full bg-neon shrink-0" aria-hidden="true" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="pv-chips mt-6">
                    <ul className="flex flex-wrap gap-2" aria-label="Tech stack">
                      {p.stack.map((s) => (
                        <li key={s} className="rounded-full border border-white/15 bg-white/[0.07] px-3.5 py-1 text-xs sm:text-sm text-frost">
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {p.link && (
                    <div className="pv-link mt-8 flex flex-wrap items-center gap-4">
                      <a
                        href={p.link}
                        target="_blank"
                        rel="noreferrer noopener"
                        data-magnetic
                        className="btn"
                      >
                        <span>Visit project</span>
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                        <span className="sr-only"> {p.title}, opens in a new tab</span>
                      </a>
                    </div>
                  )}
                </div>
              </TextScroller>

              {/* Right Column: Visual. Fixed on desktop, centred between the top bar and the nav bar. */}
              <div className="pv-visual-col relative order-1 mx-auto w-full md:max-w-xl lg:order-2 lg:col-span-6 lg:mx-0 lg:flex lg:h-full lg:min-h-0 lg:max-w-none lg:flex-col lg:items-center lg:justify-center lg:pb-24 lg:pt-24">
                <GlassCard
                  tilt
                  smooth
                  className={`certificate-detail-flip-target viewer-visual group relative aspect-[4/3] lg:aspect-[16/10] w-full shrink-0 overflow-hidden bg-[#0a0d1f] !rounded-3xl p-0 shadow-2xl border border-white/20 ${
                    p.image ? 'cursor-zoom-in' : ''
                  } ${zoom?.idx === i ? 'opacity-0' : ''}`}
                  data-cursor
                  role={p.image ? 'button' : undefined}
                  tabIndex={p.image ? 0 : undefined}
                  aria-label={p.image ? `Enlarge ${p.title} screenshot` : undefined}
                  onClick={(e) => p.image && openZoom(p, i, e.currentTarget)}
                  onKeyDown={(e) => {
                    if (p.image && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      openZoom(p, i, e.currentTarget)
                    }
                  }}
                >
                  <ProjectArt p={p} />
                </GlassCard>
                {p.image && (
                  <p
                    aria-hidden="true"
                    className="pv-caption mt-3 w-full select-none text-center text-xs font-medium tracking-wide text-mist/70 pointer-events-none"
                    style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
                  >
                    Click the image to enlarge
                  </p>
                )}
              </div>
            </div>
          </section>
        ))}

        {/* Final Closing Panel (static on tablet / desktop) */}
        <section
          ref={(el) => { panelRefs.current[projects.length] = el }}
          className="pv-close absolute inset-0 flex h-full w-full min-w-0 items-center justify-center overflow-x-hidden overflow-y-auto px-4 pt-5 pb-10 sm:px-8 md:overflow-y-hidden md:px-12 md:pt-20 md:pb-24"
          aria-hidden={activeIdx !== projects.length}
          aria-label="Contact and conclusion"
        >
          <GlassCard className="pv-close-card mx-auto max-w-2xl w-full p-8 sm:p-12 text-center border border-white/20 my-auto">
            <span className="inline-block rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-semibold tracking-wider uppercase text-neon-soft">
              Next Step
            </span>
            <h2 className="mt-5 text-3xl sm:text-4xl md:text-5xl font-display font-bold text-white">
              Interested in working together?
            </h2>
            <p className="mt-4 text-base sm:text-lg text-mist leading-relaxed">
              I am open to design engineering roles, high-craft freelance projects, and creative collaborations.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={onContact}
                data-magnetic
                className="btn !py-3.5 px-7"
              >
                Get in touch
              </button>
              <button
                type="button"
                onClick={beginClose}
                data-magnetic
                className="btn btn-ghost !py-3.5 px-6"
              >
                Back to all projects
              </button>
            </div>
          </GlassCard>
        </section>
      </div>

      <footer className="pv-footer relative shrink-0 md:absolute md:inset-x-0 md:bottom-6 z-20 px-4 lg:px-20 pointer-events-none pb-4 md:pb-0">
        <div className="pv-footer-inner mx-auto w-full max-w-7xl lg:grid lg:grid-cols-12 lg:gap-14">
          <div
            className={`viewer-controls-bar pv-controls w-full flex items-center justify-center gap-3 ${
              activeIdx === projects.length
                ? 'pv-controls-centered lg:col-span-12'
                : 'pv-controls-right lg:col-span-12'
            }`}
          >
            {/* Carousel navigation bar */}
            <nav
              aria-label="Viewer carousel navigation"
              className="pointer-events-auto glass glass-pill flex h-10 items-center gap-2 sm:gap-3 p-1.5 bg-[#080c1a]/90 border border-white/20 shadow-2xl"
            >
              <button
                type="button"
                onClick={goPrev}
                disabled={activeIdx === 0}
                data-magnetic
                className="rounded-full px-3 py-1 text-xs sm:text-sm font-medium text-mist hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
                aria-label="Previous project"
              >
                &larr; Prev
              </button>

              <ViewerScrubber
                total={totalPanels}
                active={activeIdx}
                onSelect={showPanel}
                labelFor={(i) => (i < projects.length ? `${i + 1} / ${projects.length}` : 'Conclusion')}
              />

              <button
                type="button"
                onClick={goNext}
                disabled={activeIdx === totalPanels - 1}
                data-magnetic
                className="rounded-full px-3 py-1 text-xs sm:text-sm font-medium text-mist hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
                aria-label="Next project"
              >
                Next &rarr;
              </button>
            </nav>
          </div>
        </div>
      </footer>

      {zoom && (
        <ImageLightbox
          zoom={zoom}
          closeRequest={closeZoomReq}
          onClosed={() => {
            setZoom(null)
            if (zoomPushedRef.current) {
              zoomPushedRef.current = false
              isProgrammaticBack.current = true
              history.back()
            }
          }}
        />
      )}
    </div>
  )
}

successfully downloaded text file (SHA: c11c47bff85eb40c160d78d4e2dd437070e16874)