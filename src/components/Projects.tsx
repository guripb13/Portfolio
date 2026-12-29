import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap, useGSAP } from '../lib/gsap'
import { captureCertificateFlipState, type CertificateFlipState } from '../lib/certificateFlip'
import { resume } from '../data/resume'
import ProjectArt from './ProjectArt'
import { setHoveredProject } from '../lib/backdropStore'
import { useReducedMotion } from '../lib/useMedia'
import { getLite } from '../lib/liteMode'
import { useCertificateGate } from '../lib/siteLoad'

interface ProjectsProps {
  onOpenProject?: (index: number, flipState?: CertificateFlipState) => void
  syncActiveIndex?: number | null
}

/* ───────── Carousel settings (all screen sizes) ───────── */
const SIDE_SCALE = 0.78   // neighbour cards are this much smaller than the centre card
const SIDE_OPACITY = 0.55 // opacity of the first neighbours (1 = solid, lower = more see-through)
const SIDE_STEP = 0.82    // how far the first neighbour sits from the centre, in card widths (also = 1 card of dragging)
const FAR_STEP = 0.55     // every card further out
const DRAG_START = 6      // px of mouse movement before a press turns into a drag
const EDGE_RESIST = 0.35  // dragging past the first / last card only moves this fraction
const FLING_MS = 260      // how far a fast flick keeps travelling (in ms of its speed)
const MAX_FLING = 3       // one flick can carry at most this many certificates
const FAST_TICKS = 4      // this many wheel ticks inside ~400 ms counts as a fast spin: the page scrolls, not the carousel
const SPRING = 13         // how snappy the cards settle (higher = faster, always smooth: it is a critically damped spring)

const ArrowIcon = ({ dir }: { dir: 'l' | 'r' }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dir === 'l' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
  </svg>
)

/* Scrubber geometry (px). Dots sit `pitch` apart. Where the blue bar is, ONE gap of `open` px is opened in the row:
 * dots left of the bar shift left by half of it, dots right of it shift right by half, and the dots at the bar's own slot
 * slide across smoothly. Away from the bar the spacing stays exactly `pitch`. The bar moves on the unshifted scale.
 * Touch / narrow screens get roomier dots, a bigger bar and a taller rail so everything is easy to hit with a finger. */
interface ScrubGeo {
  touch: boolean
  pitch: number   // distance between two dots
  open: number    // width of the gap opened at the blue bar
  barHalf: number // half the width of the blue bar
  pad: number     // grab room on each side of the first / last dot
  grab: number    // pressing within this distance of the bar's centre grabs the bar itself
  dot: number     // dot diameter
  rail: number    // height of the whole touch area
}
const GEO_DESKTOP: ScrubGeo = { touch: false, pitch: 12, open: 26, barHalf: 14, pad: 32, grab: 24, dot: 6, rail: 48 }
const GEO_TOUCH: ScrubGeo = { touch: true, pitch: 20, open: 38, barHalf: 18, pad: 24, grab: 40, dot: 8, rail: 56 }
const MIN_PITCH = 9 // the dots never get closer than this, even when there are many certificates on a small screen

/** Picks the geometry for this device and shrinks the pitch only if the row would not fit the available width. */
const fitGeo = (touch: boolean, avail: number, max: number): ScrubGeo => {
  const base = touch ? GEO_TOUCH : GEO_DESKTOP
  const fit = max > 0 ? (avail - base.pad * 2) / max : base.pitch
  const pitch = Math.max(MIN_PITCH, Math.min(base.pitch, fit))
  return { ...base, pitch, open: base.open * (pitch / base.pitch) }
}

const dotX = (i: number, pos: number, g: ScrubGeo) => {
  const k = (Math.max(-1, Math.min(1, i - pos)) + 1) / 2 // 0 = far left of the bar, 1 = far right, smooth in between
  return i * g.pitch + g.open * (k * k * (3 - 2 * k) - 0.5)
}

/**
 * Horizontal certificate flow that scrolls like a scroll bar.
 * - Hold the left mouse button (or swipe with a finger) and drag: the certificates follow the pointer, as far as you drag. Let go and the nearest one settles in the centre (a fast flick carries on further).
 * - The centre card is the certificate (image fills the card, its name at the bottom). "Click the certificate to view details" sits right under it.
 * - A round arrow sits at the left / right edge. It is hidden when there is no certificate on that side.
 * - The neighbour cards are see-through (not darker), so they seem to sit behind the centre card; the left and right ends fade and blur softly.
 * - The last card of the flow is "View all certificates". Clicking anywhere on it opens the full viewer from the start.
 */
