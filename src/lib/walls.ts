import { gsap } from './gsap'

/*
 * INVISIBLE WALLS between neighbouring buttons.
 * A hovered [data-magnetic] button grows and leans toward the mouse (CustomCursor.tsx), except toward a close neighbour.
 *
 * The limit is applied to the value CustomCursor hands to GSAP, before anything moves. Correcting the button afterwards
 * is too late: the cursor outline reads the button's position in the same frame and would still slide over the neighbour.
 */
const NEAR = 24 // px: a button closer than this is a neighbour
const WIDE = 240 // px: a button this wide (Email) stops at its resting place; its 4% growth fits inside the gap
const GROW = 0.04 // CustomCursor's hover growth: a small button keeps that edge exactly still

type Walls = { left: boolean; right: boolean; up: boolean; down: boolean }
const walled = new WeakMap<Element, Walls>()
const get = (el: HTMLElement, prop: string) => Number(gsap.getProperty(el, prop))

/** Which sides of the button have a neighbour, measured from where the button rests. */
function findWalls(el: HTMLElement): Walls {
  const box = el.getBoundingClientRect()
  const cx = box.left + box.width / 2 - get(el, 'x')
  const cy = box.top + box.height / 2 - get(el, 'y')
  const w = el.offsetWidth / 2
  const h = el.offsetHeight / 2
  const walls = { left: false, right: false, up: false, down: false }
  const close = (gap: number) => gap > -4 && gap < NEAR

  document.querySelectorAll<HTMLElement>('a, button, [role="button"]').forEach((other) => {
    if (other === el || el.contains(other) || other.contains(el)) return
    const r = other.getBoundingClientRect()
    if (!r.width) return
    if (r.top < cy + h && r.bottom > cy - h) {
      if (close(r.left - (cx + w))) walls.right = true
      if (close(cx - w - r.right)) walls.left = true
    }
    if (r.left < cx + w && r.right > cx - w) {
      if (close(r.top - (cy + h))) walls.down = true
      if (close(cy - h - r.bottom)) walls.up = true
    }
  })
  return walls
}

/** How far the button may go on this axis. */
function limit(el: HTMLElement, axis: 'x' | 'y', value: number) {
  const walls = walled.get(el)
  if (!walls) return value
  const before = axis === 'x' ? walls.left : walls.up
  const after = axis === 'x' ? walls.right : walls.down
  const size = axis === 'x' ? el.offsetWidth : el.offsetHeight
  const room = axis === 'x' && size > WIDE ? 0 : (size * GROW) / 2
  if (before && after) return 0
  if (after) return Math.min(value, -room)
  if (before) return Math.max(value, room)
  return value
}

// The follow-the-mouse movement
const quickTo = gsap.quickTo
gsap.quickTo = ((target: HTMLElement, prop: string, vars?: gsap.TweenVars) => {
  const move = quickTo(target, prop, vars)
  if (prop !== 'x' && prop !== 'y') return move
  return Object.assign((value: number) => move(limit(target, prop, value)), move)
}) as typeof gsap.quickTo

// The return to rest: no elastic overshoot for a walled button, which would swing it across the wall
const to = gsap.to
gsap.to = ((target: gsap.TweenTarget, vars: gsap.TweenVars) => {
  const bounce = String(vars.ease).startsWith('elastic') && target instanceof Element && walled.has(target)
  return to.call(gsap, target, bounce ? { ...vars, ease: 'power3.out', duration: 0.6 } : vars)
}) as typeof gsap.to

// Runs before the cursor's next frame, so the walls are known before the button first moves
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return
  const el = (e.target as Element).closest?.<HTMLElement>('[data-magnetic]')
  if (el && !el.contains(e.relatedTarget as Node | null)) walled.set(el, findWalls(el))
})
