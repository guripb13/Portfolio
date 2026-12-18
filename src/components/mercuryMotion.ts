import { BORDER, NAV_REACH, NECK_GAP, clamp, navShapePath } from './navShape'

/**
 * Liquid-mercury motion of the Back to top button, written as one small physics engine.
 *
 * The button is a droplet that is poured out of the left end of the nav pill and drawn back into it. The outline of the
 * pill, the neck and the droplet is rebuilt on every frame by navShapePath(); this file only decides where everything is.
 *
 * What moves (each one is its own spring, so the motion is never a single tween):
 *   p  how far the droplet has travelled (0 = inside the pill, 1 = resting place)
 *   q  the droplet's size: it starts small inside the pill, swells as it is poured out and shrinks as it is drawn back
 *   b  how far the pill's left end is pulled toward the droplet by the neck
 *   sg squash and stretch of the droplet (area is kept: width x height stays 1)
 *   ng how far the neck reaches: it holds on longer while pouring out, then lets go
 *
 * Pouring out:  the droplet leaves with a soft overshoot. The neck thins as it stretches, holds a little longer than the
 *               resting gap, then snaps: the pill's end recoils and the droplet jolts and wobbles back to round.
 * Drawing in:   an almost critically damped spring brings it back. When the neck forms, surface tension pulls the droplet in
 *               faster (suction). When it merges, the pill's end bulges for a moment, like it swallowed the drop.
 */

// ───────── Tuning ─────────
const OUT = { k: 170, zeta: 0.58 }      // pour out: quick, with a soft overshoot (about 10%)
const IN = { k: 230, zeta: 0.92 }       // drawn back: almost critically damped, so it is absorbed without a bounce
const SIZE = { k: 240, zeta: 0.62 }     // droplet size spring
const Q_HIDDEN = 0.62                   // droplet size while it is inside the pill
const CAP = { k: 380, c: 12.5 }         // the pill's end springing back (damping ratio about 0.32: a short ripple)
const PULL_MAX = 2.4                    // px the pill's end is drawn toward the droplet while the neck holds
const JELLY = { gain: 0.013, k: 520, c: 15.5, max: 0.07 } // squash and stretch (stretch per unit of speed, spring, limit)
const NECK = { k: 160, out: 1.6, in: 1 } // neck reach as a multiple of NECK_GAP while pouring out / drawing in
const SUCTION = 0.55                    // extra pull (a share of the spring) on a droplet that is inside the neck zone
const SNAP_STRETCH = 0.7                // wobble given to the droplet when the neck snaps
const SNAP_KICK = 0.5                   // speed given to the droplet when the neck snaps (units of p per second)
const ABSORB_BUMP = 40                  // speed given to the pill's end when it swallows the droplet (px per second)
const STEP = 1 / 240                    // fixed physics step, so the feel never depends on the frame rate

const smooth = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

export interface MercuryElements {
  host: HTMLElement // .nav-shape: holds the layers that are clipped to the outline
  body: HTMLElement // the nav body: measured to size the outline
  wrap: HTMLElement // wrapper of the button: moved and scaled
  btn: HTMLButtonElement
  arrow: SVGSVGElement | null
}

export class MercuryMotion {
  private readonly els: MercuryElements
  private readonly reduced: boolean
  private readonly clipEls: NodeListOf<HTMLElement>
  private readonly ro: ResizeObserver

  private r = 22 // droplet radius at rest
  private D = 58 // distance it travels
  private navW = 400
  private navH = 48

  private s = { p: 0, v: 0, q: Q_HIDDEN, qv: 0, b: 0, bv: 0, sg: 0, sv: 0, ng: NECK_GAP, ngv: 0 }
  private target: 0 | 1 = 0
  private raf = 0
  private last = 0
  private acc = 0
  private interactive = false
  private glowTimer = 0
  private pathKey = ''
  private neckWas = false
  private hiddenWas = true

  constructor(els: MercuryElements, reduced: boolean) {
    this.els = els
    this.reduced = reduced
    this.clipEls = els.host.querySelectorAll<HTMLElement>('[data-clip]')
    this.navW = els.body.offsetWidth || 400
    this.navH = els.body.offsetHeight || 48
    this.sizeFromViewport()
    els.wrap.style.transformOrigin = 'center center'
    this.ro = new ResizeObserver(this.measure)
    this.ro.observe(els.body)
    window.addEventListener('resize', this.measure)
    this.render()
  }

