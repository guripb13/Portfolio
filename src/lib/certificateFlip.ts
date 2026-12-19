import { gsap } from './gsap'

/*
 * Certificate "fly" transition (card picture  <->  detail-panel picture)
 *
 * Why this replaces gsap Flip:
 *  - Flip stretched the picture (it scales a box whose aspect ratio differs), so it looked squashed mid-move.
 *  - On close, Flip moved the REAL grid picture, which sits inside a clipped + masked carousel card,
 *    so it was cut off and faded at the edges while flying.
 *
 * How it works now:
 *  - A lightweight "flight" element is placed on top of everything (fixed, above the viewer).
 *  - It animates x / y / width / height / corner radii. The <img> inside uses object-fit: cover, so the picture
 *    is never distorted: it is only re-cropped, exactly like the real cards do.
 *  - The real cards are only hidden / shown (never transformed), so there is nothing to "clear",
 *    nothing to snap back, and no conflict with the card's hover tilt.
 */

export interface FlightRect { x: number; y: number; width: number; height: number }
/** top-left, top-right, bottom-right, bottom-left (px) */
export type Radii = [number, number, number, number]

export interface FlipBox {
  rect: FlightRect
  radii: Radii
}

export interface CertificateFlipState {
  box: FlipBox
  src: string
  /** the carousel picture area that was clicked (hidden while its picture is "in flight") */
  source: HTMLElement
}

export const FLY_DURATION = 0.72
export const FLY_EASE = 'power3.inOut'

const num = (v: string) => parseFloat(v) || 0

/** Reads the visible box of a real element (rect + corner radii). */
export function readBox(el: HTMLElement): FlipBox | null {
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return null
  const cs = getComputedStyle(el)
  return {
    rect: { x: r.left, y: r.top, width: r.width, height: r.height },
    radii: [num(cs.borderTopLeftRadius), num(cs.borderTopRightRadius), num(cs.borderBottomRightRadius), num(cs.borderBottomLeftRadius)],
  }
}

/**
 * Box of the picture inside a carousel card. By default the picture has no radius of its own: the rounded
 * top corners come from the card around it, so they are read from the card (the bottom stays square).
 */
export function readGridBox(target: HTMLElement): FlipBox | null {
  const r = target.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return null
  const card = target.closest<HTMLElement>('[data-card]') ?? target.parentElement
  const scale = target.offsetWidth ? r.width / target.offsetWidth : 1 // the carousel scales side cards
  if (target.hasAttribute('data-flip-own-radius')) {
    // A picture that floats inside the card (all four corners are its own) instead of filling the card's top
    const own = Math.max(0, num(getComputedStyle(target).borderTopLeftRadius) * scale)
    return { rect: { x: r.left, y: r.top, width: r.width, height: r.height }, radii: [own, own, own, own] }
  }
  const radius = card ? Math.max(0, (num(getComputedStyle(card).borderTopLeftRadius) - 1) * scale) : 0
  return {
    rect: { x: r.left, y: r.top, width: r.width, height: r.height },
    radii: [radius, radius, 0, 0],
  }
}

/** Called when a card is clicked: remembers where its picture is right now. */
export function captureCertificateFlipState(target: HTMLElement): CertificateFlipState | null {
  const img = target.querySelector('img')
  const src = img?.currentSrc || img?.getAttribute('src')
  if (!src) return null
  const box = readGridBox(target)
  return box ? { box, src, source: target } : null
}

export interface Flight {
  el: HTMLDivElement
  /** tween vars that move the flight to `box`: tl.to(flight.el, { ...flight.vars(box), duration, ease }, 0) */
  vars: (box: FlipBox) => gsap.TweenVars
  /** where the flight is right now (used when a close starts in the middle of an open) */
  read: () => FlipBox
  destroy: () => void
}

const styleOf = (box: FlipBox): gsap.TweenVars => ({
  x: box.rect.x,
  y: box.rect.y,
  width: box.rect.width,
  height: box.rect.height,
  borderTopLeftRadius: box.radii[0],
  borderTopRightRadius: box.radii[1],
  borderBottomRightRadius: box.radii[2],
  borderBottomLeftRadius: box.radii[3],
})

export function createFlight(src: string, from: FlipBox, zIndex = 60): Flight {
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.style.cssText =
    `position:fixed;left:0;top:0;z-index:${zIndex};margin:0;box-sizing:border-box;overflow:hidden;` +
    'pointer-events:none;background:#0a0d1f;transform-origin:0 0;contain:layout paint style;backface-visibility:hidden;'

  const img = new Image()
  img.src = src
  img.alt = ''
  img.draggable = false
  img.decoding = 'sync'
  img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;display:block;user-select:none;'
  el.appendChild(img)
  document.body.appendChild(el)
  gsap.set(el, styleOf(from))

  return {
    el,
    read: () => readBox(el) ?? from,
    vars: styleOf,
    destroy: () => {
      gsap.killTweensOf(el)
      el.remove()
    },
  }
}
