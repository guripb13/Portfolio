/**
 * Directional glass glare.
 *
 * Every glass surface (buttons, cards, pills) has a light sweep that crosses it on hover. The sweep is driven by CSS
 * (see "Glare direction" at the top of liquid-glass.css). This file only tells the CSS WHERE it should start: when the
 * mouse enters a surface, the glare is aimed from the edge the pointer came in from toward the opposite side.
 *
 *   --sw-a            angle of the glare band (the direction it travels, in degrees)
 *   --sx0 / --sy0     where the band waits, off the surface, in % (the entry side)
 *   --sx1 / --sy1     where the band ends up, in % (the far side)
 *
 * Mouse and pen only: a finger has no hover. Without this script the CSS falls back to the old left-to-right sweep.
 */
const SURFACES = [
  '.btn',
  '.glass',
  '.tl-card',
  '.ab-chip',
  'a.group\\/edu',
  'button.cert-arrow',
  'button[aria-label="Back to top"]',
  '.email-copy-popover button',
  '[data-glare]',
].join(',')

/** Aims the glare of `el` from the point where the pointer entered it. */
const aim = (el: HTMLElement, x: number, y: number) => {
  const r = el.getBoundingClientRect()
  if (r.width < 1 || r.height < 1) return
  // travel direction: from the entry point through the middle of the surface, in real pixels
  let vx = r.left + r.width / 2 - x
  let vy = r.top + r.height / 2 - y
  if (Math.hypot(vx, vy) < 1) { vx = 1; vy = 0 } // appeared right under a still pointer: the classic left-to-right
  const m = Math.max(Math.abs(vx), Math.abs(vy))
  const ux = vx / m // longest axis is exactly +-1, so the band always starts fully off the surface
  const uy = vy / m
  const angle = (Math.atan2(vx, -vy) * 180) / Math.PI // CSS gradient angle: 0deg = up, 90deg = right
  const s = el.style
  s.setProperty('--sw-a', `${angle.toFixed(1)}deg`)
  s.setProperty('--sx0', (50 + 50 * ux).toFixed(1))
  s.setProperty('--sx1', (50 - 50 * ux).toFixed(1))
  s.setProperty('--sy0', (50 + 50 * uy).toFixed(1))
  s.setProperty('--sy1', (50 - 50 * uy).toFixed(1))
}

export function initGlassGlare() {
  if (typeof window === 'undefined') return () => {}
  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
    const to = e.relatedTarget instanceof Node ? e.relatedTarget : null
    // the pointer may enter a card and a button inside it at once: aim every surface it has just entered
    let el = (e.target as Element | null)?.closest<HTMLElement>(SURFACES) ?? null
    while (el) {
      if (!to || !el.contains(to)) aim(el, e.clientX, e.clientY)
      el = el.parentElement?.closest<HTMLElement>(SURFACES) ?? null
    }
  }
  window.addEventListener('pointerover', onOver, { passive: true })
  return () => window.removeEventListener('pointerover', onOver)
}