function CertCarousel({ onOpenProject, syncActiveIndex }: ProjectsProps) {
  const projects = resume.projects
  const total = projects.length + 1 // every certificate + the closing "view all" card
  const LAST = projects.length
  const MAX = total - 1
  // Only the OS "reduce motion" setting turns the drag / settle animation off. The site's Animations button must never make the certificates jump instead of glide.
  const reduced = useReducedMotion()
  const released = useCertificateGate()

  // React only needs to know WHICH card is in the centre. Every frame of the movement is written straight to the cards
  // (one spring, below), so fast flicks and grabbing a moving carousel never cause re-renders or jumps.
  const [active, setActive] = useState(0)
  const [dragging, setDragging] = useState(false)

  const stageRef = useRef<HTMLDivElement>(null)
  const cardEls = useRef<(HTMLDivElement | null)[]>([])
  const activeRef = useRef(0)
  const suppress = useRef(false)               // swallow the click that follows a drag
  const dotEls = useRef<(HTMLSpanElement | null)[]>([])
  const thumbRef = useRef<HTMLSpanElement>(null)   // the blue bar of the scrubber under the carousel
  const trackRef = useRef<HTMLDivElement>(null)    // the line the dots and the blue bar sit on
  const hintRef = useRef<HTMLDivElement>(null)     // the block under the cards: its width is what the scrubber has to fit in
  const rail = useRef({ down: false, offset: 0, last: 0 })
  const [scrubbing, setScrubbing] = useState(false)
  const [geo, setGeo] = useState<ScrubGeo>(GEO_DESKTOP)
  const geoRef = useRef(geo)
  geoRef.current = geo
  const firstRun = useRef(true)
  // pos: where the cards visually are (fractional while moving, 1.5 = halfway between card 1 and 2)
  // target: where they are heading, vel: speed in cards per second, dragPos: where the finger wants them
  const m = useRef({ pos: 0, vel: 0, target: 0, dragPos: 0, dragging: false, running: false })
  const drag = useRef({ down: false, moved: false, startX: 0, startPos: 0, pitch: 1, samples: [] as { x: number; t: number }[] })

  const clamp = (v: number) => Math.max(0, Math.min(MAX, v))
  const onLast = active === LAST

  const openProject = (index: number, certificateIndex?: number) => {
    let flipState: CertificateFlipState | undefined
    if (certificateIndex !== undefined) {
      const source = stageRef.current?.querySelector<HTMLElement>(`.certificate-grid-flip-target[data-flip-id="cert-${certificateIndex}"]`)
      if (source) flipState = captureCertificateFlipState(source) ?? undefined
    }
    onOpenProject?.(index, flipState)
  }

  /** Where one card sits, from its (fractional) distance to the centre. */
  const placeCard = (el: HTMLElement, offset: number) => {
    const abs = Math.abs(offset)
    const sign = Math.sign(offset)
    const dist = abs <= 1 ? abs * SIDE_STEP : SIDE_STEP + (abs - 1) * FAR_STEP
    const scale = abs <= 1 ? 1 - abs * (1 - SIDE_SCALE) : Math.max(SIDE_SCALE - (abs - 1) * 0.14, 0.5)
    // Neighbours get see-through (not darker): they look like they sit behind the centre card
    const opacity = abs <= 1 ? 1 - abs * (1 - SIDE_OPACITY) : Math.max(0, SIDE_OPACITY * (1 - (abs - 1) / 0.8))
    el.style.transform = `translate(-50%, -50%) translateX(calc(var(--w) * ${sign * dist})) scale(${scale})`
    el.style.opacity = String(opacity)
    el.style.zIndex = String(Math.round(50 - abs * 10))
    el.style.pointerEvents = abs < 1.5 ? 'auto' : 'none'
  }
  const layout = (pos: number) => {
    cardEls.current.forEach((el, i) => { if (el) placeCard(el, i - pos) })
    const g = geoRef.current
    const cp = clamp(pos)
    if (thumbRef.current) thumbRef.current.style.left = `${cp * g.pitch}px`
    dotEls.current.forEach((el, i) => {
      if (!el) return
      const x = dotX(i, cp, g)
      el.style.transform = `translate(${x.toFixed(2)}px,-50%)`
      // a dot the bar is passing over fades out instead of peeking out from under its edge
      el.style.opacity = String(Math.max(0, Math.min(1, (Math.abs(x - cp * g.pitch) - (g.barHalf - 2)) / 6)))
    })
    const a = Math.round(clamp(pos))
    if (a !== activeRef.current) {
      activeRef.current = a
      setActive(a)
    }
  }

  /** One animation loop for everything: follows the finger while dragging, then a critically damped spring settles on the target. */
  const tick = (_t: number, dtMs: number) => {
    const s = m.current
    const dt = Math.min(dtMs / 1000, 0.05)
    if (s.dragging) {
      const before = s.pos
      s.pos += (s.dragPos - s.pos) * (1 - Math.exp(-dt * 40)) // almost direct, only takes the roughness out
      s.vel = dt > 0 ? (s.pos - before) / dt : 0
    } else {
      const w = SPRING
      const x = s.pos - s.target
      const e = Math.exp(-w * dt)
      const k = s.vel + w * x
      s.pos = s.target + (x + k * dt) * e
      s.vel = (s.vel - k * w * dt) * e
      if (Math.abs(s.pos - s.target) < 0.0005 && Math.abs(s.vel) < 0.005) {
        s.pos = s.target
        s.vel = 0
        stop()
      }
    }
    layout(s.pos)
  }
  // The ticker gets ONE permanent function that always calls the latest tick, so start / stop can never leave a stale copy behind
  const tickRef = useRef(tick)
  tickRef.current = tick
  const stableTick = useRef((t: number, dt: number) => tickRef.current(t, dt)).current
  const start = () => {
    if (m.current.running) return
    m.current.running = true
    gsap.ticker.add(stableTick)
  }
  const stop = () => {
    if (!m.current.running) return
    m.current.running = false
    gsap.ticker.remove(stableTick)
  }

  /** Moves to card `i` from wherever the cards are right now (also when they are still moving). */
  const go = (i: number) => {
    const s = m.current
    s.target = clamp(Math.round(i))
    s.dragging = false
    if (reduced) {
      s.pos = s.target
      s.vel = 0
      layout(s.pos)
      return
    }
    start()
  }
  /** One card further, counted from where the carousel is heading: quick repeated clicks move several cards. */
  const step = (d: number) => go(Math.round(m.current.target) + d)

  useEffect(() => () => stop(), []) // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Mouse wheel / trackpad over the carousel: one scroll "click" moves exactly one certificate ──
   * Scroll down / right = next, up / left = previous. A burst of wheel events (a trackpad flick, a fast wheel) is
   * counted as ONE step, then the carousel waits a moment, so it never races through the whole row. At the first / last
   * certificate there is nothing further to scroll to, so the wheel is left alone and the page scrolls on as usual. */
  const stepRef = useRef(step)
  stepRef.current = step
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const w = { acc: 0, last: 0, until: 0, fastUntil: 0 }
    const ticks: number[] = [] // timestamps of recent wheel events, to measure how fast the wheel is being spun
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented) return // pinch-zoom / already handled
      if (drag.current.moved || rail.current.down) return // a drag is in progress
      let d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (!d) return
      if (e.deltaMode === 1) d *= 16
      else if (e.deltaMode === 2) d *= 400
      const now = performance.now()
      // Many ticks in a short time = a hard, fast spin: the carousel must not drift sideways. Freeze its glide, snap to the
      // nearest certificate, and give the wheel back to the page (the event is not prevented, so the page scrolls down/up).
      while (ticks.length && now - ticks[0] > 400) ticks.shift()
      ticks.push(now)
      if (ticks.length >= FAST_TICKS) w.fastUntil = now + 500
      if (now < w.fastUntil) {
        const s = m.current
        if (s.running) {
          s.target = clamp(Math.round(s.pos))
          s.vel = 0
          stop()
          layout(s.pos)
        }
        w.acc = 0
        return
      }
      const dir = d > 0 ? 1 : -1
      const next = Math.round(m.current.target) + dir
      if (next < 0 || next > MAX) return // end of the row: the page scrolls
      e.preventDefault()
      e.stopPropagation() // the smooth-scroll library listens on the window: it must not also move the page
      if (now < w.until) return
      if (now - w.last > 160) w.acc = 0
      w.last = now
      w.acc += d
      if (Math.abs(w.acc) < 40) return
      w.acc = 0
      w.until = now + 420
      stepRef.current(dir)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [MAX])

  // Pick the scrubber geometry: roomy on touch / narrow screens, compact with a mouse. Shrinks only if the dots would not fit the width.
  useLayoutEffect(() => {
    const el = hintRef.current
    const mq = window.matchMedia('(pointer: coarse), (max-width: 767px)')
    const update = () => {
      const next = fitGeo(mq.matches, el?.clientWidth || window.innerWidth, MAX)
      setGeo((g) => (g.touch === next.touch && Math.abs(g.pitch - next.pitch) < 0.05 ? g : next))
    }
    update()
    const ro = el && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    if (el) ro?.observe(el)
    mq.addEventListener?.('change', update)
    return () => {
      ro?.disconnect()
      mq.removeEventListener?.('change', update)
    }
  }, [MAX])

  // First placement of the cards (before the first paint), and again whenever the scrubber geometry changes
  useLayoutEffect(() => { layout(m.current.pos) }, [total, geo]) // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (syncActiveIndex === null || syncActiveIndex === undefined) return
    // The grid is behind the viewer; jump directly so Close never captures a mid-movement position.
    const s = m.current
    stop()
    s.dragging = false
    s.target = s.pos = clamp(Math.round(syncActiveIndex))
    s.vel = 0
    layout(s.pos)
  }, [syncActiveIndex]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tell the page backdrop which certificate is in the centre. Waits until the carousel has stopped changing,
  // so a fast scroll past many certificates does not restart the backdrop picture for every card.
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    const id = window.setTimeout(() => setHoveredProject(active < LAST ? active : null), 160)
    return () => window.clearTimeout(id)
  }, [active, LAST])

  // A light tick on phones each time the bar crosses a certificate while it is being dragged
  useEffect(() => {
    if (rail.current.down && geoRef.current.touch) navigator.vibrate?.(6)
  }, [active])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1) }
    else if (e.key === 'Home') { e.preventDefault(); go(0) }
    else if (e.key === 'End') { e.preventDefault(); go(MAX) }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault()
      openProject(active < LAST ? active : 0, active < LAST ? active : undefined)
    }
  }

  /* ── Drag to scroll (mouse, pen and touch) ── */
  /** Past the first / last card the carousel stretches only a little, then springs back. */
  const rubber = (v: number) => (v < 0 ? v * EDGE_RESIST : v > MAX ? MAX + (v - MAX) * EDGE_RESIST : v)

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const card = stageRef.current?.querySelector<HTMLElement>('[data-card]')
    const d = drag.current
    d.down = true
    d.moved = false
    d.startX = e.clientX
    d.startPos = m.current.pos
    d.pitch = Math.max((card?.offsetWidth ?? 500) * SIDE_STEP, 1) // pixels of dragging that equal one certificate
    d.samples = [{ x: e.clientX, t: performance.now() }]
    suppress.current = false
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d.down) return
    const s = m.current
    if (!d.moved) {
      if (Math.abs(e.clientX - d.startX) < DRAG_START) return
      d.moved = true
      // Grab the carousel exactly where it visually is (even in the middle of a movement): nothing jumps
      d.startX = e.clientX
      d.startPos = s.pos
      s.dragging = true
      s.dragPos = s.pos
      s.vel = 0
      setDragging(true)
      stageRef.current?.setPointerCapture?.(e.pointerId)
      start()
    }
    d.samples.push({ x: e.clientX, t: performance.now() })
    if (d.samples.length > 8) d.samples.shift()
    s.dragPos = rubber(d.startPos - (e.clientX - d.startX) / d.pitch)
  }

  const finishDrag = (e: React.PointerEvent, cancelled: boolean) => {
    const d = drag.current
    if (!d.down) return
    d.down = false
    if (!d.moved) return
    stageRef.current?.releasePointerCapture?.(e.pointerId)
    suppress.current = true

    // Speed of the last ~100 ms decides how far a flick carries on
    const now = performance.now()
    const recent = d.samples.filter((q) => now - q.t < 100)
    let v = 0
    if (!cancelled && recent.length > 1) {
      const first = recent[0]
      const last = recent[recent.length - 1]
      v = (last.x - first.x) / Math.max(last.t - first.t, 1) // px per ms
    }
    const s = m.current
    const from = Math.round(clamp(s.pos))
    const projected = s.pos - (v * FLING_MS) / d.pitch
    const target = clamp(Math.max(from - MAX_FLING, Math.min(from + MAX_FLING, Math.round(projected))))
    setDragging(false)
    s.dragging = false
    s.target = target
    s.vel = Math.max(-14, Math.min(14, (-v * 1000) / d.pitch)) // keep the speed of the hand: the spring carries on from it
    if (reduced) { s.pos = target; s.vel = 0; layout(s.pos) } else start()
  }

  /* ── Scrubber under the carousel: drag the blue bar (or anywhere on the rail), tap a dot to jump ── */
  const scrubTo = (x: number) => {
    const box = trackRef.current?.getBoundingClientRect()
    if (!box) return
    // Measured in dot pitches (not in track widths), so the bar always lines up with the dots, whatever the rail's width
    const f = clamp((x + rail.current.offset - box.left) / geoRef.current.pitch)
    rail.current.last = f
    const s = m.current
    if (reduced) { s.pos = f; s.vel = 0; layout(f); return }
    s.dragging = true
    s.dragPos = f
    start()
  }
  const onRailDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const r = rail.current
    const g = geoRef.current
    const thumb = thumbRef.current?.getBoundingClientRect()
    // A finger is far less precise than a mouse: give the bar a bigger grab zone for touch and pen
    const grab = e.pointerType === 'mouse' ? g.grab : Math.max(g.grab, GEO_TOUCH.grab)
    // Grabbing the bar itself keeps it under the pointer (no jump); anywhere else it moves to the pointer
    const cx = thumb ? thumb.left + thumb.width / 2 : e.clientX
    if (Math.abs(e.clientX - cx) <= grab) {
      r.offset = cx - e.clientX
    } else {
      // Pressed beside the bar: take the dot that is really under the finger (the dots are shifted around the bar),
      // and carry on from there if the finger keeps moving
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
  const onRailMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rail.current.down) scrubTo(e.clientX)
  }
  const onRailUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = rail.current
    if (!r.down) return
    r.down = false
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    setScrubbing(false)
    go(Math.round(r.last)) // settle on the nearest card
  }
  const onRailKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); step(1) }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); step(-1) }
    else if (e.key === 'Home') { e.preventDefault(); go(0) }
    else if (e.key === 'End') { e.preventDefault(); go(MAX) }
  }

  const arrowBase =
    'cert-arrow absolute top-1/2 z-[60] grid size-10 -translate-y-1/2 place-items-center rounded-full backdrop-blur-md transition-all duration-300 hover:scale-110 md:size-12 lg:size-14'

  return (
    <div className="work-desktop">
      {/* ── The horizontal flow ── */}
      <div
        ref={stageRef}
        className={`work-stage relative isolate z-0 -mx-4 select-none [--h:clamp(19rem,46svh,24rem)] [--w:min(72vw,22rem)] sm:-mx-6 sm:[--w:min(60vw,26rem)] md:-mx-10 md:[--h:clamp(19rem,50svh,27rem)] md:[--w:min(52vw,30rem)] lg:-mx-24 lg:[--w:clamp(26rem,42vw,36rem)] ${
          dragging ? 'cursor-grabbing [&_*]:!cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ height: 'calc(var(--h) + 3rem)', touchAction: 'pan-y' }}
        tabIndex={0}
        role="group"
        aria-roledescription="carousel"
        aria-label="Certificates and simulations. Drag sideways or use the left and right arrow keys to scroll."
        onKeyDown={onKey}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
      >
        {/* Cards. Taller than the stage so shadows are not cut; the sides fade out softly (mask) */}
        <div className="cert-track pointer-events-none absolute inset-x-0 -bottom-20 -top-20 [overflow-x:clip]">
        {Array.from({ length: total }, (_, id) => {
          const isCenter = id === active
          const isLast = id === LAST
          const p = isLast ? null : projects[id]

          const onCardClick = () => {
            if (suppress.current) { suppress.current = false; return }
            if (isCenter) openProject(isLast ? 0 : id, isLast ? undefined : id) // the "View all" card opens the viewer at the first certificate
            else if (Math.abs(id - active) === 1) go(id)
          }

          return (
            <div
              key={id}
              ref={(el) => { cardEls.current[id] = el }}
              data-card
              data-cursor-hide
              onClick={onCardClick}
              data-cursor={Math.abs(id - active) <= 1 ? '' : undefined}
              aria-hidden={isCenter ? undefined : true}
              role={isCenter && !isLast ? 'button' : undefined}
              aria-label={isCenter && !isLast ? `View ${p!.title}. Certificate ${id + 1} of ${projects.length}.` : undefined}
              data-center={isCenter ? 'true' : 'false'}
              className="cert-card absolute left-1/2 top-1/2 flex h-[var(--h)] w-[var(--w)] flex-col overflow-hidden rounded-[2rem] border [&_img]:pointer-events-none [&_img]:select-none"
              style={{
                // position, opacity and stacking are written by the spring (placeCard); only the look is set here
                transition: 'box-shadow 550ms ease, border-color 550ms ease',
                willChange: 'transform',
                cursor: isCenter && isLast && !dragging ? 'pointer' : undefined,
                background: 'var(--color-deep)',
                borderColor: isCenter ? 'rgb(var(--accent) / .55)' : 'rgb(var(--accent) / .25)',
                boxShadow: isCenter
                  ? '0 30px 70px -26px rgb(0 0 0 / .75), 0 0 0 1px rgb(255 255 255 / .05), -18px -18px 70px -30px rgb(var(--accent) / .5)'
                  : 'none',
              }}
            >
              {isLast ? (
                /* ── Closing card: View all ── */
                <div className="cert-viewall relative flex min-h-0 flex-1 flex-col items-center justify-center gap-[clamp(.35rem,1.5svh,.9rem)] overflow-hidden px-6 py-[clamp(.75rem,3svh,1.75rem)] text-center">
                  <span className="cert-viewall-icon grid size-[clamp(2.5rem,7svh,4rem)] shrink-0 place-items-center rounded-full">
                    <svg viewBox="0 0 24 24" className="size-[45%]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="4" width="14" height="14" rx="2.5" />
                      <path d="M7 21h12a2 2 0 0 0 2-2V8" />
                      <path d="M7 9h6M7 13h4" />
                    </svg>
                  </span>
                  <h3 className="cert-viewall-title font-display text-[clamp(1.2rem,3.6svh,1.9rem)] font-bold leading-tight">View all certificates</h3>
                  <p className="cert-viewall-text max-w-[34ch] text-[clamp(.72rem,1.7svh,.875rem)] leading-snug">
                    Open every course and job simulation in full detail: what I learned, the skills used and the credentials.
                  </p>
                  <button
                    type="button"
                    data-cursor
                    tabIndex={isCenter ? 0 : -1}
                    onClick={(e) => { e.stopPropagation(); if (!suppress.current) openProject(0); suppress.current = false }}
                    className="cert-viewall-chip shrink-0 cursor-pointer rounded-full px-3 py-1 font-mono text-[clamp(.65rem,1.5svh,.75rem)] transition-transform duration-200 hover:scale-105"
                  >
                    {projects.length} certificates &amp; simulations
                  </button>
                  <button
                    type="button"
                    data-cursor
                    tabIndex={isCenter ? 0 : -1}
                    onClick={(e) => { e.stopPropagation(); if (!suppress.current) openProject(0); suppress.current = false }}
                    className="btn shrink-0 !px-6 !py-[clamp(.45rem,1.5svh,.8rem)] text-[clamp(.85rem,2svh,1rem)]"
                  >
                    View all
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                  </button>
                </div>
              ) : (
                /* ── Certificate card: the certificate is shown whole, mounted on a mat; issuer, date and title below ── */
                <div className="flex min-h-0 flex-1 flex-col px-2 pt-2">
                  <div className="cert-mat relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[1.5rem]">
                    {p!.image && released(p!.image) && <img src={p!.image} alt="" aria-hidden="true" draggable={false} className="cert-ambient absolute inset-0 h-full w-full scale-150 object-cover" />}
                    <span aria-hidden="true" className="cert-dots" />
                    <span aria-hidden="true" className="cert-mark cert-mark-tl" />
                    <span aria-hidden="true" className="cert-mark cert-mark-tr" />
                    <span aria-hidden="true" className="cert-mark cert-mark-bl" />
                    <span aria-hidden="true" className="cert-mark cert-mark-br" />

                    {p!.image ? (
                      released(p!.image) && (
                        /* The flip target wraps the picture exactly (no crop), so the open / close flight starts and ends on the real edges */
                        <div className="certificate-grid-flip-target cert-paper relative" data-flip-id={`cert-${id}`} data-flip-own-radius>
                          <img src={p!.image} alt={`${p!.title} certificate`} draggable={false} className="cert-shot block h-auto w-auto" />
                          <span aria-hidden="true" className="cert-sheen" />
                        </div>
                      )
                    ) : (
                      <div className="certificate-grid-flip-target absolute inset-0" data-flip-id={`cert-${id}`}>
                        <ProjectArt p={p!} />
                      </div>
                    )}
                  </div>

                  <div className="cert-foot">
                    <p className="cert-eyebrow flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
                      <span className="cert-issuer truncate">{p!.role}</span>
                      <span aria-hidden="true" className="cert-sep" />
                      <span className="cert-date shrink-0">{p!.year}</span>
                    </p>
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="line-clamp-2 font-display text-[1.0625rem] font-semibold leading-snug text-frost">{p!.title}</h3>
                      <span aria-hidden="true" className="cert-open">
                        <svg className="cert-open-a" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M8 7h9v9" /></svg>
                        <svg className="cert-open-b" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M8 7h9v9" /></svg>
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        </div>

        {/* Soft blur that grows toward the left and right edges: 4 thin layers give a smooth ramp with no visible line */}
        <div aria-hidden="true" className="cert-blur cert-blur-l"><span /><span /><span /><span /></div>
        <div aria-hidden="true" className="cert-blur cert-blur-r"><span /><span /><span /><span /></div>

        {/* Left arrow: hidden when there is no certificate on the left */}
        <button
          type="button"
          data-cursor
          aria-label="Previous certificate"
          aria-hidden={active === 0}
          tabIndex={active === 0 ? -1 : 0}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => step(-1)}
          className={`${arrowBase} left-3 md:left-5 ${active === 0 ? 'pointer-events-none scale-75 opacity-0' : 'opacity-100'}`}
        >
          <ArrowIcon dir="l" />
        </button>

        {/* Right arrow: hidden when there is no certificate on the right */}
        <button
          type="button"
          data-cursor
          aria-label={active === LAST - 1 ? 'Next: view all certificates' : 'Next certificate'}
          aria-hidden={active === MAX}
          tabIndex={active === MAX ? -1 : 0}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => step(1)}
          className={`${arrowBase} right-3 md:right-5 ${active === MAX ? 'pointer-events-none scale-75 opacity-0' : 'opacity-100'}`}
        >
          <ArrowIcon dir="r" />
        </button>
      </div>

      {/* ── Hint right under the centre card ── */}
      <div ref={hintRef} className="cert-hint mt-2 flex flex-col items-center gap-4">
        <button
          type="button"
          data-cursor
          disabled={onLast}
          onClick={() => { if (!onLast) openProject(active, active) }}
          className="cert-hint-btn group flex items-center gap-2 font-mono text-sm text-mist transition-colors enabled:hover:text-neon-soft disabled:cursor-default"
        >
          <span>{onLast ? 'Press the button to view all' : 'Click on the certificate to view details'}</span>
          {!onLast && (
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-1">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          )}
        </button>

        {/* Progress dots */}
        {/* Rail = the touch target. 48px tall with a mouse, 56px on touch (Google / Material recommend at least 48px). The blue bar is a draggable thumb. */}
        <div
          role="slider"
          data-cursor-hide
          tabIndex={0}
          aria-label="Choose a certificate"
          aria-orientation="horizontal"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={active + 1}
          aria-valuetext={active === LAST ? 'View all card' : `Certificate ${active + 1} of ${projects.length}`}
          onKeyDown={onRailKey}
          onPointerDown={onRailDown}
          onPointerMove={onRailMove}
          onPointerUp={onRailUp}
          onPointerCancel={onRailUp}
          // Rail is as wide as its dots need (one pitch per dot) plus grab room at each end
          style={{
            touchAction: 'pan-y',
            width: `${MAX * geo.pitch + geo.pad * 2}px`,
            maxWidth: '100%',
            height: `${geo.rail}px`,
            WebkitTapHighlightColor: 'transparent',
            WebkitTouchCallout: 'none',
          }}
          className="relative cursor-pointer select-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <div ref={trackRef} className="absolute inset-y-0" style={{ left: geo.pad, right: geo.pad }}>
            {Array.from({ length: total }, (_, i) => (
              <span
                key={i}
                ref={(el) => { dotEls.current[i] = el }}
                aria-hidden="true"
                className="cert-dot absolute top-1/2 rounded-full"
                style={{ width: geo.dot, height: geo.dot, left: -geo.dot / 2 }}
              />
            ))}
            <span
              ref={thumbRef}
              aria-hidden="true"
              style={{ width: geo.barHalf * 2 }}
              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-neon shadow-[0_0_14px_rgb(var(--accent)/.5)] transition-[height] duration-150 ${
                scrubbing
                  ? `${geo.touch ? 'h-5' : 'h-3.5'} cursor-grabbing`
                  : `${geo.touch ? 'h-3.5' : 'h-2.5'} cursor-grab`
              }`}
            >
              {/* Bubble above the bar while dragging: says which certificate it is on, and stays clear of the finger */}
              <span
                className={`cert-bubble pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[11px] leading-none transition-[opacity,transform] duration-150 ${
                  scrubbing ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
                }`}
                style={{ bottom: geo.touch ? 'calc(100% + 18px)' : 'calc(100% + 10px)' }}
              >
                {active === LAST ? 'View all' : `${active + 1} / ${projects.length}`}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ── Edge fade / blur masks ──
 * A straight (linear) fade shows a faint line where it starts, worst on dark backgrounds.
 * These masks use an eased "smoothstep" curve, so the fade starts and ends with no visible edge. */
const smooth = (t: number) => t * t * (3 - 2 * t)
const alpha = (a: number) => `rgb(0 0 0/${a.toFixed(3)})`

/** Cards fade to the page background over the outer 8% on each side. */
const TRACK_MASK = (() => {
  const FADE = 8, N = 12
  const st: string[] = []
  for (let i = 0; i <= N; i++) st.push(`${alpha(smooth(i / N))} ${((FADE * i) / N).toFixed(2)}%`)
  for (let i = 0; i <= N; i++) st.push(`${alpha(1 - smooth(i / N))} ${(100 - FADE + (FADE * i) / N).toFixed(2)}%`)
  return `linear-gradient(to right,${st.join(',')})`
})()

/** Blur layers: [blur px, fully on until %, gone at %]. Stacked, they make the blur grow smoothly toward the edge. */
const BLUR_LAYERS: [number, number, number][] = [[0.6, 45, 100], [1.2, 30, 80], [2.4, 15, 60], [4, 0, 40]]
const edgeMask = (dir: 'to right' | 'to left', solid: number, end: number) => {
  const N = 10
  const st = [`#000 0`, `#000 ${solid}%`]
  for (let i = 1; i <= N; i++) st.push(`${alpha(1 - smooth(i / N))} ${(solid + ((end - solid) * i) / N).toFixed(2)}%`)
  return `linear-gradient(${dir},${st.join(',')})`
}
const BLUR_CSS = (['l', 'r'] as const)
  .flatMap((side) =>
    BLUR_LAYERS.map(([blur, solid, end], i) => {
      const m = edgeMask(side === 'l' ? 'to right' : 'to left', solid, end)
      return `.cert-blur-${side} span:nth-child(${i + 1}){-webkit-backdrop-filter:blur(${blur}px);backdrop-filter:blur(${blur}px);-webkit-mask-image:${m};mask-image:${m}}`
    }),
  )
  .join('\n')

/** Colours that must follow the light / dark theme: the arrows, the "View all" cards and the soft fade at the carousel edges. */
const THEME_CSS = `
.cert-arrow{background:rgb(0 0 0/.45);color:#fff;border:1px solid rgb(255 255 255/.3);box-shadow:0 8px 24px -8px rgb(0 0 0/.6)}
.cert-arrow:hover{background:rgb(0 0 0/.62)}
html[data-theme="light"] .cert-arrow{background:rgb(255 255 255/.95);color:#0e1326;border-color:rgb(14 19 38/.16);box-shadow:0 10px 28px -10px rgb(14 19 38/.45)}
html[data-theme="light"] .cert-arrow:hover{background:#fff;color:#2563eb}

.cert-viewall{background:radial-gradient(circle 24rem at 50% 0%,rgb(var(--accent)/.4),transparent 70%),#0a0d1f}
.cert-viewall-bordered{border:1px solid rgb(255 255 255/.1)}
.cert-viewall-icon{color:var(--color-neon-soft);background:rgb(255 255 255/.1);border:1px solid rgb(255 255 255/.2)}
.cert-viewall-title{color:#fff}
@media (max-height:640px){.cert-viewall-text{display:none}}
.cert-viewall-text{color:rgb(255 255 255/.72)}
.cert-viewall-chip{color:rgb(255 255 255/.85);background:rgb(255 255 255/.1);border:1px solid rgb(255 255 255/.15)}
html[data-theme="light"] .cert-viewall{background:radial-gradient(circle 24rem at 50% 0%,rgb(var(--accent)/.2),transparent 70%),#eef3fd}
html[data-theme="light"] .cert-viewall-bordered{border-color:rgb(37 99 235/.2)}
html[data-theme="light"] .cert-viewall-icon{color:#2563eb;background:rgb(37 99 235/.1);border-color:rgb(37 99 235/.25)}
html[data-theme="light"] .cert-viewall-title{color:#0e1326}
html[data-theme="light"] .cert-viewall-text{color:rgb(14 19 38/.72)}
html[data-theme="light"] .cert-viewall-chip{color:rgb(14 19 38/.8);background:rgb(37 99 235/.08);border-color:rgb(37 99 235/.25)}

/* ── Scrubber: dots and the number bubble, readable in both themes ── */
.cert-dot{background:rgb(255 255 255/.25)}
.cert-bubble{background:rgb(8 12 28/.9);color:#fff;border:1px solid rgb(255 255 255/.18);box-shadow:0 8px 20px -8px rgb(0 0 0/.6)}
html[data-theme="light"] .cert-dot{background:rgb(14 19 38/.3)}
html[data-theme="light"] .cert-bubble{background:rgb(255 255 255/.97);color:#0e1326;border-color:rgb(37 99 235/.28);box-shadow:0 8px 20px -8px rgb(37 99 235/.45),0 1px 0 rgb(255 255 255/.9) inset}

/* ── Certificate card ── */
.cert-card{--foot:5.5rem;--pad:1.25rem}
.cert-mat{background:radial-gradient(120% 90% at 50% 0%,rgb(var(--accent)/.2),transparent 62%),#0b1024;box-shadow:inset 0 0 0 1px rgb(255 255 255/.07),inset 0 -24px 40px -28px rgb(0 0 0/.6);padding:var(--pad)}
.cert-ambient{opacity:.3;filter:blur(40px) saturate(1.3);pointer-events:none}
.cert-dots{position:absolute;inset:0;pointer-events:none;background:radial-gradient(rgb(255 255 255/.13) 1px,transparent 1.3px) 0 0/14px 14px;-webkit-mask-image:radial-gradient(ellipse at 50% 50%,#000 25%,transparent 78%);mask-image:radial-gradient(ellipse at 50% 50%,#000 25%,transparent 78%)}
.cert-mark{position:absolute;width:14px;height:14px;border:0 solid rgb(var(--accent)/.75);opacity:.3;pointer-events:none;transition:opacity 500ms ease,inset 500ms cubic-bezier(.22,.8,.2,1)}
.cert-mark-tl{top:.95rem;left:.95rem;border-top-width:1.5px;border-left-width:1.5px;border-top-left-radius:4px}
.cert-mark-tr{top:.95rem;right:.95rem;border-top-width:1.5px;border-right-width:1.5px;border-top-right-radius:4px}
.cert-mark-bl{bottom:.95rem;left:.95rem;border-bottom-width:1.5px;border-left-width:1.5px;border-bottom-left-radius:4px}
.cert-mark-br{bottom:.95rem;right:.95rem;border-bottom-width:1.5px;border-right-width:1.5px;border-bottom-right-radius:4px}
.cert-card[data-center="true"] .cert-mark{opacity:1}
.cert-card[data-center="true"] .cert-mark-tl{top:.6rem;left:.6rem}
.cert-card[data-center="true"] .cert-mark-tr{top:.6rem;right:.6rem}
.cert-card[data-center="true"] .cert-mark-bl{bottom:.6rem;left:.6rem}
.cert-card[data-center="true"] .cert-mark-br{bottom:.6rem;right:.6rem}

.cert-paper{border-radius:6px;box-shadow:0 18px 38px -14px rgb(0 0 0/.75),0 3px 8px -2px rgb(0 0 0/.45),0 0 0 1px rgb(255 255 255/.14)}
.cert-paper{transform-origin:50% 50%;transition:transform 650ms cubic-bezier(.22,.8,.2,1),opacity 650ms ease}
.cert-card[data-center="false"] .cert-paper{transform:scale(.78);opacity:.88}
.cert-shot{border-radius:inherit;max-height:calc(var(--h) - var(--foot) - .5rem - 2 * var(--pad));max-width:calc(var(--w) - 1rem - 2 * var(--pad))}
.cert-sheen{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none}
.cert-sheen::before{content:"";position:absolute;top:-20%;bottom:-20%;left:0;width:42%;background:linear-gradient(100deg,transparent,rgb(255 255 255/.38),transparent);transform:translateX(-150%) skewX(-14deg)}
.cert-card[data-center="true"] .cert-sheen::before{transform:translateX(330%) skewX(-14deg);transition:transform 1100ms cubic-bezier(.22,.8,.2,1) 280ms}

.cert-foot{display:flex;flex-direction:column;justify-content:center;gap:.4rem;flex-shrink:0;height:var(--foot);padding:.4rem .5rem .25rem}
.cert-issuer{color:var(--color-neon-soft)}
.cert-sep{width:3px;height:3px;flex-shrink:0;border-radius:999px;background:rgb(255 255 255/.35)}
.cert-date{color:rgb(255 255 255/.6)}
.cert-open{position:relative;overflow:hidden;display:grid;place-items:center;flex-shrink:0;width:2rem;height:2rem;border-radius:999px;color:rgb(255 255 255/.6);border:1px solid rgb(255 255 255/.18);transition:background-color 350ms ease,color 350ms ease,border-color 350ms ease,transform 520ms cubic-bezier(.34,1.56,.64,1),box-shadow 450ms ease}
/* the arrow flies out to the top right while a second one flies in from the bottom left */
.cert-open svg{grid-area:1/1;transition:transform 480ms cubic-bezier(.22,1,.36,1),opacity 280ms ease}
.cert-open-b{transform:translate(-170%,170%);opacity:0}
.cert-card[data-center="true"] .cert-open{color:#fff;background:rgb(var(--accent));border-color:rgb(var(--accent))}
.cert-card[data-center="true"]:hover .cert-open{transform:scale(1.12);box-shadow:0 0 0 4px rgb(var(--accent)/.2),0 10px 22px -8px rgb(var(--accent)/.85)}
.cert-card[data-center="true"]:hover .cert-open-a{transform:translate(170%,-170%);opacity:0}
.cert-card[data-center="true"]:hover .cert-open-b{transform:none;opacity:1}

html[data-theme="light"] .cert-mat{background:radial-gradient(120% 90% at 50% 0%,rgb(var(--accent)/.16),transparent 62%),rgb(255 255 255/.72);box-shadow:inset 0 0 0 1px rgb(37 99 235/.14),inset 0 -24px 40px -30px rgb(37 99 235/.25)}
html[data-theme="light"] .cert-ambient{opacity:.22}
html[data-theme="light"] .cert-dots{background-image:radial-gradient(rgb(14 19 38/.13) 1px,transparent 1.3px)}
html[data-theme="light"] .cert-mark{border-color:rgb(37 99 235/.7)}
html[data-theme="light"] .cert-paper{box-shadow:0 18px 38px -16px rgb(14 19 38/.45),0 3px 8px -2px rgb(14 19 38/.22),0 0 0 1px rgb(14 19 38/.1)}
html[data-theme="light"] html[data-theme="light"] .cert-issuer{color:#2563eb}
html[data-theme="light"] .cert-sep{background:rgb(14 19 38/.3)}
html[data-theme="light"] .cert-date{color:rgb(14 19 38/.6)}
html[data-theme="light"] .cert-open{color:rgb(14 19 38/.6);border-color:rgb(37 99 235/.25)}
html[data-theme="light"] .cert-card[data-center="true"] .cert-open{color:#fff;border-color:rgb(var(--accent))}
@media (prefers-reduced-motion:reduce){.cert-sheen{display:none}.cert-mark,.cert-open,.cert-open svg,.cert-paper{transition:none}}

.cert-track{-webkit-mask-image:${TRACK_MASK};mask-image:${TRACK_MASK}}
.cert-blur{position:absolute;top:0;bottom:0;width:9%;z-index:55;pointer-events:none}
.cert-blur-l{left:0}
.cert-blur-r{right:0}
.cert-blur span{position:absolute;inset:0}
${BLUR_CSS}

/* Phones turned sideways: the whole certificate must fit on the screen at once */
@media (orientation:landscape) and (max-height:520px){
  #work{padding-top:4.75rem !important;padding-bottom:.75rem !important;min-height:0 !important}
  #work .work-sub,#work .cert-hint-btn{display:none !important}
  #work .work-stage{--h:clamp(9.5rem,calc(100svh - 11.5rem),17rem) !important;--w:min(46vw,calc(var(--h) * 1.7)) !important;height:calc(var(--h) + 1rem) !important}
  #work .cert-card{--foot:3.1rem;--pad:.6rem}
  #work .cert-eyebrow,#work .cert-open,#work .cert-mark{display:none !important}
  #work .cert-foot h3{-webkit-line-clamp:1 !important;font-size:.85rem !important}
  #work .cert-hint{margin-top:.25rem !important;gap:.5rem !important}
}
`

/**
 * Work section.
 * - Every device (phone, tablet, desktop): the same drag / swipe-to-scroll certificate flow above.
 */
export default function Projects({ onOpenProject, syncActiveIndex }: ProjectsProps) {
  const root = useRef<HTMLElement>(null)

  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      if (getLite()) return
      const trigger = { trigger: root.current, start: 'top 85%', once: true }
      gsap.fromTo('.work-stage', { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: 'power3.out', scrollTrigger: trigger, clearProps: 'transform,opacity' })
    })
    return () => mm.revert()
  }, { scope: root })

  return (
    <section id="work" ref={root} className="relative flex min-h-svh flex-col justify-center py-24">
      <style>{THEME_CSS}</style>
      <div className="mx-auto flex w-full max-w-7xl flex-col justify-center overflow-x-clip px-4 sm:px-6 md:px-10 lg:px-24">
        {/* Header bar */}
        <div className="flex flex-wrap items-end justify-between gap-3 pb-3 sm:pb-5">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl md:text-3xl lg:text-4xl">
              Courses &amp; simulations
            </h2>
            <p className="work-sub mt-1 max-w-[50ch] text-xs text-mist sm:text-sm">
              A curated overview of coursework, AI implementations, and hands-on job simulations.
            </p>
          </div>
          <span className="glass glass-pill px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-neon-soft sm:text-xs">
            {resume.projects.length} Highlights
          </span>
        </div>

        {/* Horizontal certificate flow (all devices) */}
        <CertCarousel onOpenProject={onOpenProject} syncActiveIndex={syncActiveIndex} />
      </div>
    </section>
  )
}
