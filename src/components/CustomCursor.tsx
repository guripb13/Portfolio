import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { gsap } from '../lib/gsap'
import { throttle } from '../lib/perf'
import { useLiteMode } from '../lib/liteMode'

/* ───────── Tuning knobs ───────── */
const OUTLINE = 'a, button, [role="button"], [data-magnetic]' // the ring becomes the BORDER of these
const GROW = '[data-cursor]'   // big surfaces (cards): the ring just enlarges instead of wrapping them
const PAD = 5                   // px gap between a button / link and the ring that wraps it
const GRACE_MS = 150            // after leaving a target, the ring waits this long before returning to the pointer
const BASE = 28                 // idle ring diameter (px)
const GROW_SIZE = 38            // ring diameter over [data-cursor] cards
const PRESS_SCALE = 0.86        // ring size while the mouse button is held (1 = no change)
const MAX_WRAP_W = 460          // elements bigger than this are never wrapped by the ring
const MAX_WRAP_H = 220
const HINT_DELAY = 0.7          // seconds the ring stays calm after you land on a card, before the first "click"
const HINT_EVERY = 1.9          // seconds between clicks while you keep hovering
const TAP_DUR = 0.4             // length of one click motion
const TAP_DOWN = 0.1            // how much of that is the fast press-in
const TAP_DEPTH = 0.12          // how far the ring shrinks on a hint click (0.12 = 12% smaller)
const CURSOR_MIN_WIDTH = 768    // narrower windows (phone size) never show the custom cursor

/*
 * Look of the cursor. Everything is a CSS variable so it follows the light / dark theme.
 *  --pc-line      idle ring colour          --pc-hot       ring colour while it wraps a button / link
 *  --pc-hot-fill  soft fill inside that ring  --pc-dot      centre dot
 */
const CURSOR_CSS = `
:root{
  --pc-line: rgb(255 255 255 / .55);
  --pc-line-strong: rgb(255 255 255 / .85);
  --pc-dot: #fff;
  --pc-hot: rgb(125 180 255 / .95);
  --pc-hot-fill: rgb(61 139 255 / .08);
}
html[data-theme="light"]{
  --pc-line: rgb(14 19 38 / .5);
  --pc-line-strong: rgb(14 19 38 / .8);
  --pc-dot: #0e1326;
  --pc-hot: rgb(37 99 235 / .9);
  --pc-hot-fill: rgb(37 99 235 / .07);
}
/* the basics (position, size, opacity) are inline on the elements; these are only the looks that change with the state */
.pc-ring.is-grow{ border-color: var(--pc-line-strong) !important; }
.pc-ring.is-locked{ border-color: var(--pc-hot) !important; background-color: var(--pc-hot-fill) !important; }
.pc-ring.is-card-locked{ border-color: var(--pc-hot) !important; border-width: 1.5px !important; background-color: transparent !important; }
.pc-ring.is-locked ~ .pc-dot{ scale: .6; }
.pc-ring.is-card-locked ~ .pc-dot{ scale: .85; }
/* the screen is blurring while the navigation glides: keep the cursor calm and neutral */
html[data-nav-gliding] .pc-ring{ border-color: var(--pc-line) !important; background-color: transparent !important; }
/* narrow windows (phone size) and lite mode never show the custom cursor */
@media (max-width: 767px){ .pc-ring, .pc-dot{ display: none !important; } }
html.lite-mode .pc-ring, html.lite-mode .pc-dot{ display: none !important; }
`

/** Inline, so the cursor can never end up invisible because a stylesheet did not apply */
const RING_STYLE: React.CSSProperties = {
  position: 'fixed', left: 0, top: 0, zIndex: 90, pointerEvents: 'none', opacity: 0,
  boxSizing: 'border-box', width: BASE, height: BASE, borderRadius: '50%', translate: '-50% -50%',
  border: '1px solid var(--pc-line, rgba(255,255,255,.55))', background: 'transparent', willChange: 'transform, width, height',
  transition: 'opacity .22s ease, border-color .25s ease, background-color .25s ease',
}
const DOT_STYLE: React.CSSProperties = {
  position: 'fixed', left: 0, top: 0, zIndex: 91, pointerEvents: 'none', opacity: 0,
  width: 5, height: 5, margin: '-2.5px 0 0 -2.5px', borderRadius: '50%', background: 'var(--pc-dot, #fff)', willChange: 'transform',
  transition: 'opacity .22s ease, scale .3s cubic-bezier(.16, 1, .3, 1), background-color .25s ease',
}

