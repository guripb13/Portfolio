import { getLite, useLiteMode } from './liteMode'
import { useReducedMotion } from './useMedia'

/**
 * True when motion should be minimized: either the OS/browser requests it
 * (prefers-reduced-motion: reduce), or the person has turned the site's own
 * Animations toggle off (see AnimationsToggle.tsx / lib/liteMode.ts).
 *
 * Use this in place of a bare `window.matchMedia('(prefers-reduced-motion: reduce)').matches`
 * wherever the check runs fresh on every interaction (hover, click, drag, scroll): it always
 * reads the current state, so turning Animations off takes effect from the very next interaction,
 * with no extra wiring needed.
 */
export const shouldReduceMotion = () =>
  getLite() || (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)

/**
 * React hook version of shouldReduceMotion(): re-renders live when either the OS setting or the
 * Animations toggle changes, so a component can key a continuous effect (a GSAP ticker, a canvas
 * loop, Lenis' smooth-scroll settings) directly off it instead of reading it once at mount.
 */
export const useShouldReduceMotion = () => {
  const lite = useLiteMode()
  const osReduced = useReducedMotion()
  return lite || osReduced
}
