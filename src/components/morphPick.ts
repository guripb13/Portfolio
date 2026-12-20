import { ScrollTrigger } from '../lib/gsap'

export const MORPH_CARD = '.glass'
// The carousel card that is in the centre (the others are aria-hidden)
const MORPH_LEAD = '[data-card]:not([aria-hidden="true"])'
export const MORPH_HEAD = 'h2'
const MORPH_ANY = `${MORPH_CARD}, ${MORPH_HEAD}`
// Pictures never morph: an element that is, or contains, one of these is left out (it just dissolves with the page)
const MORPH_SKIP = 'img, picture, video, canvas, [data-no-morph]'
export const MORPH_CARDS_DESKTOP = 4
export const MORPH_CARDS_MOBILE = 2
export const setMorphName = (el: HTMLElement, name: string) => el.style.setProperty('view-transition-name', name)
export const clearMorphName = (el: HTMLElement) => el.style.removeProperty('view-transition-name')

/**
 * The biggest top-level elements of one kind (cards, or headings) that are on screen in a section: the elements that
 * morph. The nth one of the section you leave is paired with the nth one of the section you land on, so each card flies
 * and reshapes into its counterpart while the pages dissolve underneath, instead of two screenshots simply being laid
 * over each other. Cards pair with cards and headings with headings, so nothing is stretched into a very different shape.
 * Few, large elements only: every one is a separate layer, and phones have little room for layers.
 * Anything that is or contains a picture is never picked (see MORPH_SKIP).
 */
export function pickMorphElements(scope: HTMLElement | null, selector: string, max: number, needVisible: boolean): HTMLElement[] {
  if (!scope) return []
  // About: only ONE card morphs, the main "A bit about me" card (its heading travels inside it). The other cards just dissolve.
  if (scope.id === 'about' && selector === MORPH_CARD) {
    const intro = scope.querySelector<HTMLElement>('[data-step="intro"]')
    return intro ? [intro] : []
  }
  const vh = window.innerHeight
  const onScreen = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    if (r.width < 80 || r.height < 40) return false
    const shown = Math.min(r.bottom, vh) - Math.max(r.top, 0)
    if (shown < Math.min(r.height, vh) * 0.6) return false
    return !needVisible || Number(getComputedStyle(el).opacity) > 0.5
  }
  // Carousel sections (Work): the card in the centre leads and morphs alone, even though it holds a picture
  const lead = selector === MORPH_CARD ? Array.from(scope.querySelectorAll<HTMLElement>(MORPH_LEAD)).filter(onScreen).slice(0, 1) : []
  const rest = Array.from(scope.querySelectorAll<HTMLElement>(selector))
    .filter((el) => {
      if (lead.length) return false
      if (el.parentElement?.closest(MORPH_ANY)) return false // only outermost elements
      if (el.matches(MORPH_SKIP) || el.querySelector(MORPH_SKIP)) return false // pictures never morph
      return onScreen(el)
    })
    .sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)
  return [...lead, ...rest].slice(0, max)
}

/** The section that covers the middle of the screen right now */
export function sectionAtMiddle(order: string[]): HTMLElement | null {
  const mid = window.innerHeight / 2
  for (const id of order) {
    const el = document.getElementById(id)
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (r.top <= mid && r.bottom > mid) return el
  }
  return null
}

/**
 * After the page has jumped straight to a section (no scrolling in between), the scroll animations of everything that is
 * now behind you OR already on screen are finished at once, without being played: nobody should see the destination's
 * entrance animations (cards lifting, chips popping, counters ticking) start AFTER the cut, which is what made the
 * elements scatter and re-assemble when a morph ended. Scrubbed animations are only finished once they are fully passed;
 * the others as soon as their start line has been crossed. Animations of sections still below the screen are left alone.
 *
 * `pending` must be taken with ScrollTrigger.getAll() BEFORE the jump: a `once` trigger removes itself from that list the
 * moment it fires, and the jump itself fires them.
 */
export function finishPassedTriggers(pending: ScrollTrigger[] = ScrollTrigger.getAll()) {
  ScrollTrigger.update()
  const y = window.scrollY
  pending.forEach((st) => {
    const anim = st.animation
    if (!anim) return
    const reached = st.vars.scrub ? st.end <= y : st.start <= y
    if (reached && anim.progress() < 1) anim.progress(1, false)
  })
}