  /** Pour the droplet out (1) or draw it back in (0). */
  to(t: 0 | 1) {
    const was = this.target
    this.target = t
    if (t === 0) this.stopGlow()
    if (this.reduced) {
      this.snap(t)
      return
    }
    if (!this.raf && was === t && this.atRest()) return
    this.els.host.classList.add('is-moving')
    if (!this.raf) {
      this.last = performance.now()
      this.acc = 0
      this.raf = requestAnimationFrame(this.frame)
    }
  }

  destroy() {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.ro.disconnect()
    window.removeEventListener('resize', this.measure)
    this.stopGlow()
    this.els.host.classList.remove('is-moving')
  }

  // ───────── geometry ─────────
  private sizeFromViewport() {
    const big = window.innerWidth >= 640
    this.r = big ? 22 : 18
    this.D = big ? 58 : 50
  }

  /** Where the droplet is relative to the pill's end: d = distance between the centres, gap = clear space between them. */
  private geom(p: number, q: number, b: number) {
    const br = this.r * q
    const d = this.navH / 2 - this.r + this.D * p - b
    return { br, gap: d - this.navH / 2 - br, hidden: d <= this.navH / 2 - br }
  }

  private measure = () => {
    const { body } = this.els
    const w = body.offsetWidth
    const h = body.offsetHeight
    const r = this.r
    const D = this.D
    this.sizeFromViewport()
    const sized = w > 0 && h > 0 && (w !== this.navW || h !== this.navH)
    if (sized) {
      this.navW = w
      this.navH = h
    }
    if (sized || r !== this.r || D !== this.D) this.render()
  }

  // ───────── physics ─────────
  private step(h: number) {
    const s = this.s
    const out = this.target === 1
    const sp = out ? OUT : IN
    const g = this.geom(s.p, s.q, s.b)

    // How far the neck reaches. It holds on longer while pouring out, so the thread visibly stretches before it snaps.
    const ngT = NECK_GAP * (out ? NECK.out : NECK.in)
    s.ngv += (-NECK.k * (s.ng - ngT) - 2 * Math.sqrt(NECK.k) * s.ngv) * h
    s.ng += s.ngv * h

    const neck = !g.hidden && g.gap < s.ng
    const tension = neck ? clamp(1 - g.gap / s.ng, 0, 1) : 0

    // Events: the neck snapping while pouring out, and the pill swallowing the droplet while drawing in
    if (out && this.neckWas && !neck && s.p > 0.35) {
      s.sv += SNAP_STRETCH
      s.v += SNAP_KICK
    }
    if (!out && !this.hiddenWas && g.hidden) s.bv += ABSORB_BUMP
    this.neckWas = neck
    this.hiddenWas = g.hidden

    // Travel
    let a = -sp.k * (s.p - this.target) - 2 * sp.zeta * Math.sqrt(sp.k) * s.v
    if (!out && neck) a -= sp.k * SUCTION * tension * tension // surface tension draws the droplet in
    s.v += a * h
    s.p += s.v * h
    if (!out && s.p < 0) {
      s.p = 0
      s.v = 0
    }

    // Size: swells as it is poured out, shrinks as it is drawn back
    const qT = out ? 1 : Q_HIDDEN
    s.qv += (-SIZE.k * (s.q - qT) - 2 * SIZE.zeta * Math.sqrt(SIZE.k) * s.qv) * h
    s.q += s.qv * h

    // The pill's end is drawn toward the droplet while the neck holds, and springs back when it lets go
    const bT = neck ? PULL_MAX * (0.4 + 0.6 * Math.pow(tension, 0.6)) : 0
    s.bv += (-CAP.k * (s.b - bT) - CAP.c * s.bv) * h
    s.b += s.bv * h
    if (s.b > 4.5) {
      s.b = 4.5
      if (s.bv > 0) s.bv = 0
    }

    // The droplet stretches along its path while it moves fast and wobbles back to round once it stops
    const stretch = clamp(Math.abs(s.v) * JELLY.gain, 0, JELLY.max)
    s.sv += (-JELLY.k * (s.sg - stretch) - JELLY.c * s.sv) * h
    s.sg += s.sv * h
  }

  private atRest() {
    const s = this.s
    const out = this.target === 1
    return (
      Math.abs(s.p - this.target) < 0.0004 && Math.abs(s.v) < 0.006 &&
      Math.abs(s.q - (out ? 1 : Q_HIDDEN)) < 0.001 && Math.abs(s.qv) < 0.01 &&
      Math.abs(s.b) < 0.01 && Math.abs(s.bv) < 0.3 &&
      Math.abs(s.sg) < 0.002 && Math.abs(s.sv) < 0.05 &&
      Math.abs(s.ng - NECK_GAP * (out ? NECK.out : NECK.in)) < 0.05 && Math.abs(s.ngv) < 0.05
    )
  }

