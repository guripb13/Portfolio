import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLenis } from 'lenis/react'
import { gsap, ScrollTrigger, useGSAP } from '../lib/gsap'
import { throttle } from '../lib/perf'
import { BubbleSpring } from '../lib/bubbleSpring'
import { shouldReduceMotion } from '../lib/motion'
import ThemeToggle from './ThemeToggle'
import AnimationsToggle from './AnimationsToggle'

import ShareButton from './ShareButton'

const links = [
  { id: 'about', label: 'About' },
  { id: 'work', label: 'Work' },
  { id: 'experience', label: 'Experience' },
  { id: 'contact', label: 'Contact' },
]

// Page order, top to bottom (must match the order of the sections in App.tsx).
const SECTION_ORDER = ['top', ...links.map((l) => l.id)]

/**
 * Transition style of the full-screen veil while the page glides to a section:
 *  - 'blur'  : the original strong blur, used when moving to a neighbouring section (About ↔ Work ↔ Experience ↔ Contact)
 *  - 'glass' : fallback for a skipped section on browsers without View Transitions: a touch of blur and a fade through
 *              the page's own background colour (never white on the dark theme)
 *  - 'gaussian': a far jump to or from the home screen (Hero): a smooth Gaussian blur fades in, the page cuts to the
 *              destination while it is covered, and the blur fades away. Never a morph.
 *
 * When a section is skipped and the browser supports View Transitions, the page does NOT use the veil at all: the browser
 * snapshots the current view, cuts to the destination and cross-dissolves the two real views (see MORPH_* below).
 * The one exception is the home screen (Hero): a far jump to or from it never morphs and uses the 'gaussian' veil.
 */
type VeilMode = 'blur' | 'glass' | 'gaussian'

// Fallback morph (jump that skips a section, no View Transitions): total time in seconds and the blur at its peak, in px
const GLASS_MORPH_DURATION = 0.55
const GLASS_MORPH_BLUR = 2.5

// Far jump to or from the home screen (Hero): peak Gaussian blur in px and total time in seconds. Never a morph.
const GAUSSIAN_DURATION = 0.55
const GAUSSIAN_BLUR_DESKTOP = 12
const GAUSSIAN_BLUR_MOBILE = 7

// Real morph (View Transitions): the source view dissolves into the destination view.
const MORPH_MS = 700
const MORPH_BLUR_DESKTOP = 8
const MORPH_BLUR_MOBILE = 0
// Blur of the paired cards and headings at the moment they are most out of focus, in px
const MORPH_PAIR_BLUR_DESKTOP = 12
const MORPH_PAIR_BLUR_MOBILE = 7
const canViewTransition = () => typeof (document as Document & { startViewTransition?: unknown }).startViewTransition === 'function'

interface NavbarProps {
  isHidden?: boolean
}

const MORPH_CARD = '.glass'
const MORPH_HEAD = 'h2'
const MORPH_ANY = `${MORPH_CARD}, ${MORPH_HEAD}`
// Pictures never morph: an element that is, or contains, one of these is left out (it just dissolves with the page)
const MORPH_SKIP = 'img, picture, video, canvas, [data-no-morph]'
const MORPH_CARDS_DESKTOP = 4
const MORPH_CARDS_MOBILE = 2
const setMorphName = (el: HTMLElement, name: string) => el.style.setProperty('view-transition-name', name)
const clearMorphName = (el: HTMLElement) => el.style.removeProperty('view-transition-name')

/**
 * The biggest top-level elements of one kind (cards, or headings) that are on screen in a section: the elements that
 * morph. The nth one of the section you leave is paired with the nth one of the section you land on, so each card flies
 * and reshapes into its counterpart while the pages dissolve underneath, instead of two screenshots simply being laid
 * over each other. Cards pair with cards and headings with headings, so nothing is stretched into a very different shape.
 * Few, large elements only: every one is a separate layer, and phones have little room for layers.
 * Anything that is or contains a picture is never picked (see MORPH_SKIP).
 */
function pickMorphElements(scope: HTMLElement | null, selector: string, max: number, needVisible: boolean): HTMLElement[] {
  if (!scope) return []
  const vh = window.innerHeight
  return Array.from(scope.querySelectorAll<HTMLElement>(selector))
    .filter((el) => {
      if (el.parentElement?.closest(MORPH_ANY)) return false // only outermost elements
      if (el.matches(MORPH_SKIP) || el.querySelector(MORPH_SKIP)) return false // pictures never morph
      const r = el.getBoundingClientRect()
      if (r.width < 80 || r.height < 40) return false
      const shown = Math.min(r.bottom, vh) - Math.max(r.top, 0)
      if (shown < Math.min(r.height, vh) * 0.6) return false
      return !needVisible || Number(getComputedStyle(el).opacity) > 0.5
    })
    .sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)
    .slice(0, max)
}

