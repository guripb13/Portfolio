import { gsap } from './gsap'

/*
 * INVISIBLE WALLS between neighbouring buttons.
 * A hovered [data-magnetic] button still grows and leans toward the mouse (CustomCursor.tsx), but on every side where
 * another button is close, its edge stays where it rests. So it can never slide or grow into its neighbour.
 */
const NEAR = 24 // px: a button closer than this is a neighbour
const WIDE = 240 // px: a button this wide with a neighbour beside it grows evenly and never drifts sideways
const WIDE_GROW = 5 // px it may grow on each side (4% of a wide button would be far more)

type Walls = { left: boolean; right: boolean; up: boolean; down: boolean }
const active = new Map<HTMLElement, Walls>()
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

/** Runs after GSAP has moved things and before the browser paints. */
function hold() {
  active.forEach((walls, el) => {
    let scale = get(el, 'scaleX')
    const wide = el.offsetWidth > WIDE && (walls.left || walls.right)
    if (wide) {
      const most = 1 + (WIDE_GROW * 2) / el.offsetWidth
      if (scale > most) {
        scale = most
        gsap.set(el, { scale })
      }
    }
    const x = get(el, 'x')
    const y = get(el, 'y')
    const growX = (el.offsetWidth * Math.max(0, scale - 1)) / 2
    const growY = (el.offsetHeight * Math.max(0, scale - 1)) / 2
    let nx = x
    let ny = y
    if (walls.right) nx = Math.min(nx, -growX)
    if (walls.left) nx = walls.right ? 0 : Math.max(nx, growX)
    if (wide) nx = 0
    if (walls.down) ny = Math.min(ny, -growY)
    if (walls.up) ny = walls.down ? 0 : Math.max(ny, growY)
    if (nx !== x || ny !== y) gsap.set(el, { x: nx, y: ny })
    // back at rest and no longer hovered: forget it
    else if (!el.matches(':hover') && Math.abs(x) < 0.1 && Math.abs(y) < 0.1 && Math.abs(scale - 1) < 0.001) active.delete(el)
  })
}

document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return
  const el = (e.target as Element).closest?.<HTMLElement>('[data-magnetic]')
  if (!el || el.contains(e.relatedTarget as Node | null)) return
  active.set(el, findWalls(el))
  // Must run LAST in each frame. The custom cursor moves the button from its own ticker callback, added after this file
  // loaded, so a wall added at load time was overwritten on every frame the mouse moved. add() re-queues it at the end.
  gsap.ticker.add(hold)
})