  private frame = (now: number) => {
    this.acc += Math.min(Math.max((now - this.last) / 1000, 0), 1 / 30)
    this.last = now
    let n = 0
    while (this.acc >= STEP && n < 12) {
      this.step(STEP)
      this.acc -= STEP
      n++
    }
    if (n === 12) this.acc = 0
    this.render()

    if (this.atRest()) {
      this.snap(this.target)
      this.els.host.classList.remove('is-moving')
      this.raf = 0
      return
    }
    this.raf = requestAnimationFrame(this.frame)
  }

  /** Put everything exactly at rest for the target (also used for reduced motion). */
  private snap(t: 0 | 1) {
    const s = this.s
    s.p = t
    s.q = t ? 1 : Q_HIDDEN
    s.ng = NECK_GAP * (t ? NECK.out : NECK.in)
    s.v = s.qv = s.b = s.bv = s.sg = s.sv = s.ngv = 0
    this.neckWas = false
    this.hiddenWas = t === 0
    this.render()
    if (t === 1) this.playGlow()
  }

  // ───────── drawing ─────────
  private render() {
    const { s, r, D, navW, navH } = this
    const { host, wrap, btn, arrow } = this.els
    const p = s.p
    const q = clamp(s.q, 0.5, 1.1)
    const g = this.geom(p, q, s.b)

    // Squash and stretch: only once the neck has let go, so the shape never jumps at the pinch
    const sg = clamp(s.sg, -0.08, 0.08) * clamp((g.gap - s.ng) / 6, 0, 1)
    const sx = 1 + sg
    const sy = 1 / sx

    wrap.style.transform = `translate3d(${(-D * p).toFixed(2)}px, 0, 0) scale(${(q * sx).toFixed(4)}, ${(q * sy).toFixed(4)})`
    // The arrow and ring fade in once the droplet is clear of the pill (the glass of the droplet itself is part of the outline)
    const wrapOpacity = smooth((p - 0.12) / 0.42)
    wrap.style.opacity = wrapOpacity.toFixed(3)
    wrap.style.visibility = wrapOpacity === 0 ? 'hidden' : 'visible'
    const arrowT = smooth((p - 0.34) / 0.46)
    if (arrow) {
      arrow.style.opacity = String(arrowT)
      arrow.style.transform = `translate3d(0, ${(5 * (1 - arrowT)).toFixed(2)}px, 0)`
    }

    // Skip rebuilding the outline when nothing that shapes it has changed
    const key = `${p.toFixed(4)}|${q.toFixed(4)}|${s.b.toFixed(3)}|${sg.toFixed(4)}|${s.ng.toFixed(2)}|${navW}|${navH}`
    if (key !== this.pathKey) {
      this.pathKey = key
      const outerBr = r * q
      const shape = {
        w: navW,
        h: navH,
        bx: NAV_REACH + r - D * p,
        outerR: navH / 2,
        outerBr,
        rx: outerBr * sx,
        ry: outerBr * sy,
        pull: s.b,
        neckGap: s.ng,
      }
      const outer = navShapePath({ ...shape, inset: 0 })
      const inner = navShapePath({ ...shape, inset: BORDER })
      const outerVal = `path("${outer}")`
      const innerVal = `path("${inner}")`
      const ringVal = `path(evenodd, "${outer} ${inner}")`
      this.clipEls.forEach((el) => {
        const kind = el.getAttribute('data-clip')
        const val = kind === 'outer' ? outerVal : kind === 'inner' ? innerVal : ringVal
        el.style.clipPath = val
        el.style.setProperty('-webkit-clip-path', val)
      })
    }
    host.classList.add('is-ready')

    const on = this.target === 1 && p > 0.7
    if (on !== this.interactive) {
      this.interactive = on
      wrap.style.pointerEvents = on ? 'auto' : 'none'
      btn.style.pointerEvents = on ? 'auto' : 'none'
      btn.tabIndex = on ? 0 : -1
      btn.setAttribute('aria-hidden', on ? 'false' : 'true')
    }
  }

  // ───────── glow once it has landed ─────────
  private playGlow() {
    if (this.reduced) return
    const { btn } = this.els
    btn.classList.remove('is-glow')
    void btn.offsetWidth // restart the animation
    btn.classList.add('is-glow')
    window.clearTimeout(this.glowTimer)
    this.glowTimer = window.setTimeout(() => btn.classList.remove('is-glow'), 2400)
  }

  private stopGlow() {
    window.clearTimeout(this.glowTimer)
    this.els.btn.classList.remove('is-glow')
  }
}
