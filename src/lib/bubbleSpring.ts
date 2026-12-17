/**
 * Spring-driven "bubble" used for the active-section highlight in the navigation.
 *
 * The bubble is two independent edges (left and right), each on its own damped spring:
 *  - the edge that leads the movement is stiff and quick,
 *  - the edge that trails behind is soft and lags,
 * so the bubble stretches gradually while it travels and relaxes back to the width of the target link on arrival
 * (no sudden width jumps, no blur). A touch of vertical squash keeps the volume feeling constant.
 *
 * While it is dragged the bubble follows the pointer through the same springs, so a fast drag stretches it and a stop
 * makes it wobble. Dragging past either end resists like Apple's rubber band, and the bubble contracts very slightly
 * against the wall instead of stopping dead.
 *
 * It only runs a requestAnimationFrame loop while something is moving, and only writes width, height and transform.
 */

export interface BubbleRect {
  left: number
  top: number
  width: number
  height: number
}

interface Tuning {
  k: number // stiffness
  z: number // damping ratio (1 = no overshoot, lower = more wobble)
}

// Gliding between links
const LEAD: Tuning = { k: 430, z: 0.82 }
const TRAIL: Tuning = { k: 120, z: 0.72 }
// Following the pointer while dragging: tighter, a little more wobble on the trailing edge
const DRAG_LEAD: Tuning = { k: 900, z: 0.8 }
const DRAG_TRAIL: Tuning = { k: 300, z: 0.62 }

// Rubber band at the ends of the navigation
const WALL_REACH = 34 // the most (in px) the rubber band can ever give
const WALL_OUT = 0.22 // share of it that the wall-side edge pushes out
const WALL_IN = 0.5 // share of it that the other edge is pulled in (so the bubble contracts a little)

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const rubber = (over: number) => (1 - 1 / ((over * 0.55) / WALL_REACH + 1)) * WALL_REACH

export class BubbleSpring {
  private readonly el: HTMLElement
  private l = 0 // left edge position and velocity
  private lv = 0
  private r = 0 // right edge position and velocity
  private rv = 0
  private tl = 0 // where each edge is heading
  private tr = 0
  private top = 0
  private h = 0
  private restW = 0 // width of the link the bubble rests on (used for the squash)
  private span = 0 // how far the current glide travels (a longer glide pulls the trailing edge in faster)
  private dragging = false
  private raf = 0
  private last = 0

  constructor(el: HTMLElement) {
    this.el = el
  }

  /** Put the bubble on a link immediately, without any motion. */
  snap(rect: BubbleRect): void {
    this.stop()
    this.dragging = false
    this.span = 0
    this.place(rect)
    this.l = this.tl
    this.r = this.tr
    this.lv = 0
    this.rv = 0
    this.render()
  }

  /** Glide to a link. Any speed the bubble already has is kept, so interrupting a move stays smooth. */
  moveTo(rect: BubbleRect): void {
    this.dragging = false
    this.span = Math.abs(rect.left + rect.width / 2 - (this.l + this.r) / 2)
    this.place(rect)
    this.kick()
  }

  /**
   * Follow the pointer. `left` is where the bubble's left edge would be with no limits; min and max are the first and
   * last resting positions. Past them the bubble rubber-bands and contracts slightly.
   */
  drag(left: number, width: number, min: number, max: number, top: number, height: number): void {
    this.dragging = true
    this.span = 0
    this.top = top
    this.h = height
    this.restW = width

    if (left < min) {
      const rb = rubber(min - left)
      this.tl = min - rb * WALL_OUT
      this.tr = min + width - rb * WALL_IN
    } else if (left > max) {
      const rb = rubber(left - max)
      this.tr = max + width + rb * WALL_OUT
      this.tl = max + rb * WALL_IN
    } else {
      this.tl = left
      this.tr = left + width
    }
    this.kick()
  }

  /** Stop animating (the bubble stays where it is). */
  destroy(): void {
    this.stop()
  }

  private place(rect: BubbleRect): void {
    this.top = rect.top
    this.h = rect.height
    this.restW = rect.width
    this.tl = rect.left
    this.tr = rect.left + rect.width
  }

  private kick(): void {
    if (this.raf) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private frame = (now: number): void => {
    const dt = clamp((now - this.last) / 1000, 0, 1 / 30)
    this.last = now

    const lead = this.dragging ? DRAG_LEAD : LEAD
    const trail = this.dragging ? DRAG_TRAIL : TRAIL
    const trailK = trail.k * (this.dragging ? 1 : 1 + clamp(this.span, 0, 420) / 220)

    // -1 = heading left, 1 = heading right, 0 = arrived. Each edge blends between the lead and trail tuning.
    const dir = clamp((this.tl + this.tr - this.l - this.r) / 56, -1, 1)
    const mixL = (dir + 1) / 2 // the left edge trails when the bubble heads right
    const mixR = (1 - dir) / 2
    const kL = lerp(lead.k, trailK, mixL)
    const kR = lerp(lead.k, trailK, mixR)
    const cL = 2 * lerp(lead.z, trail.z, mixL) * Math.sqrt(kL)
    const cR = 2 * lerp(lead.z, trail.z, mixR) * Math.sqrt(kR)

    const steps = 4
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      this.lv += (-kL * (this.l - this.tl) - cL * this.lv) * h
      this.l += this.lv * h
      this.rv += (-kR * (this.r - this.tr) - cR * this.rv) * h
      this.r += this.rv * h
    }

    if (
      Math.abs(this.l - this.tl) < 0.05 && Math.abs(this.r - this.tr) < 0.05 &&
      Math.abs(this.lv) < 0.4 && Math.abs(this.rv) < 0.4
    ) {
      this.l = this.tl
      this.r = this.tr
      this.lv = 0
      this.rv = 0
      this.render()
      this.raf = 0
      return
    }

    this.render()
    this.raf = requestAnimationFrame(this.frame)
  }

  private render(): void {
    const w = Math.max(this.r - this.l, this.restW * 0.6)
    // Stretched = a little thinner, squeezed against a wall = a little taller
    const sy = this.restW > 0 ? clamp(Math.pow(this.restW / w, 0.3), 0.92, 1.06) : 1
    const s = this.el.style
    s.width = `${w.toFixed(2)}px`
    s.height = `${this.h.toFixed(2)}px`
    s.transform = `translate3d(${this.l.toFixed(2)}px, ${this.top.toFixed(2)}px, 0) scale(1, ${sy.toFixed(4)})`
  }
}