/** The section that covers the middle of the screen right now */
function sectionAtMiddle(): HTMLElement | null {
  const mid = window.innerHeight / 2
  for (const id of SECTION_ORDER) {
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
function finishPassedTriggers(pending: ScrollTrigger[] = ScrollTrigger.getAll()) {
  ScrollTrigger.update()
  const y = window.scrollY
  pending.forEach((st) => {
    const anim = st.animation
    if (!anim) return
    const reached = st.vars.scrub ? st.end <= y : st.start <= y
    if (reached && anim.progress() < 1) anim.progress(1, false)
  })
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
// Gentler than cubic: used for the veils so they fade in and out without a visible start or stop
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2

// Minimum and maximum scroll time in seconds.
const MIN_DURATION = 0.45
const MAX_DURATION = 0.8

const NAV_REACH = 90
const BORDER = 1.5

// Liquid "mercury" motion of the Back to top button (tune here)
const NECK_GAP = 7       // px of clear space between pill and button at which the liquid neck pinches off
const NECK_FAT = 0.5     // how fat the neck is while pill and button still overlap
const NECK_SOFT = 1.25   // how the neck thins while it stretches: higher = thick for longer, then thins faster at the end
const CAP_PULL = 2       // px the pill's left end is drawn toward the button while the neck holds
const CAP_K = 380        // stiffness of that pill end springing back when the neck lets go (damping ratio about 0.32)
const CAP_C = 12.5
const JELLY = 0.013      // how much the button stretches along its path per unit of speed
const JELLY_K = 520      // squash and stretch spring (damping ratio about 0.34): a short, soft wobble after it stops
const JELLY_C = 15.5

interface NavShapeOpts {
  w: number
  h: number
  bx: number        // button centre x
  outerR: number    // pill cap radius
  outerBr: number   // button radius while the neck exists (a circle)
  rx?: number       // button radii once it is free (squash and stretch). Default: outerBr
  ry?: number
  pull?: number     // px the pill's left end is drawn toward the button
  inset?: number
}

const f = (n: number) => Number(n.toFixed(2))

/**
 * Builds the SVG path string for the nav pill and the Back to top button that pours out of it like a drop of mercury.
 * Coordinates are local to the `.nav-shape` container (which has left: -NAV_REACH).
 * While the two are close, one outline joins them with a smooth liquid neck (the classic metaball bridge). The neck
 * is fat while they overlap, thins as they part and pinches to nothing at NECK_GAP, then it is pill + button.
 * The neck only depends on where the two shapes are, so the same code gives the pour out AND the pull back in.
 */
function navShapePath(opts: NavShapeOpts): string {
  const { w, h, bx, outerR, outerBr, inset = 0 } = opts
  const x0 = NAV_REACH
  const cy = h / 2
  const cx = x0 + h / 2 - (opts.pull ?? 0) // cap centre

  const top = inset
  const bottom = Math.max(top, h - inset)
  const R = Math.max(0, outerR - inset)
  const Br = Math.max(0, outerBr - inset)
  const navRight = Math.max(cx, x0 + w - outerR)

  // Standard nav capsule path (clockwise)
  const pillP = `M ${f(cx)} ${f(top)} L ${f(navRight)} ${f(top)} A ${f(R)} ${f(R)} 0 0 1 ${f(navRight)} ${f(bottom)} L ${f(cx)} ${f(bottom)} A ${f(R)} ${f(R)} 0 0 1 ${f(cx)} ${f(top)} Z`

  // State 1: Button still inside the left cap
  const d = cx - bx
  if (d <= outerR - outerBr || R <= 0 || Br <= 0) {
    return pillP
  }

  // Freestanding button: a circle, or an ellipse while it squashes and stretches (clockwise)
  const erx = Math.max(0, (opts.rx ?? outerBr) - inset)
  const ery = Math.max(0, (opts.ry ?? outerBr) - inset)
  const freeP =
    `${pillP} M ${f(bx - erx)} ${f(cy)} A ${f(erx)} ${f(ery)} 0 1 1 ${f(bx + erx)} ${f(cy)} ` +
    `A ${f(erx)} ${f(ery)} 0 1 1 ${f(bx - erx)} ${f(cy)} Z`

  // State 2: neck has pinched off (or is too thin to see): pill + button
  const gap = d - outerR - outerBr
  const s = gap > 0 ? gap / NECK_GAP : 0
  const v = s >= 1 ? 0 : NECK_FAT * Math.pow(1 - s, NECK_SOFT) // 0 = no neck
  if (v < 0.01) return freeP

  // State 3: one outline, pill + liquid neck + button.
  // Both circles lie on the same horizontal line; the neck leaves the cap at angle t1 and the button at angle t2.
  const PI = Math.PI
  // The angles come from the OUTER radii, so the inset outline (the border ring) follows the outer one at an even width
  const overlap = d < outerR + outerBr
  const u1 = overlap ? Math.acos(clamp((outerR * outerR + d * d - outerBr * outerBr) / (2 * outerR * d), -1, 1)) : 0
  const u2 = overlap ? Math.acos(clamp((outerBr * outerBr + d * d - outerR * outerR) / (2 * outerBr * d), -1, 1)) : 0
  const spread = Math.acos(clamp((outerR - outerBr) / d, -1, 1))
  const t1 = u1 + (spread - u1) * v
  const t2 = u2 + (PI - u2 - spread) * v

  const a1 = PI + t1 // cap, upper
  const a2 = PI - t1 // cap, lower
  const a3 = 2 * PI - t2 // button, upper
  const a4 = t2 // button, lower
  const p1x = cx + Math.cos(a1) * R, p1y = cy + Math.sin(a1) * R
  const p2x = cx + Math.cos(a2) * R, p2y = cy + Math.sin(a2) * R
  const p3x = bx + Math.cos(a3) * Br, p3y = cy + Math.sin(a3) * Br
  const p4x = bx + Math.cos(a4) * Br, p4y = cy + Math.sin(a4) * Br

  // Bezier handles: leave each circle along its tangent, shorter handles = thinner neck
  const d2 = Math.min(v * 2.4, Math.hypot(p1x - p3x, p1y - p3y) / (R + Br)) * Math.min(1, (d * 2) / (outerR + outerBr))
  const r1 = R * d2
  const r2 = Br * d2
  const HP = PI / 2
  const h1x = p1x + Math.cos(a1 - HP) * r1, h1y = p1y + Math.sin(a1 - HP) * r1
  const h2x = p2x + Math.cos(a2 + HP) * r1, h2y = p2y + Math.sin(a2 + HP) * r1
  const h3x = p3x + Math.cos(a3 + HP) * r2, h3y = p3y + Math.sin(a3 + HP) * r2
  const h4x = p4x + Math.cos(a4 - HP) * r2, h4y = p4y + Math.sin(a4 - HP) * r2

  const far = t2 < HP ? 1 : 0 // the far side of the button is more than half its circle
  const path =
    `M ${f(cx)} ${f(top)} ` +
    `L ${f(navRight)} ${f(top)} ` +
    `A ${f(R)} ${f(R)} 0 0 1 ${f(navRight)} ${f(bottom)} ` +
    `L ${f(cx)} ${f(bottom)} ` +
    `A ${f(R)} ${f(R)} 0 0 1 ${f(p2x)} ${f(p2y)} ` +
    `C ${f(h2x)} ${f(h2y)} ${f(h4x)} ${f(h4y)} ${f(p4x)} ${f(p4y)} ` +
    `A ${f(Br)} ${f(Br)} 0 ${far} 1 ${f(p3x)} ${f(p3y)} ` +
    `C ${f(h3x)} ${f(h3y)} ${f(h1x)} ${f(h1y)} ${f(p1x)} ${f(p1y)} ` +
    `A ${f(R)} ${f(R)} 0 0 1 ${f(cx)} ${f(top)} ` +
    `Z`
  return path.includes('NaN') ? freeP : path
}

/*
 * Fixes for the rainbow glow around the nav (they override the rules in index.css, so that file does not change):
 *  1. gemini-spin also animated an unregistered CSS variable (--gemini-angle). That forced the whole glow to repaint
 *     in one piece every 7 seconds, a periodic micro-stutter. It now only rotates (compositor only).
 *  2. Hovering the nav changed animation-duration, which makes a running animation JUMP. The speed-up is now
 *     done in Navbar.tsx through playbackRate, which is eased and never jumps.
 *  3. gemini-aura-pulse animated filter: blur() on a large layer, forever. That is the most expensive thing on the page
 *     to animate. The blur is now fixed and only opacity + scale breathe (the look is the same).
 */
const NAV_FIX_CSS = `
@keyframes gemini-spin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}
@keyframes gemini-aura-pulse {
  0%, 100% { opacity: .65; transform: scale(1); }
  50% { opacity: .88; transform: scale(1.035); }
}
.group\\/nav:hover .gemini-conic-stream { animation-duration: 14s; }
.gemini-aura-ambient { filter: blur(16px); }

/* Section morph (View Transitions): the old view and the new view are real snapshots of the page. The old one softens,
   shrinks a hair and fades out while the new one starts slightly larger and out of focus, then focuses and settles into
   place underneath it. Both share one ease-in-out curve, so the whole page (backgrounds included) is visibly half-way
   between the two views in the middle of the morph, instead of staying on the old one until the very end. */
@keyframes nav-morph-out {
  from { opacity: 1; filter: blur(0px); transform: scale(1); }
  to   { opacity: 0; filter: blur(var(--nav-morph-blur, 0px)); transform: scale(0.985); }
}
@keyframes nav-morph-in {
  from { filter: blur(var(--nav-morph-blur, 0px)); transform: scale(1.02); }
  to   { filter: blur(0px); transform: scale(1); }
}
/* The destination stays fully opaque the whole time and only the old view fades away over it: the same exact cross-dissolve,
   but one moving layer instead of two blended ones (no blend mode), which is what keeps it smooth on phones. */
html.nav-morph::view-transition-group(root) { animation-duration: var(--nav-morph-ms, 700ms); }
html.nav-morph::view-transition-old(root),
html.nav-morph::view-transition-new(root) {
  animation-duration: var(--nav-morph-ms, 700ms);
  animation-timing-function: cubic-bezier(0.45, 0, 0.3, 1);
  animation-fill-mode: both;
  mix-blend-mode: normal;
  transform-origin: 50% 50%;
}
html.nav-morph::view-transition-old(root) { animation-name: nav-morph-out; z-index: 2; }
html.nav-morph::view-transition-new(root) { animation-name: nav-morph-in; }
/* The paired cards and headings: each one travels from its place to its counterpart's place and reshapes, crossfading */
html.nav-morph::view-transition-group(*) {
  animation-duration: var(--nav-morph-ms, 700ms);
  animation-timing-function: cubic-bezier(0.5, 0, 0.35, 1);
  animation-fill-mode: both;
}
html.nav-morph::view-transition-old(*),
html.nav-morph::view-transition-new(*) { width: 100%; height: 100%; object-fit: fill; mix-blend-mode: normal; }
/* A paired card is captured on its own, without the page behind it, so its backdrop blur has nothing to blur and would
   paint as a pale, square-cornered plate. The blur is switched off on the paired cards for the length of the morph. */
html.nav-morph [style*="view-transition-name: morph-"] { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
/* The pairs rack focus while they travel: the card you leave softens into a Gaussian blur as it fades, and the card you land on
   starts out of focus and sharpens into place. The arriving card stays fully opaque (only the leaving one fades over it), so
   there is still no blend mode and no see-through dip, and exactly one card is ever visible in each spot. */
@keyframes nav-morph-pair-fade { from { opacity: 1; } to { opacity: 0; } }
@keyframes nav-morph-pair-blur-out { from { filter: blur(0px); } to { filter: blur(var(--nav-morph-pair-blur, 0px)); } }
@keyframes nav-morph-pair-blur-in { from { filter: blur(var(--nav-morph-pair-blur, 0px)); } to { filter: blur(0px); } }
/* The leaving card blurs quickly (so the two sets of text never show as readable double exposure) while it fades on the ease-in curve.
   The arriving card stays out of focus until the old one is mostly gone, then sharpens and settles softly. */
html.nav-morph::view-transition-old(*) {
  animation-name: nav-morph-pair-fade, nav-morph-pair-blur-out;
  animation-timing-function: cubic-bezier(0.42, 0, 1, 1), cubic-bezier(0.2, 0.6, 0.4, 1);
  z-index: 2;
}
html.nav-morph::view-transition-new(*) {
  animation-name: nav-morph-pair-blur-in;
  animation-timing-function: cubic-bezier(0.35, 0, 0.25, 1);
}
/* Phones only: the frosted backdrop blur of the cards is re-computed on every frame of the live destination view, which is the
   most expensive thing in the morph. It is switched off for the length of the morph (about half a second). */
html.nav-morph-lite section, html.nav-morph-lite section * { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
/* Neighbouring glide: while the blur veil is strong (the middle of the glide, when the page moves fastest), the cards' own
   frosted backdrop blur is switched off, so the GPU re-blurs the screen once per frame instead of once per card. It is
   switched on and off only while the veil hides the change. */
html.nav-glide-lite section, html.nav-glide-lite section * { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
/* The floating navigation stays crisp and live: it is lifted out of the dissolve */
html.nav-morph [data-vt="nav"] { view-transition-name: site-nav; }
html.nav-morph [data-vt="bar"] { view-transition-name: site-bar; }
html.nav-morph [data-vt="top"] { view-transition-name: site-top; }
html.nav-morph::view-transition-group(site-nav),
html.nav-morph::view-transition-group(site-bar),
html.nav-morph::view-transition-group(site-top) { animation: none; }
html.nav-morph::view-transition-old(site-nav),
html.nav-morph::view-transition-old(site-bar),
html.nav-morph::view-transition-old(site-top) { display: none; }
html.nav-morph::view-transition-new(site-nav),
html.nav-morph::view-transition-new(site-bar),
html.nav-morph::view-transition-new(site-top) { animation: none; mix-blend-mode: normal; }
`

/**
 * Floating glass pill navigation. The Home section uses a Gaussian blur transition; all other section
 * changes use a content morph when View Transitions are available.
 */
export default function Navbar({ isHidden = false }: NavbarProps) {
  const lenis = useLenis()
  const entrance = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLDivElement>(null)
  const ulRef = useRef<HTMLUListElement>(null)
  const pill = useRef<HTMLSpanElement>(null)
  // Spring physics of the highlight bubble (created on first use, once the pill element exists)
  const bubbleRef = useRef<BubbleSpring | null>(null)
  const veil = useRef<HTMLDivElement>(null)
  const morphNames = useRef<HTMLElement[]>([]) // elements currently carrying a view-transition-name
  const morphToken = useRef(0) // identifies the latest glide so a superseded one never cleans up after the new one
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({})
  const pillVisible = useRef(false)
  const spyLocked = useRef(false)
  const syncSpy = useRef<() => void>(() => {})
  const lockTimer = useRef<number | undefined>(undefined)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    pointerX: number
    centerOffsetX: number
    pillWidth: number
    pillHeight: number
    pillY: number
    targetId: string
    dragging: boolean
  } | null>(null)
  const suppressClickRef = useRef(false)
  const suppressClickTimer = useRef<number | undefined>(undefined)
  // The running glide (a GSAP-ticker callback), or null when nothing is gliding
  const glideRef = useRef<(() => void) | null>(null)
  // Section the person clicked: stays highlighted until they scroll on their own (stops the highlight flipping to a neighbour on landing)
  const pinnedRef = useRef<string | null>(null)
  // Horizontal centres of the nav links, measured once per hover instead of on every mouse move
  const centersRef = useRef<{ id: string; x: number }[] | null>(null)
  // Speed of the rotating rainbow: eased with the Web Animations API so it never jumps
  const spinRate = useRef({ v: 1 })
  const lastVeil = useRef('')
  const lastVeilFilter = useRef('none')
  const [active, setActive] = useState('')
  const activeRef = useRef('')
  activeRef.current = active
  const previousActiveRef = useRef('')
  const animState = useRef({
    focusX: 50,
    radius: 240,
    focusOpacity: 0,
    baseOpacity: 0.3,
    auraOpacity: 0.22,
    transitSurge: 1.0,
  })
  const isHoveringRef = useRef(false)
  const hoveredButtonRef = useRef<string | null>(null)

  // Mobile detection (< 768px, same breakpoint as custom cursor)
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  )
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const on = () => setIsMobile(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  // Back to top live shape stretch & button refs
  const btnWrapperRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const arrowIconRef = useRef<SVGSVGElement>(null)
  const shapeRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const springToRef = useRef<(target: 0 | 1) => void>(() => {})

  // Mobile Back-to-top refs
  const mobileBtn = useRef<HTMLButtonElement>(null)
  const mobileRipple = useRef<HTMLSpanElement>(null)
  const mobileTl = useRef<gsap.core.Timeline | null>(null)

  // BACK-TO-TOP visibility (desktop AND mobile use this one value).
  // It appears once the page has been scrolled past the middle of the About section and goes away again when you come back above it.
  // It depends only on the scroll position (never on which nav item is highlighted), and has a dead-band so it can never flap
  // on and off, or restart its animation, while you scroll through the next sections.
  const ABOUT_TRIGGER = 0.5   // 0.5 = half of the About section. Change to 0.3, 0.7, etc. to tune.
  const HIDE_BAND = 80        // px of scrolling back up before the button hides again
  const [pastAbout, setPastAbout] = useState(false)
  const showTop = pastAbout
  const mobileShowTop = pastAbout

  useEffect(() => {
    let frame = 0
    let shown = false
    const update = () => {
      frame = 0
      const about = document.getElementById('about')
      if (!about) return
      const rect = about.getBoundingClientRect()
      const triggerY = rect.top + window.scrollY + rect.height * ABOUT_TRIGGER
      const next = shown ? window.scrollY >= triggerY - HIDE_BAND : window.scrollY >= triggerY
      if (next !== shown) {
        shown = next
        setPastAbout(next)
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [])

  // Entrance animation (runs on its own wrapper so other nav animations can't kill it)
  useGSAP(() => {
    const el = entrance.current
    if (!el) return
    if (shouldReduceMotion()) {
      gsap.set(el, { y: 0, opacity: 1 })
      return
    }
    gsap.fromTo(
      el,
      { y: -30, opacity: 0 },
      {
        y: 0,
        opacity: 1,
        duration: 0.8,
        delay: 0.15,
        ease: 'expo.out',
        clearProps: 'transform,opacity',
      },
    )
  }, { scope: entrance })

  // DESKTOP: live nav-shape stretch and button emerge effect (>= 768px only)
  useEffect(() => {
    if (isMobile) return
    const host = shapeRef.current
    const body = bodyRef.current
    const wrap = btnWrapperRef.current
    const btn = buttonRef.current
    const arrow = arrowIconRef.current
    if (!host || !body || !wrap || !btn) return

    const reduced = shouldReduceMotion()
    const big = window.innerWidth >= 640
    const r = big ? 22 : 18
    const D = big ? 58 : 50 // final distance from the nav

    // p: how far the button has poured out (0 = inside the pill, 1 = resting place)
    // b: how far the pill's left end is drawn toward the button, sg: squash and stretch of the button. Both are springs.
    const s = { p: 0, v: 0, target: 0 as 0 | 1, b: 0, bv: 0, sg: 0, sv: 0 }
    let raf = 0
    let last = 0
    let interactive = false
    let glowTimer = 0
    let lastPathKey = ''

    let navW = body.offsetWidth || 400
    let navH = body.offsetHeight || 48

    const clipEls = host.querySelectorAll<HTMLElement>('[data-clip]')

    // Clear space between pill and button at progress p (negative = they overlap), and whether the button is still hidden in the cap
    const gapAt = (p: number, pull = 0) => {
      const br = r * (0.6 + 0.4 * Math.min(p, 1.05))
      const d = navH / 2 - r + D * p - pull // cap centre to button centre
      return { gap: d - navH / 2 - br, hidden: d <= navH / 2 - br }
    }

    const playGlow = () => {
      if (reduced) return
      btn.classList.remove('is-glow')
      void btn.offsetWidth // restart the animation
      btn.classList.add('is-glow')
      window.clearTimeout(glowTimer)
      glowTimer = window.setTimeout(() => btn.classList.remove('is-glow'), 2400)
    }
    const stopGlow = () => {
      window.clearTimeout(glowTimer)
      btn.classList.remove('is-glow')
    }

    wrap.style.transformOrigin = 'center center'

    const render = () => {
      const p = s.p
      const scale = 0.6 + 0.4 * Math.min(p, 1.05)

      // Squash and stretch: only once the neck has let go, so the shape never jumps at the pinch
      const { gap } = gapAt(p, s.b)
      const sg = clamp(s.sg, -0.08, 0.08) * clamp((gap - NECK_GAP) / 6, 0, 1)
      const sx = 1 + sg
      const sy = 1 / sx

      // Direct transform for button wrapper
      wrap.style.transform = `translate3d(${-D * p}px, 0, 0) scale(${(scale * sx).toFixed(4)}, ${(scale * sy).toFixed(4)})`
      // Fade the whole button (background, ring, arrow) so it is fully invisible while hidden behind the nav
      const wrapOpacity = clamp((p - 0.15) / 0.45, 0, 1)
      wrap.style.opacity = wrapOpacity.toFixed(3)
      wrap.style.visibility = wrapOpacity === 0 ? 'hidden' : 'visible'
      // Smooth Hermite interpolation for arrow opacity and subtle drift
      const arrowProgress = clamp((p - 0.32) / 0.48, 0, 1)
      const arrowT = arrowProgress * arrowProgress * (3 - 2 * arrowProgress)
      if (arrow) {
        arrow.style.opacity = String(arrowT)
        arrow.style.transform = `translate3d(0, ${(5 * (1 - arrowT)).toFixed(2)}px, 0)`
      }

      // Geometry coordinates
      const bx = NAV_REACH + r - D * p
      const outerR = navH / 2
      const outerBr = r * scale

      // Skip path rebuild when key hasn't changed
      const clipKey = `${p.toFixed(4)}|${s.b.toFixed(3)}|${sg.toFixed(4)}|${navW}|${navH}`
      if (clipKey !== lastPathKey) {
        lastPathKey = clipKey
        const shape = { w: navW, h: navH, bx, outerR, outerBr, rx: outerBr * sx, ry: outerBr * sy, pull: s.b }
        const outer = navShapePath({ ...shape, inset: 0 })
        const inner = navShapePath({ ...shape, inset: BORDER })
        const outerVal = `path("${outer}")`
        const innerVal = `path("${inner}")`
        const ringVal = `path(evenodd, "${outer} ${inner}")`

        clipEls.forEach((el) => {
          const kind = el.getAttribute('data-clip')
          const val = kind === 'outer' ? outerVal : kind === 'inner' ? innerVal : ringVal
          el.style.clipPath = val
          el.style.setProperty('-webkit-clip-path', val)
        })
      }

      host.classList.add('is-ready')

      const on = s.target === 1 && p > 0.7
      if (on !== interactive) {
        interactive = on
        wrap.style.pointerEvents = on ? 'auto' : 'none'
        btn.style.pointerEvents = on ? 'auto' : 'none'
        btn.tabIndex = on ? 0 : -1
        btn.setAttribute('aria-hidden', on ? 'false' : 'true')
      }
    }

    const frame = (now: number) => {
      const dt = Math.min(Math.max((now - last) / 1000, 0), 1 / 30)
      last = now
      const showing = s.target === 1
      // pour out: k = 150, damping ratio 0.7 (~5% overshoot, a soft settle)
      // pull back in: k = 200, damping ratio 0.95 (almost critically damped, so it is absorbed without a bounce)
      const k = showing ? 150 : 200
      const c = 2 * (showing ? 0.7 : 0.95) * Math.sqrt(k)
      // The pill's left end is drawn toward the button while the neck holds, and springs back when it lets go
      const { gap, hidden } = gapAt(s.p)
      const bTarget = !hidden && gap < NECK_GAP ? CAP_PULL * Math.pow(gap <= 0 ? 1 : 1 - gap / NECK_GAP, 0.35) : 0
      const steps = 6
      const h = dt / steps
      for (let i = 0; i < steps; i++) {
        s.v += (-k * (s.p - s.target) - c * s.v) * h
        s.p += s.v * h
        s.bv += (-CAP_K * (s.b - bTarget) - CAP_C * s.bv) * h
        s.b += s.bv * h
        // the button stretches along its path while it moves fast and wobbles back to round once it stops
        const stretch = clamp(Math.abs(s.v) * JELLY, 0, 0.07)
        s.sv += (-JELLY_K * (s.sg - stretch) - JELLY_C * s.sv) * h
        s.sg += s.sv * h
      }
      if (s.target === 0 && s.p < 0) {
        s.p = 0
        s.v = 0
      }
      render()

      if (
        Math.abs(s.p - s.target) < 0.0004 && Math.abs(s.v) < 0.006 &&
        Math.abs(s.b) < 0.01 && Math.abs(s.bv) < 0.3 && Math.abs(s.sg) < 0.002 && Math.abs(s.sv) < 0.05
      ) {
        s.p = s.target
        s.v = s.b = s.bv = s.sg = s.sv = 0
        render()
        host.classList.remove('is-moving')
        if (s.target === 1) playGlow()
        raf = 0
        return
      }
      raf = requestAnimationFrame(frame)
    }

    springToRef.current = (t) => {
      if (t === 0) stopGlow()
      s.target = t
      if (reduced) {
        s.p = t
        s.v = s.b = s.bv = s.sg = s.sv = 0
        render()
        if (t === 1) playGlow()
        return
      }
      host.classList.add('is-moving')
      if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }

    // Measure nav body dimensions using offsetWidth & offsetHeight
    const measure = () => {
      const w = body.offsetWidth
      const h = body.offsetHeight
      if (w > 0 && h > 0 && (w !== navW || h !== navH)) {
        navW = w
        navH = h
        render()
      }
    }

    const ro = new ResizeObserver(measure)
    ro.observe(body)

    render() // initial render

    return () => {
      ro.disconnect()
      if (raf) cancelAnimationFrame(raf)
      stopGlow()
      host.classList.remove('is-moving')
      springToRef.current = () => {}
    }
  }, [isMobile])

  // MOBILE: paint the dark glass surface + thin border ring as a plain static pill (the desktop effect never runs on mobile)
  useEffect(() => {
    if (!isMobile) return
    const host = shapeRef.current
    const body = bodyRef.current
    if (!host || !body) return

    const clipEls = host.querySelectorAll<HTMLElement>('[data-clip]')

    const apply = () => {
      const w = body.offsetWidth
      const h = body.offsetHeight
      if (!w || !h) return
      // bx puts the (unused) button exactly on the left cap, so navShapePath returns a plain pill
      const base = { w, h, bx: NAV_REACH + h / 2, outerR: h / 2, outerBr: 0 }
      const outer = navShapePath({ ...base, inset: 0 })
      const inner = navShapePath({ ...base, inset: BORDER })
      clipEls.forEach((el) => {
        const kind = el.getAttribute('data-clip')
        const val =
          kind === 'outer' ? `path("${outer}")`
          : kind === 'inner' ? `path("${inner}")`
          : `path(evenodd, "${outer} ${inner}")`
        el.style.clipPath = val
        el.style.setProperty('-webkit-clip-path', val)
      })
      host.classList.add('is-ready')
    }

    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(body)
    return () => ro.disconnect()
  }, [isMobile])

  // DESKTOP: drive the spring. Show instantly, hide after a tiny delay so scroll-spy flicker can't make it flap.
  useEffect(() => {
    if (isMobile) return
    const id = window.setTimeout(() => springToRef.current(showTop ? 1 : 0), showTop ? 0 : 90)
    return () => window.clearTimeout(id)
  }, [showTop, isMobile])

  // MOBILE: Build fluid bottom-center emergence timeline (< 768px)
  useEffect(() => {
    if (!isMobile || !mobileBtn.current) return
    const btn = mobileBtn.current
    const ripple = mobileRipple.current
    const icon = btn.querySelector('svg')
    const reduced = shouldReduceMotion()

    const tl = gsap.timeline({ paused: true })

    if (reduced) {
      gsap.set(btn, { autoAlpha: 0 })
      tl.to(btn, { autoAlpha: 1, duration: 0.25, ease: 'power1.out' })
    } else {
      // starts hidden, below its resting place, squashed small like a drop at the bottom edge
      gsap.set(btn, { autoAlpha: 0, y: 70, scaleX: 0.5, scaleY: 0.5, transformOrigin: '50% 100%' })
      if (icon) gsap.set(icon, { y: 10, opacity: 0 })

      tl
        // 1. fade in quickly while rising
        .to(btn, { autoAlpha: 1, duration: 0.25, ease: 'power1.out' }, 0)
        // 2. fluid rise: stretched tall and thin, like a drop being pulled upward
        .to(btn, { y: -10, scaleX: 0.82, scaleY: 1.32, duration: 0.45, ease: 'power3.out' }, 0)
        // 3. heavy, syrupy settle with a wobble
        .to(btn, { y: 0, scaleX: 1, scaleY: 1, duration: 0.75, ease: 'elastic.out(1, 0.42)' }, 0.45)
      // 4. arrow slides up into place
      if (icon) {
        tl.to(icon, { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' }, 0.5)
      }
      // 5. glass ripple ring on landing (the "border" accent)
      if (ripple) {
        tl.fromTo(ripple, { scale: 1, opacity: 0.55 }, { scale: 1.9, opacity: 0, duration: 0.6, ease: 'power2.out' }, 0.62)
      }
    }

    mobileTl.current = tl
    if (mobileShowTop) {
      tl.progress(1)
    }
    return () => {
      tl.kill()
      mobileTl.current = null
    }
  }, [isMobile])

  // MOBILE: Drive timeline from mobileShowTop
  useEffect(() => {
    const tl = mobileTl.current
    if (!isMobile || !tl) return
    if (mobileShowTop) {
      tl.timeScale(1).play()
    } else {
      tl.timeScale(1.3).reverse()
    }
  }, [mobileShowTop, isMobile])

  const unlockSpy = useCallback(() => {
    if (lockTimer.current !== undefined) {
      window.clearTimeout(lockTimer.current)
      lockTimer.current = undefined
    }
    spyLocked.current = false
    syncSpy.current()
  }, [])

  const lockSpy = useCallback((durationMs = 1500) => {
    if (lockTimer.current !== undefined) {
      window.clearTimeout(lockTimer.current)
    }
    spyLocked.current = true
    lockTimer.current = window.setTimeout(() => {
      spyLocked.current = false
      lockTimer.current = undefined
      syncSpy.current()
    }, durationMs)
  }, [])

    // Applies the fixed backdrop veil during glides.
    // 'blur' (neighbouring sections): blur, plus a dark tint in dark mode only.
    // 'glass' (fallback when a section is skipped): a little blur and a fade through the page's own background colour.
  const applyVeil = useCallback((progress: number, maxBlurPx: number, mode: VeilMode = 'blur') => {
    if (!veil.current) return
    const style = veil.current.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }
    if (progress <= 0.001) {
      if (lastVeil.current === 'off') return
      lastVeil.current = 'off'
      lastVeilFilter.current = 'none'
      document.documentElement.style.setProperty('--cursor-toggle-glide-blur', '0px')
      style.backdropFilter = 'none'
      if ('webkitBackdropFilter' in style) style.webkitBackdropFilter = 'none'
      style.backgroundColor = 'transparent'
      style.boxShadow = 'none'
      style.opacity = '0'
      return
    }

    // The home transition crossfades a fixed blur instead of recalculating the full-screen filter every frame.
    // Other transitions keep their variable-radius blur.
    const blurPx = mode === 'gaussian' ? maxBlurPx : Math.round(progress * maxBlurPx * 10) / 10
    const isLight = document.documentElement.getAttribute('data-theme') === 'light'

    let filterVal: string
    let tint: string
    let sheen: string
    if (mode === 'glass') {
      const p = Math.round(progress * 100) / 100
      // Covers the cut to the destination with the page's own background colour (near-black in dark mode, soft white
      // only in light mode), so nothing ever glows white on the dark theme.
      filterVal = `blur(${blurPx}px)`
      tint = isLight ? `rgba(238, 242, 251, ${(p * 0.6).toFixed(3)})` : `rgba(5, 6, 13, ${(p * 0.6).toFixed(3)})`
      sheen = 'none'
    } else if (mode === 'gaussian') {
      filterVal = `blur(${blurPx}px)`
      tint = isLight ? 'transparent' : 'rgba(0, 0, 0, 0.10)'
      sheen = 'none'
    } else {
      filterVal = `blur(${blurPx}px)`
      // Light mode: blur only, no dark tint. Dark mode: keep the original dark tint.
      tint = isLight ? 'transparent' : `rgba(0, 0, 0, ${(Math.round(progress * 10) / 100).toFixed(2)})`
      sheen = 'none'
    }
    const veilOpacity = mode === 'gaussian' ? progress.toFixed(3) : '1'
    const key = `${mode}|${filterVal}|${tint}|${sheen}|${veilOpacity}`
    if (lastVeil.current === key) return
    lastVeil.current = key

    const cursorBlurPx = mode === 'gaussian'
      ? Math.round(progress * maxBlurPx * 10) / 10
      : blurPx
    const cursorBlur = `${cursorBlurPx}px`
    if (document.documentElement.style.getPropertyValue('--cursor-toggle-glide-blur') !== cursorBlur) {
      document.documentElement.style.setProperty('--cursor-toggle-glide-blur', cursorBlur)
    }
    if (lastVeilFilter.current !== filterVal) {
      style.backdropFilter = filterVal
      if ('webkitBackdropFilter' in style) style.webkitBackdropFilter = filterVal
      lastVeilFilter.current = filterVal
    }
    if (style.backgroundColor !== tint) style.backgroundColor = tint
    if (style.boxShadow !== sheen) style.boxShadow = sheen
    if (style.opacity !== veilOpacity) style.opacity = veilOpacity
  }, [])

  // Sliding glass bubble update: the BubbleSpring springs the highlight to the active link (no blur, no fixed-duration tween)
  const updatePillPosition = useCallback((animate = true) => {
    const currentActive = activeRef.current
    const pillEl = pill.current
    const ulEl = ulRef.current

    if (!pillEl || !ulEl) return

    if (!currentActive || !linkRefs.current[currentActive]) {
      if (pillVisible.current) {
        pillVisible.current = false
        gsap.to(pillEl, {
          opacity: 0,
          duration: 0.25,
          ease: 'power2.out',
        })
      }
      return
    }

    const targetEl = linkRefs.current[currentActive]
    const targetRect = targetEl.getBoundingClientRect()
    const ulRect = ulEl.getBoundingClientRect()

    const rect = {
      left: targetRect.left - ulRect.left,
      top: targetRect.top - ulRect.top,
      width: targetRect.width,
      height: targetRect.height,
    }

    if (!bubbleRef.current) bubbleRef.current = new BubbleSpring(pillEl)
    const bubble = bubbleRef.current

    const prefersReduced = shouldReduceMotion()

    if (!animate || prefersReduced) {
      pillVisible.current = true
      bubble.snap(rect)
      gsap.set(pillEl, { opacity: 1 })
      return
    }

    if (!pillVisible.current) {
      pillVisible.current = true
      bubble.snap(rect)
      gsap.to(pillEl, {
        opacity: 1,
        duration: 0.25,
        ease: 'power2.out',
      })
      return
    }

    bubble.moveTo(rect)
  }, [])

  // Measure exact position of each section button relative to the nav container
  const getSectionTargetPct = useCallback((sectionId: string): number => {
    if (!sectionId) return 50
    const linkEl = linkRefs.current[sectionId]
    const navEl = nav.current
    if (!linkEl || !navEl) {
      switch (sectionId) {
        case 'about': return 16
        case 'work': return 39
        case 'experience': return 63
        case 'contact': return 85
        default: return 50
      }
    }
    const navRect = navEl.getBoundingClientRect()
    if (navRect.width === 0) return 50
    const linkRect = linkEl.getBoundingClientRect()
    const centerX = linkRect.left + linkRect.width / 2 - navRect.left
    return Math.max(12, Math.min(88, (centerX / navRect.width) * 100))
  }, [])

  const applyStyles = useCallback(() => {
    const el = nav.current
    if (!el) return
    const s = animState.current
    el.style.setProperty('--gradient-focus-x', `${s.focusX.toFixed(2)}%`)
    el.style.setProperty('--gradient-radius', `${s.radius.toFixed(1)}px`)
    el.style.setProperty('--focus-opacity', s.focusOpacity.toFixed(3))
    el.style.setProperty('--base-opacity', s.baseOpacity.toFixed(3))
    el.style.setProperty('--aura-opacity', s.auraOpacity.toFixed(3))
    el.style.setProperty('--transit-surge', s.transitSurge.toFixed(3))
  }, [])

  // Smooth transition to reduced-intensity default idle state
  const transitionToIdle = useCallback((duration = 1.0) => {
    gsap.killTweensOf(animState.current)
    const prefersReduced = shouldReduceMotion()
    if (prefersReduced) {
      animState.current.focusX = 50
      animState.current.radius = 240
      animState.current.focusOpacity = 0
      animState.current.baseOpacity = 0.3
      animState.current.auraOpacity = 0.22
      animState.current.transitSurge = 1.0
      applyStyles()
      return
    }

    gsap.to(animState.current, {
      focusX: 50,
      radius: 240,
      focusOpacity: 0,
      baseOpacity: 0.3,
      auraOpacity: 0.22,
      transitSurge: 1.0,
      duration,
      ease: 'power2.inOut',
      onUpdate: applyStyles,
    })
  }, [applyStyles])

  // Smooth transition between buttons / sections with sudden gradual intensity increase in mid-flight returning to normal
  const animateGradientTransition = useCallback(
    (targetX: number, customDuration?: number) => {
      const prefersReduced = shouldReduceMotion()
      if (prefersReduced) {
        gsap.killTweensOf(animState.current)
        animState.current.focusX = targetX
        animState.current.radius = 50
        animState.current.focusOpacity = 1.0
        animState.current.baseOpacity = 0.08
        animState.current.auraOpacity = 0.85
        animState.current.transitSurge = 1.0
        applyStyles()
        return
      }

      const currentX = animState.current.focusX
      const distance = Math.abs(targetX - currentX)
      // Duration scales slightly with distance across the navbar
      const duration = customDuration ?? clamp(0.55 + (distance / 100) * 0.35, 0.58, 0.88)

      gsap.killTweensOf(animState.current)
      const tl = gsap.timeline()

      // 1. Move position smoothly across navbar from previous button to newer button
      tl.to(
        animState.current,
        {
          focusX: targetX,
          duration,
          ease: 'power2.inOut',
          onUpdate: applyStyles,
        },
        0,
      )

      // 2. Lock in focused active opacities
      tl.to(
        animState.current,
        {
          focusOpacity: 1.0,
          baseOpacity: 0.08,
          auraOpacity: 0.85,
          duration: Math.min(0.25, duration * 0.4),
          ease: 'power1.out',
        },
        0,
      )

      // 3. Radius breathes open slightly in mid-flight then condenses tightly (50px) at target
      tl.to(
        animState.current,
        {
          radius: Math.min(68, Math.max(50, animState.current.radius + 18)),
          duration: duration * 0.42,
          ease: 'sine.out',
        },
        0,
      )
      tl.to(
        animState.current,
        {
          radius: 50,
          duration: duration * 0.58,
          ease: 'sine.inOut',
        },
        duration * 0.42,
      )

      // 4. Sudden gradual intensity surge in mid-flight that returns smoothly to normal
      // "The intensity of the gradients while transiting should be normal, then a sudden gradual increase, and then goes to normal."
      tl.to(
        animState.current,
        {
          transitSurge: 1.9,
          duration: duration * 0.42,
          ease: 'power2.out',
        },
        0,
      )
      tl.to(
        animState.current,
        {
          transitSurge: 1.0,
          duration: duration * 0.58,
          ease: 'power2.inOut',
        },
        duration * 0.42,
      )
    },
    [applyStyles],
  )

  // When active section switches via scroll or navigation, smoothly glide the gradient focus to that button or transition to idle
  useEffect(() => {
    if (!isHoveringRef.current) {
      if (active && active !== 'top') {
        const targetX = getSectionTargetPct(active)
        animateGradientTransition(targetX)
      } else {
        transitionToIdle(1.0)
      }
    }
  }, [active, getSectionTargetPct, transitionToIdle, animateGradientTransition])

  useEffect(() => {
    const previous = previousActiveRef.current
    previousActiveRef.current = active
    if (!previous || !active || previous === active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const previousLink = linkRefs.current[previous]
    const activeLink = linkRefs.current[active]
    if (previousLink) {
      gsap.killTweensOf(previousLink)
      gsap.to(previousLink, {
        filter: 'blur(1.5px)',
        opacity: 0.72,
        duration: 0.14,
        ease: 'power1.in',
        onComplete: () => {
          gsap.to(previousLink, {
            filter: 'blur(0px)',
            opacity: 1,
            duration: 0.2,
            ease: 'power2.out',
            clearProps: 'filter,opacity',
          })
        },
      })
    }
    if (activeLink) {
      gsap.killTweensOf(activeLink)
      gsap.fromTo(
        activeLink,
        { filter: 'blur(1.5px)', opacity: 0.72 },
        {
          filter: 'blur(0px)',
          opacity: 1,
          duration: 0.36,
          ease: 'power2.out',
          clearProps: 'filter,opacity',
        },
      )
    }
  }, [active])

  useLayoutEffect(() => {
    updatePillPosition(true)
  }, [active, updatePillPosition])

  useEffect(() => {
    const handleResize = () => {
      updatePillPosition(false)
      if (!isHoveringRef.current) {
        if (activeRef.current && activeRef.current !== 'top') {
          const targetX = getSectionTargetPct(activeRef.current)
          animState.current.focusX = targetX
          animState.current.radius = 50
          animState.current.focusOpacity = 1.0
          animState.current.baseOpacity = 0.08
          animState.current.auraOpacity = 0.85
          animState.current.transitSurge = 1.0
          applyStyles()
        } else {
          transitionToIdle(0.3)
        }
      }
    }
    const onResize = () => {
      centersRef.current = null // link positions changed: measure again on the next hover
      handleResize()
    }
    window.addEventListener('resize', onResize)
    document.fonts?.ready.then(() => onResize())
    return () => {
      window.removeEventListener('resize', onResize)
      if (lockTimer.current !== undefined) {
        window.clearTimeout(lockTimer.current)
      }
      bubbleRef.current?.destroy()
      document.documentElement.removeAttribute('data-nav-highlight-dragging')
      document.documentElement.style.removeProperty('--cursor-toggle-glide-blur')
      document.documentElement.classList.remove('nav-glide-lite')
      if (glideRef.current) {
        gsap.ticker.remove(glideRef.current)
        glideRef.current = null
      }
    }
  }, [applyStyles, getSectionTargetPct, transitionToIdle, updatePillPosition])

  /* ───────── Scroll-spy: the section covering the most of the screen wins ───────── */
  useEffect(() => {
    const ids = ['top', ...links.map((l) => l.id)]
    let frame = 0
    // A neighbouring section must cover this much MORE of the screen before the highlight leaves the current one.
    // Without it the highlight flickers back and forth while two sections are about equally visible.
    const HYSTERESIS = 0.12

    const update = () => {
      frame = 0
      if (spyLocked.current) return // paused while a nav click is gliding
      // After a click the chosen section stays highlighted until the person scrolls on their own
      if (pinnedRef.current !== null) {
        setActive(pinnedRef.current)
        return
      }

      const vh = window.innerHeight
      const atBottom = window.scrollY > 100 && vh + window.scrollY >= document.documentElement.scrollHeight - 4

      let best = ''
      if (atBottom) {
        best = 'contact' // short last section: reaching the bottom always means Contact
      } else {
        const visibleOf: Record<string, number> = {}
        let bestVisible = 0
        for (const id of ids) {
          const el = document.getElementById(id)
          if (!el) continue
          const r = el.getBoundingClientRect()
          const visible = Math.min(r.bottom, vh) - Math.max(r.top, 0) // px of this section on screen
          visibleOf[id] = visible
          if (visible > bestVisible) {
            bestVisible = visible
            best = id
          }
        }
        const current = activeRef.current || 'top'
        if (best !== current && (visibleOf[current] ?? 0) > 0 && bestVisible < visibleOf[current] + vh * HYSTERESIS) {
          best = current // not clearly beaten: stay on the current section
        }
      }
      setActive(best === 'top' ? '' : best)
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const onScrollSpy = throttle(schedule, 100)

    syncSpy.current = update
    update()
    window.addEventListener('scroll', onScrollSpy, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', onScrollSpy)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [])

  // The person scrolls on their own (wheel, touch, keys): stop a running glide and let the scroll-spy take over again
  useEffect(() => {
    const SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '])
    const onUserScroll = () => {
      if (glideRef.current) {
        gsap.ticker.remove(glideRef.current)
        glideRef.current = null
        applyVeil(0, 0)
        document.documentElement.classList.remove('nav-glide-lite')
        document.documentElement.removeAttribute('data-nav-gliding')
        window.dispatchEvent(new CustomEvent('nav-glide-end'))
        unlockSpy()
      }
      if (pinnedRef.current !== null) {
        pinnedRef.current = null
        syncSpy.current()
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key)) onUserScroll()
    }

    window.addEventListener('wheel', onUserScroll, { passive: true })
    window.addEventListener('touchmove', onUserScroll, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      document.documentElement.removeAttribute('data-nav-gliding')
      window.dispatchEvent(new CustomEvent('nav-glide-end'))
      window.removeEventListener('wheel', onUserScroll)
      window.removeEventListener('touchmove', onUserScroll)
      window.removeEventListener('keydown', onKey)
    }
  }, [applyVeil, unlockSpy])

  // Navigation click / event: glides smoothly while blurring page underneath with fixed veil
  const glideToSection = useCallback((id: string) => {
    const el = document.getElementById(id)
    if (!el) return

    // Where we are leaving from (read BEFORE the highlight moves to the destination)
    const fromIdx = SECTION_ORDER.indexOf(activeRef.current || 'top')
    const toIdx = SECTION_ORDER.indexOf(id)

    const shown = id === 'top' ? '' : id
    pinnedRef.current = shown // the clicked section stays highlighted until the person scrolls
    setActive(shown)

    // A new glide supersedes a running section morph
    morphNames.current.forEach(clearMorphName)
    morphNames.current = []
    morphToken.current++
    document.documentElement.classList.remove('nav-morph', 'nav-morph-lite', 'nav-glide-lite')

    // Stop any existing transition
    if (glideRef.current) {
      gsap.ticker.remove(glideRef.current)
      glideRef.current = null
    }
    applyVeil(0, 0)

    // Reduced motion: immediate jump with no blur
    if (shouldReduceMotion()) {
      if (lenis) {
        lenis.scrollTo(el, { immediate: true })
      } else {
        el.scrollIntoView()
      }
      return
    }

    const currentY = window.scrollY
    const targetY = currentY + el.getBoundingClientRect().top
    const distance = Math.abs(targetY - currentY)
    if (distance < 2) return // already there: no blur flash for nothing

    // Set gliding state to freeze cursor interactivity until destination is reached and blur is removed
    document.documentElement.setAttribute('data-nav-gliding', 'true')
    window.dispatchEvent(new CustomEvent('nav-glide-start', { detail: { id } }))

    const vh = window.innerHeight || 800
    const screenHops = distance / vh

    // Keep the Home exception regardless of whether the target is adjacent or several sections away.
    const farHome = fromIdx === 0 || toIdx === 0
    const mode: VeilMode = farHome ? 'gaussian' : 'glass'

    // Every non-home section change uses a true morph when supported: the page cuts to the destination and the
    // browser dissolves both views, with paired cards and headings morphing into their counterparts.
    if (!farHome && canViewTransition()) {
      const root = document.documentElement
      const token = ++morphToken.current
      applyVeil(0, 0)
      root.style.setProperty('--nav-morph-ms', `${MORPH_MS}ms`)
      root.style.setProperty('--nav-morph-blur', `${window.innerWidth < 768 ? MORPH_BLUR_MOBILE : MORPH_BLUR_DESKTOP}px`)
      root.style.setProperty('--nav-morph-pair-blur', `${window.innerWidth < 768 ? MORPH_PAIR_BLUR_MOBILE : MORPH_PAIR_BLUR_DESKTOP}px`)
      root.classList.add('nav-morph')
      if (window.innerWidth < 768) root.classList.add('nav-morph-lite')
      lockSpy(MORPH_MS + 500)

      // Elements that morph: name the biggest cards and headings on screen now ...
      const cardPairs = window.innerWidth < 768 ? MORPH_CARDS_MOBILE : MORPH_CARDS_DESKTOP
      const here = sectionAtMiddle()
      const fromCards = pickMorphElements(here, MORPH_CARD, cardPairs, true)
      const fromHeads = pickMorphElements(here, MORPH_HEAD, 1, true)
      fromCards.forEach((n, i) => setMorphName(n, `morph-c${i}`))
      fromHeads.forEach((n, i) => setMorphName(n, `morph-h${i}`))
      morphNames.current = [...fromCards, ...fromHeads]

      const jump = (y: number) => {
        if (lenis) lenis.scrollTo(y, { immediate: true })
        else window.scrollTo(0, y)
      }
      // Runs while the old view is frozen in the snapshot: cut to the destination and land exactly on it
      const land = async () => {
        // Every scroll animation that exists now: taken BEFORE the jump, because the jump fires (and removes) the `once` ones
        const pending = ScrollTrigger.getAll()
        // The corner image of the destination section is put in place right now, so it is part of the new view
        window.dispatchEvent(new CustomEvent('backdrop-sync', { detail: { id } }))
        jump(targetY)
        ScrollTrigger.update()
        jump(Math.max(0, window.scrollY + el.getBoundingClientRect().top))
        // The destination is shown fully built: its entrance animations are finished, not started after the cut
        finishPassedTriggers(pending)
        // ... and, in the destination, give the same names to its biggest ones (names must be unique within a view)
        morphNames.current.forEach(clearMorphName)
        const toCards = pickMorphElements(el, MORPH_CARD, fromCards.length, false)
        const toHeads = pickMorphElements(el, MORPH_HEAD, fromHeads.length, false)
        toCards.forEach((n, i) => setMorphName(n, `morph-c${i}`))
        toHeads.forEach((n, i) => setMorphName(n, `morph-h${i}`))
        morphNames.current = [...toCards, ...toHeads]
        // A short beat so React can finish painting the destination before the browser takes its picture
        await new Promise<void>((resolve) => window.setTimeout(resolve, 50))
      }
      const finish = () => {
        if (token !== morphToken.current) return
        morphNames.current.forEach(clearMorphName)
        morphNames.current = []
        root.classList.remove('nav-morph', 'nav-morph-lite')
        root.removeAttribute('data-nav-gliding')
        window.dispatchEvent(new CustomEvent('nav-glide-end', { detail: { id } }))
        window.setTimeout(unlockSpy, 50)
      }
      try {
        const vt = (document as Document & { startViewTransition: (cb: () => Promise<void>) => { finished: Promise<unknown> } })
          .startViewTransition(land)
        vt.finished.then(finish, finish)
      } catch {
        void land()
        finish()
      }
      return
    }

    // Neighbouring hops: far jumps get a longer scroll and a stronger blur, short hops get less.
    // Skipped section ('glass'): NO scrolling at all. The glass fades in, the page switches to the destination while it is
    // covered, and the glass fades away: a morph instead of a translation. Fixed, short duration.
    // Far jump to or from home ('gaussian'): the same cut under the veil, but with a smooth, strong Gaussian blur.
    const duration =
      mode === 'gaussian' ? GAUSSIAN_DURATION
      : mode === 'glass' ? GLASS_MORPH_DURATION
      : clamp(0.5 + screenHops * 0.14, MIN_DURATION, MAX_DURATION)
    const maxBlur =
      mode === 'gaussian' ? (window.innerWidth < 768 ? GAUSSIAN_BLUR_MOBILE : GAUSSIAN_BLUR_DESKTOP)
      : mode === 'glass' ? GLASS_MORPH_BLUR
      : clamp(1.5 + screenHops * 0.8, 2, 4.5)
    const fade = Math.min(0.5, duration * 0.4) // fade in and out of the blur: a share of the glide, so short glides stay quick
    let switched = false // glass / gaussian mode: has the page already cut to the destination?
    let lite = false // blur mode: are the cards' own backdrop blurs switched off right now?
    const setLite = (on: boolean) => {
      if (on === lite) return
      lite = on
      document.documentElement.classList.toggle('nav-glide-lite', on)
    }

    lockSpy((duration + 0.3) * 1000)

    const startY = currentY
    const scrollTo = (y: number) => {
      if (lenis) lenis.scrollTo(y, { immediate: true })
      else window.scrollTo(0, y)
    }

    // The glide's own clock. It starts on the first frame it runs (not at the click, when the page is busy starting the
    // nav highlight) and a slow frame can only advance it by 1/30 s, so a hitch never makes the page skip ahead.
    let elapsed = 0
    let lastTick = -1

    // Runs on the GSAP ticker: the same clock that drives Lenis and ScrollTrigger, so scroll, triggers and blur stay in step
    const step = () => {
      const now = gsap.ticker.time
      if (lastTick < 0) lastTick = now
      elapsed += Math.min(now - lastTick, 1 / 30)
      lastTick = now
      const progress = clamp(elapsed / duration, 0, 1)

      if (mode === 'glass' || mode === 'gaussian') {
        // Veil in (0 → 40%), hold while the page cuts to the destination (40 → 58%), veil out (58 → 100%)
        if (!switched && progress >= 0.49) {
          switched = true
          const pending = ScrollTrigger.getAll() // before the jump: the jump fires (and removes) the `once` triggers
          window.dispatchEvent(new CustomEvent('backdrop-sync', { detail: { id } }))
          scrollTo(targetY)
          finishPassedTriggers(pending)
        }
        const level =
          progress < 0.4 ? easeInOutSine(progress / 0.4)
          : progress < 0.58 ? 1
          : easeInOutSine(1 - (progress - 0.58) / 0.42)
        applyVeil(level, maxBlur, mode)
      } else {
        scrollTo(startY + (targetY - startY) * easeInOutCubic(progress))

        // The blur fades in softly (~0.5s) and fades out when the scroll lands.
        const fadeIn = clamp(elapsed / fade, 0, 1)
        const fadeOut = clamp((duration - elapsed) / fade, 0, 1)
        const level = easeInOutSine(Math.min(fadeIn, fadeOut))
        applyVeil(level, maxBlur, mode)
        // While the veil is strong the cards' own backdrop blur is off (the veil hides the change)
        if (!lite && level > 0.5) setLite(true)
        else if (lite && progress > 0.5 && level < 0.5) setLite(false)
      }

      if (progress >= 1) {
        gsap.ticker.remove(step)
        glideRef.current = null
        applyVeil(0, 0)
        setLite(false)
        // Land exactly: the layout may have shifted a little while gliding (images, fonts, triggers)
        scrollTo(Math.max(0, window.scrollY + el.getBoundingClientRect().top))
        document.documentElement.removeAttribute('data-nav-gliding')
        window.dispatchEvent(new CustomEvent('nav-glide-end', { detail: { id } }))
        window.setTimeout(unlockSpy, 50)
      }
    }

    glideRef.current = step
    gsap.ticker.add(step)
  }, [lenis, lockSpy, unlockSpy, applyVeil])

  useEffect(() => {
    const onNavGlide = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string }>).detail
      if (detail?.id) {
        glideToSection(detail.id)
      }
    }
    window.addEventListener('nav-glide', onNavGlide)
    return () => {
      window.removeEventListener('nav-glide', onNavGlide)
    }
  }, [glideToSection])

  const handleBackToTop = (e: React.MouseEvent) => {
    e.preventDefault()
    glideToSection('top')
  }

  const go = (e: React.MouseEvent, id: string) => {
    e.preventDefault()
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      if (suppressClickTimer.current !== undefined) {
        window.clearTimeout(suppressClickTimer.current)
        suppressClickTimer.current = undefined
      }
      return
    }
    glideToSection(id)
  }

  const followDragFocus = (clientX: number) => {
    const navEl = nav.current
    if (!navEl) return
    const rect = navEl.getBoundingClientRect()
    if (rect.width === 0) return
    animState.current.focusX = clamp(((clientX - rect.left) / rect.width) * 100, 12, 88)
    animState.current.radius = 50
    animState.current.focusOpacity = 1
    animState.current.baseOpacity = 0.08
    animState.current.auraOpacity = 0.85
    animState.current.transitSurge = 1
    applyStyles()
  }

  const handleNavPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!e.isPrimary || e.button !== 0) return
    const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]')
    const id = link?.getAttribute('href')?.slice(1)
    if (!link || !id || id !== activeRef.current) return
    const ulRect = ulRef.current?.getBoundingClientRect()
    // Measured from the link, not the bubble: the bubble may still be mid-spring, but the link is where it comes to rest
    const startRect = link.getBoundingClientRect()

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      pointerX: e.clientX,
      centerOffsetX: e.clientX - (startRect.left + startRect.width / 2),
      pillWidth: startRect.width,
      pillHeight: startRect.height,
      pillY: ulRect ? startRect.top - ulRect.top : 0,
      targetId: id,
      dragging: false,
    }
  }

  const handleNavPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return

    if (!drag.dragging) {
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(dy) * 1.15) return
      drag.dragging = true
      spyLocked.current = true
      document.documentElement.setAttribute('data-nav-highlight-dragging', 'true')
      if (pill.current) {
        gsap.killTweensOf(pill.current)
        gsap.set(pill.current, { opacity: 1 })
      }
      gsap.killTweensOf(animState.current)
      e.currentTarget.setPointerCapture(e.pointerId)
    }

    e.preventDefault()
    drag.pointerX = e.clientX
    const ulEl = ulRef.current
    let nearestId = ''
    let nearestLink: HTMLAnchorElement | null = null
    let nearestDistance = Infinity
    for (const link of links) {
      const el = linkRefs.current[link.id]
      if (!el) continue
      const rect = el.getBoundingClientRect()
      const distance = Math.abs(e.clientX - (rect.left + rect.width / 2))
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestId = link.id
        nearestLink = el
      }
    }
    if (nearestId && nearestLink && nearestId !== drag.targetId) {
      drag.targetId = nearestId
      // No tween: the bubble's two edges spring to the new width, so it grows or shrinks gradually while it is carried
      drag.pillWidth = nearestLink.getBoundingClientRect().width
    }

    const bubble = bubbleRef.current
    if (ulEl && bubble) {
      const ulRect = ulEl.getBoundingClientRect()
      // Not clamped: past either end the bubble itself rubber-bands and contracts a little instead of stopping dead
      const left = e.clientX - ulRect.left - drag.centerOffsetX - drag.pillWidth / 2
      pillVisible.current = true
      bubble.drag(left, drag.pillWidth, 0, Math.max(0, ulRect.width - drag.pillWidth), drag.pillY, drag.pillHeight)
    }
    followDragFocus(e.clientX)
  }

  const handleNavPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null
    if (!drag.dragging) return

    document.documentElement.removeAttribute('data-nav-highlight-dragging')
    e.preventDefault()
    suppressClickRef.current = true
    suppressClickTimer.current = window.setTimeout(() => {
      suppressClickRef.current = false
      suppressClickTimer.current = undefined
    }, 0)
    glideToSection(drag.targetId)
    if (drag.targetId === activeRef.current) updatePillPosition(true)
  }

  const handleNavPointerCancel = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null
    if (drag.dragging) {
      document.documentElement.removeAttribute('data-nav-highlight-dragging')
      unlockSpy()
      updatePillPosition(true)
      if (activeRef.current && activeRef.current !== 'top') {
        animateGradientTransition(getSectionTargetPct(activeRef.current), 0.3)
      } else {
        transitionToIdle(0.3)
      }
    }
  }

  const handleButtonEnter = (id: string) => {
    isHoveringRef.current = true
    if (hoveredButtonRef.current === id) return
    hoveredButtonRef.current = id
    const targetX = getSectionTargetPct(id)
    animateGradientTransition(targetX)
  }

  // Rainbow rotation speed: eased through the animations' playbackRate, so there is never a jump
  const setSpin = (target: number) => {
    gsap.to(spinRate.current, {
      v: target,
      duration: 0.8,
      ease: 'power2.out',
      overwrite: true,
      onUpdate: () => {
        nav.current?.querySelectorAll('.gemini-conic-stream').forEach((n) => {
          n.getAnimations().forEach((a) => a.updatePlaybackRate?.(spinRate.current.v))
        })
      },
    })
  }

  const measureCenters = () => {
    centersRef.current = links.flatMap((l) => {
      const el = linkRefs.current[l.id]
      if (!el) return []
      const r = el.getBoundingClientRect()
      return [{ id: l.id, x: r.left + r.width / 2 }]
    })
    return centersRef.current
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const navEl = nav.current
    if (!navEl) return
    isHoveringRef.current = true
    if (dragRef.current?.dragging) {
      followDragFocus(e.clientX)
      return
    }

    // Find the button closest to mouse X to smoothly transition between buttons
    const mouseX = e.clientX
    let closestId = ''
    let closestDist = Infinity

    for (const c of centersRef.current ?? measureCenters()) {
      const dist = Math.abs(mouseX - c.x)
      if (dist < closestDist) {
        closestDist = dist
        closestId = c.id
      }
    }

    if (closestId && closestId !== hoveredButtonRef.current) {
      hoveredButtonRef.current = closestId
      const targetX = getSectionTargetPct(closestId)
      animateGradientTransition(targetX)
    }
  }

  const handleMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    isHoveringRef.current = true
    measureCenters()
    setSpin(14 / 4.5) // same hover speed-up as before, but eased
    handleMouseMove(e)
  }

  const handleMouseLeave = () => {
    isHoveringRef.current = false
    hoveredButtonRef.current = null
    setSpin(1)
    // Smoothly glide back to the current active section button or transition to reduced-intensity idle
    if (activeRef.current && activeRef.current !== 'top') {
      const targetX = getSectionTargetPct(activeRef.current)
      animateGradientTransition(targetX)
    } else {
      transitionToIdle(1.0)
    }
  }

  return (
    <>
      <style>{NAV_FIX_CSS}</style>

      {/* Fixed backdrop veil layer that blurs the entire screen underneath while gliding */}
      <div
        ref={veil}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 will-change-[backdrop-filter,background-color] transition-none"
        style={{
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          backgroundColor: 'transparent',
          opacity: 0,
        }}
      />

      {/* MOBILE Back-to-top button (viewport < 768px): fixed at bottom center, sibling of header */}
      {isMobile && (
        <div
          aria-hidden={!mobileShowTop}
          data-vt="top"
          className={`pointer-events-none fixed inset-x-0 z-40 flex justify-center transition-opacity duration-300 ${isHidden ? 'opacity-0' : 'opacity-100'}`}
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)' }}
        >
          <button
            ref={mobileBtn}
            type="button"
            onClick={() => glideToSection('top')}
            aria-label="Back to top"
            title="Back to top"
            tabIndex={mobileShowTop ? 0 : -1}
            className={`relative grid size-12 place-items-center rounded-full border border-white/25 bg-white/10 text-white backdrop-blur-xl shadow-[0_8px_28px_rgba(0,0,0,0.45),inset_0_1px_0_rgb(255_255_255/0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${mobileShowTop ? 'pointer-events-auto' : 'pointer-events-none'}`}
          >
            {/* ripple ring that pulses once when the button lands */}
            <span
              ref={mobileRipple}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border border-white/40 opacity-0"
            />
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 19V5" />
              <path d="M5 12l7-7 7 7" />
            </svg>
          </button>
        </div>
      )}

      <div
        data-vt="bar"
        className={`fixed inset-x-0 top-4 z-50 px-4 pt-[env(safe-area-inset-top)] md:hidden pointer-events-none transition-[opacity,translate] duration-300 ${
          isHidden ? 'opacity-0 -translate-y-4 pointer-events-none' : 'opacity-100 translate-y-0'
        }`}
      >
        <div className="mx-auto grid w-full max-w-7xl grid-cols-[1fr_auto_1fr] items-center">
          <div className="justify-self-start flex items-center gap-2">
            <ThemeToggle className="hdr-btn" />
            <AnimationsToggle className="hdr-btn" />
          </div>
          <span className="font-display text-base font-semibold tracking-tight text-frost">
            Portfolio
          </span>
          <div className="justify-self-end">
            <ShareButton className="hdr-btn pointer-events-auto" />
          </div>
        </div>
      </div>

      <header
        data-vt="nav"
        className={`fixed inset-x-0 top-4 z-50 px-4 md:px-8 lg:px-12 pt-[env(safe-area-inset-top)] pointer-events-none transition-[opacity,translate] duration-300 ${
          isHidden ? 'opacity-0 -translate-y-4 pointer-events-none' : 'opacity-100 translate-y-0'
        }`}
        style={isMobile
          ? { top: 'auto', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)', paddingTop: 0 }
          : undefined}
      >
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center md:grid-cols-[1fr_auto_1fr]">
          {/* LEFT: theme + animations */}
          <div className="hidden md:flex justify-start items-center gap-2">
            <ThemeToggle className="hdr-btn" />
            <AnimationsToggle className="hdr-btn" />
          </div>

          {/* CENTRE: the nav pill */}
          <div className="justify-self-center">
            <div ref={entrance} className="relative">
              {/* DESKTOP: Back to Home button */}
              {!isMobile && (
                <div
                  ref={btnWrapperRef}
                  className="absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none z-20"
                >
                  <button
                    ref={buttonRef}
                    type="button"
                    data-magnetic
                    tabIndex={-1}
                    aria-hidden="true"
                    aria-label="Back to top"
                    title="Back to top"
                    onClick={handleBackToTop}
                    className="group/top-btn top-btn pointer-events-auto relative flex items-center justify-center rounded-full bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 w-[36px] h-[36px] sm:w-[44px] sm:h-[44px]"
                  >
                    <span aria-hidden="true" className="top-btn-ring" />
                    <span aria-hidden="true" className="top-btn-halo" />
                    <svg
                      ref={arrowIconRef}
                      className="w-[18px] h-[18px] text-white"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path className="top-arrow-path" d="M12 19V5M5 12l7-7 7 7" />
                    </svg>
                  </button>
                </div>
              )}

              {/* Gemini Rainbow Glow & Reactive Gradient Border container */}
              <div
                ref={nav}
                style={
                  {
                    '--gradient-focus-x': '50%',
                    '--gradient-radius': '240px',
                    '--focus-opacity': '0',
                    '--base-opacity': '0.3',
                    '--aura-opacity': '0.22',
                    '--transit-surge': '1',
                  } as React.CSSProperties
                }
                className="relative group/nav pointer-events-auto select-none"
                onMouseMove={handleMouseMove}
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
              >
                {/* Layer 1: Atmospheric living aura wrapping around the nav with Gemini signature multi-color rainbow gradient */}
                <div aria-hidden="true" className="gemini-aura-ambient">
                  <div className="gemini-conic-stream" />
                </div>

                {/* Layer 2: Shimmer neon halo around the perimeter border */}
                <div aria-hidden="true" className="gemini-aura-shimmer">
                  <div className="gemini-conic-stream" />
                </div>

                <div ref={shapeRef} aria-hidden="true" className="nav-shape" style={{ ['--nav-reach' as string]: `${NAV_REACH}px` }}>
                  <div className="nav-shape-layer nav-shape-drop"><div className="nav-shape-fill" data-clip="outer" /></div>
                  <div className="nav-shape-layer nav-shape-halo"><div className="nav-shape-fill" data-clip="ring" /></div>
                  <div className="nav-shape-layer nav-shape-surface" data-clip="inner" />
                  <div className="nav-shape-layer nav-shape-ring" data-clip="ring">
                    <div className="gemini-conic-stream gemini-conic-base" />
                    <div className="nav-shape-navarea">
                      <div className="gemini-conic-focus"><div className="gemini-conic-stream" /></div>
                      <div className="gemini-hover-spotlight" />
                    </div>
                  </div>
                </div>

                <div ref={bodyRef} className="relative p-[1.5px]">
                  <nav
                    aria-label="Primary"
                    data-cursor-hide
                    className="relative flex items-center gap-1 p-1.5 text-sm rounded-full overflow-hidden border border-transparent"
                    style={{ touchAction: 'pan-y' }}
                    onPointerDown={handleNavPointerDown}
                    onPointerMove={handleNavPointerMove}
                    onPointerUp={handleNavPointerUp}
                    onPointerCancel={handleNavPointerCancel}
                  >
                    {/* Dynamic active/hover glow inside the glass beneath active section button */}
                    <div aria-hidden="true" className="gemini-active-glow" />

                    <ul ref={ulRef} className="relative flex items-center gap-0.5 sm:gap-1">
                      {/* Spring-physics glass bubble: the active-section highlight (moved by BubbleSpring, never blurred) */}
                      <span
                        ref={pill}
                        aria-hidden="true"
                        className="absolute top-0 left-0 rounded-full bg-white/15 border border-white/20 shadow-[inset_0_1px_0_rgb(255_255_255/0.35),inset_0_-6px_10px_rgb(255_255_255/0.04),0_4px_14px_rgb(0_0_0/0.18)] pointer-events-none opacity-0 will-change-transform"
                      />

                      {links.map((l) => (
                        <li key={l.id}>
                          <a
                            ref={(el) => {
                              linkRefs.current[l.id] = el
                            }}
                            href={`#${l.id}`}
                            onClick={(e) => go(e, l.id)}
                            onMouseEnter={() => handleButtonEnter(l.id)}
                            aria-current={active === l.id ? 'true' : undefined}
                            className={`relative z-10 block rounded-full px-3.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium transition-colors duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              active === l.id
                                ? 'text-white'
                                : 'text-mist hover:text-white'
                            }`}
                          >
                            {l.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </nav>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: get in touch */}
                    {/* RIGHT: share (desktop: copies the link · phone/tablet: opens the share menu) */}
          <div className="hidden md:flex justify-end">
            <ShareButton className="hdr-btn pointer-events-auto" />
          </div>
        </div>
      </header>
    </>
  )
}