export default function CustomCursor() {
  const lite = useLiteMode()
  const ring = useRef<HTMLDivElement>(null)
  const dot = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = document.documentElement

    // When lite mode is active, completely disable custom cursor and magnetic effects
    if (lite) {
      root.classList.remove('has-cursor')
      document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
        gsap.to(el, { x: 0, y: 0, scale: 1, duration: 0.3, overwrite: 'auto' })
      })
      return
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const r = ring.current!, d = dot.current!
    // "any-" also covers a mouse that is plugged into a touch device (a primary pointer that is coarse must not switch the cursor off)
    const isDesktopPointer = () =>
      window.matchMedia('(hover: hover) and (pointer: fine)').matches ||
      window.matchMedia('(any-hover: hover) and (any-pointer: fine)').matches
    const isMobile = () => window.innerWidth < CURSOR_MIN_WIDTH || !isDesktopPointer()
    let hasMouse = !isMobile()

    const ptr = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    const s = { x: ptr.x, y: ptr.y, w: BASE, h: BASE, r: BASE / 2 } // the ring's current (smoothed) state
    let shown = false
    let locked: HTMLElement | null = null // element the ring currently wraps
    let lockedRadius = 0
    let grow = false
    let growSince = 0 // ticker time when the pointer landed on a card
    let timer = 0
    let magnet: HTMLElement | null = null
    let scrollRaf = 0
    let lastTarget: Element | null = null
    let moved = false
    let pressed = false
    let press = 1 // smoothed press factor (1 -> PRESS_SCALE)
    let isGliding = false
    let isSkillsFlow = false
    let lastW = -1, lastH = -1, lastR = -1 // last values written to the DOM: width / height / radius force layout

    // Cached DOM lookups: re-query at most every `ttl` ms instead of every frame
    const qc = new Map<string, { el: Element | null; t: number }>()
    const q = <T extends Element>(sel: string, ttl = 800): T | null => {
      const hit = qc.get(sel)
      const now = performance.now()
      if (hit && now - hit.t < ttl && (!hit.el || hit.el.isConnected)) return hit.el as T | null
      const el = document.querySelector<T>(sel)
      qc.set(sel, { el, t: now })
      return el
    }

    /* ── what the pointer is over (measured at most once per frame, not on every mouse event) ── */
    const zone = { viewer: false, work: false, skills: false, lineX: null as number | null }
    let zoneDirty = true
    let zoneAt = 0
    const inside = (b: DOMRect, pad = 0) => ptr.x >= b.left - pad && ptr.x <= b.right + pad && ptr.y >= b.top - pad && ptr.y <= b.bottom + pad
    const refreshZone = () => {
      zone.viewer = !!q('[data-project-viewer-open="true"]', 120)
      const work = q<HTMLElement>('#work')
      zone.work = !!work && inside(work.getBoundingClientRect())
      const skills = !zone.viewer ? q<HTMLElement>('[data-skills-section], #skills, [data-step="skills"]') : null
      zone.skills = !!skills && inside(skills.getBoundingClientRect(), 20)
      zone.lineX = null
      if (!zone.viewer && !zone.work) {
        const line = q<HTMLElement>('[data-cursor-line]')
        if (line) {
          const lb = line.getBoundingClientRect()
          if (ptr.y >= lb.top - 16 && ptr.y <= lb.bottom + 16) zone.lineX = lb.left + lb.width / 2
        }
      }
    }

    // The system cursor is hidden only while the custom one is really on screen, so there is never a moment with no cursor at all
    const show = (on: boolean) => {
      shown = on
      r.style.opacity = on ? '1' : '0'
      d.style.opacity = on ? '1' : '0'
      root.classList.toggle('has-cursor', on)
    }

    /* ── lock / release ── */
    const lock = (el: HTMLElement) => {
      window.clearTimeout(timer); timer = 0 // hovering a target cancels any pending return
      if (locked === el) return
      locked = el
      const isExpCard = el.hasAttribute('data-experience-card')
      const cs = getComputedStyle(el)
      const b = el.getBoundingClientRect()
      const raw = cs.borderTopLeftRadius
      const px = raw.endsWith('%') ? (parseFloat(raw) / 100) * Math.min(b.width, b.height) : parseFloat(raw) || 0
      lockedRadius = isExpCard ? px : Math.max(px + PAD, 10)
      r.classList.remove('is-grow')
      r.classList.add('is-locked')
      r.classList.toggle('is-card-locked', isExpCard)
    }
    const release = () => {
      timer = 0
      if (!locked) return
      locked = null
      r.classList.remove('is-locked', 'is-card-locked')
      r.classList.toggle('is-grow', grow)
    }
    const scheduleRelease = () => {
      if (locked && !timer) {
        const isExpCard = locked.hasAttribute('data-experience-card')
        timer = window.setTimeout(release, isExpCard ? 40 : GRACE_MS)
      }
    }
    /** Small controls are wrapped by the ring. Anything big (except experience cards) would give a huge ring, so it is skipped. */
    const wrappable = (el: HTMLElement) => {
      if (el.hasAttribute('data-experience-card')) return true
      const b = el.getBoundingClientRect()
      return b.width <= MAX_WRAP_W && b.height <= MAX_WRAP_H
    }
    const gliding = () => isGliding || root.hasAttribute('data-nav-gliding')

    /* ── magnetic pull (elements with [data-magnetic]) ── */
    const releaseMagnet = (el: HTMLElement) => gsap.to(el, { x: 0, y: 0, scale: 1, duration: 0.9, ease: 'elastic.out(1,0.35)', overwrite: 'auto' })
    const updateMagnet = () => {
      if (gliding()) {
        if (magnet) { releaseMagnet(magnet); magnet = null }
        return
      }
      const el = lastTarget?.closest<HTMLElement>('[data-magnetic]') ?? null
      if (el !== magnet) {
        if (magnet) releaseMagnet(magnet)
        magnet = el
        if (magnet) gsap.to(magnet, { scale: 1.04, duration: 0.4, ease: 'power3.out' })
      }
      if (magnet) {
        const b = magnet.getBoundingClientRect()
        const cx = b.left + b.width / 2 - Number(gsap.getProperty(magnet, 'x'))
        const cy = b.top + b.height / 2 - Number(gsap.getProperty(magnet, 'y'))
        gsap.to(magnet, { x: (ptr.x - cx) * 0.3, y: (ptr.y - cy) * 0.3, duration: 0.5, ease: 'power3.out', overwrite: 'auto' })
      }
    }

    const setGrow = (on: boolean) => {
      if (on === grow) return
      grow = on
      if (on) growSince = gsap.ticker.time // restart the delay for every new card
      if (!locked) r.classList.toggle('is-grow', on)
    }

    const evaluate = (t: Element | null) => {
      if (gliding()) {
        if (locked) release()
        setGrow(false)
        return
      }
      const el = t?.closest<HTMLElement>(OUTLINE) ?? null
      // Buttons / links are wrapped by the ring. Big cards ([data-cursor]) are skipped here and only make the ring grow.
      if (el && !el.matches(GROW)) {
        if (el === locked) { window.clearTimeout(timer); timer = 0; setGrow(false); return }
        if (wrappable(el)) { lock(el); setGrow(false); return }
      }
      scheduleRelease() // not over a target: start the grace window (only if the ring is wrapping something)
      setGrow(!!t?.closest(GROW))
    }

    /* ── glide (navigation blur) ── */
    const onGlideStart = () => {
      isGliding = true
      release()
      if (magnet) { releaseMagnet(magnet); magnet = null }
      setGrow(false)
      r.classList.remove('is-grow')
    }
    const onGlideEnd = () => {
      isGliding = false
      zoneDirty = true
      // Re-evaluate what is under the cursor once the target section is reached and the blur is gone
      evaluate(document.elementFromPoint(ptr.x, ptr.y))
    }

    /* ── events ── */
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (shown) show(false)
        return
      }
      hasMouse = true
      if (isMobile()) {
        if (shown) show(false)
        return
      }
      ptr.x = e.clientX; ptr.y = e.clientY
      if (!shown) { show(true); s.x = ptr.x; s.y = ptr.y } // first move: appear at the pointer, no fly-in
      d.style.transform = `translate3d(${ptr.x}px, ${ptr.y}px, 0)` // the dot is always exactly on the pointer
      lastTarget = e.target as Element | null
      moved = true
      zoneDirty = true
    }
    // When the page scrolls under a still pointer, no pointer event fires: re-test what is under it.
    const scrollEval = () => {
      zoneDirty = true
      if (gliding() || scrollRaf || !shown || !hasMouse || isMobile()) return
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0
        lastTarget = document.elementFromPoint(ptr.x, ptr.y)
        evaluate(lastTarget)
      })
    }
    const onScroll = throttle(scrollEval, 60)
    const onResize = () => {
      const active = hasMouse && !isMobile()
      if (!active && shown) {
        show(false)
        release()
        if (magnet) { releaseMagnet(magnet); magnet = null }
      }
    }
    const onDown = (e: PointerEvent) => { if (e.pointerType !== 'touch' && e.button === 0) pressed = true }
    const onUp = () => { pressed = false }
    const onLeaveDoc = () => {
      show(false)
      pressed = false
      window.clearTimeout(timer); release()
      if (magnet) { releaseMagnet(magnet); magnet = null }
    }

    /* ── the ring: one smoothed loop ── */
    const tick = (time: number, dtMs: number) => {
      if (!shown) return
      if (locked && !locked.isConnected) release() // element removed from the page
      const dt = Math.min(dtMs / 1000, 0.05)

      if (moved) {
        moved = false
        updateMagnet()
        evaluate(lastTarget)
      }
      if (zoneDirty || time - zoneAt > 0.25) {
        zoneDirty = false
        zoneAt = time
        refreshZone()
      }

      const glidingNow = gliding()
      let tx = ptr.x, ty = ptr.y, tw = BASE, th = BASE, tr = BASE / 2
      let linePull = false

      if (glidingNow) {
        // While the page glides and blurs, the cursor is a calm, non-interactive ring
        if (locked) release()
        if (magnet) { releaseMagnet(magnet); magnet = null }
        setGrow(false)
        isSkillsFlow = false
      } else {
        isSkillsFlow = zone.skills
        if (locked) {
          const b = locked.getBoundingClientRect() // live rect: follows magnet pull, tilt and scrolling
          const pad = locked.hasAttribute('data-experience-card') ? 0 : PAD
          tx = b.left + b.width / 2; ty = b.top + b.height / 2
          tw = b.width + pad * 2; th = b.height + pad * 2
          tr = lockedRadius
        } else {
          tw = th = grow ? GROW_SIZE : BASE
          tr = tw / 2
          // Near the timeline's division line the ring is gently pulled onto it
          if (zone.lineX !== null) {
            const dx = ptr.x - zone.lineX
            const absDx = Math.abs(dx)
            const PROXIMITY = 80
            if (absDx < PROXIMITY) {
              linePull = true
              tx = ptr.x - dx * Math.pow(1 - absDx / PROXIMITY, 1.35) * 0.9
            }
          }
        }
      }

      const m = reduced ? 8 : 1 // reduced motion: snap almost instantly
      const isCardLocked = !!locked && locked.hasAttribute('data-experience-card')
      const isButtonLocked = !!locked && !isCardLocked
      const speedMult = glidingNow ? 1
        : isSkillsFlow ? 0.6
        : isCardLocked ? 0.35 // ring morphing into the experience card border
        : 1

      const rateP = glidingNow ? 14 : isButtonLocked ? 22 : locked ? 12 : linePull ? 14 : 12
      const rateS = glidingNow ? 14 : isButtonLocked ? 18 : 12

      const kp = 1 - Math.exp(-dt * rateP * speedMult * m)
      const ks = 1 - Math.exp(-dt * rateS * speedMult * m)
      s.x += (tx - s.x) * kp; s.y += (ty - s.y) * kp
      s.w += (tw - s.w) * ks; s.h += (th - s.h) * ks; s.r += (tr - s.r) * ks
      press += ((pressed && !glidingNow ? PRESS_SCALE : 1) - press) * (1 - Math.exp(-dt * 22 * m))

      // "Click" hint over cards: fast press-in, springy release. Applied after smoothing so it stays quick and crisp.
      let tap = 1
      if (!glidingNow && grow && !locked && !reduced) {
        const e = time - growSince - HINT_DELAY
        if (e >= 0) {
          const p = e % HINT_EVERY
          if (p < TAP_DUR) {
            if (p < TAP_DOWN) {
              const k = p / TAP_DOWN
              tap = 1 - TAP_DEPTH * (1 - Math.pow(1 - k, 3)) // fast ease-out down
            } else {
              const k = (p - TAP_DOWN) / (TAP_DUR - TAP_DOWN)
              const c1 = 1.7, c3 = c1 + 1
              const back = 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2) // springy overshoot
              tap = 1 - TAP_DEPTH + TAP_DEPTH * back
            }
          }
        }
      }
      const f = tap * press
      const w = s.w * f, h = s.h * f
      const rad = Math.min(s.r * f, Math.min(w, h) / 2) // never exceeds a pill / circle while morphing

      // Position: transform only (compositor), written every frame
      r.style.transform = `translate3d(${s.x}px, ${s.y}px, 0)`

      // Size: width / height / border-radius force layout, so only write when they changed
      if (Math.abs(w - lastW) > 0.05 || Math.abs(h - lastH) > 0.05 || Math.abs(rad - lastR) > 0.05) {
        r.style.width = `${w}px`
        r.style.height = `${h}px`
        r.style.borderRadius = `${rad}px`
        lastW = w; lastH = h; lastR = rad
      }
    }
    gsap.ticker.add(tick)

    window.addEventListener('nav-glide-start', onGlideStart)
    window.addEventListener('nav-glide-end', onGlideEnd)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    window.addEventListener('pointercancel', onUp, { passive: true })
    window.addEventListener('blur', onUp)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    root.addEventListener('pointerleave', onLeaveDoc)
    return () => {
      gsap.ticker.remove(tick)
      window.clearTimeout(timer)
      cancelAnimationFrame(scrollRaf)
      window.removeEventListener('nav-glide-start', onGlideStart)
      window.removeEventListener('nav-glide-end', onGlideEnd)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('blur', onUp)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      root.removeEventListener('pointerleave', onLeaveDoc)
      root.classList.remove('has-cursor')
      r.classList.remove('is-grow', 'is-locked', 'is-card-locked')
      show(false)
      if (magnet) {
        releaseMagnet(magnet)
        magnet = null
      }
      document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
        gsap.to(el, { x: 0, y: 0, scale: 1, duration: 0.3, overwrite: 'auto' })
      })
    }
  }, [lite])

  // Rendered straight into <body>: no parent with a transform / filter can ever move or hide the cursor
  return createPortal(
    <>
      <style>{CURSOR_CSS}</style>
      <div ref={ring} className="pc-ring" aria-hidden="true" style={lite ? { ...RING_STYLE, display: 'none' } : RING_STYLE} />
      <div ref={dot} className="pc-dot" aria-hidden="true" style={lite ? { ...DOT_STYLE, display: 'none' } : DOT_STYLE} />
    </>,
    document.body,
  )
}