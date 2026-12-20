import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLenis } from 'lenis/react'
import { gsap, ScrollTrigger, useGSAP } from '../lib/gsap'
import { throttle } from '../lib/perf'
import { BubbleSpring } from '../lib/bubbleSpring'
import { shouldReduceMotion } from '../lib/motion'
import { useLiteMode } from '../lib/liteMode'
import { NAV_FIX_CSS } from './navCss'
import { clamp, NAV_REACH, BORDER, navShapePath } from './navShape'
import { MercuryMotion } from './mercuryMotion'
import { MORPH_CARD, MORPH_HEAD, MORPH_CARDS_DESKTOP, MORPH_CARDS_MOBILE, setMorphName, clearMorphName, pickMorphElements, sectionAtMiddle, finishPassedTriggers } from './morphPick'
import HeaderControls from './HeaderControls'
import AnimationsToggle from './AnimationsToggle'
import CursorSettings from './CursorSettings'
import MorphToggle from './MorphToggle'
import { getMorphMode } from '../lib/morphSettings'
import TintSettings from './TintSettings'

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
 *  - 'glass' : fallback for a skipped section on browsers without View Transitions: a brief, low-radius blur
 *  - 'dissolve': lightweight fallback for moving to or from Home: an even subtler blur without a color wash.
 *
 * When a section is skipped and the browser supports View Transitions, the page does NOT use the veil at all: the browser
 * snapshots the current view, cuts to the destination and cross-dissolves the two real views (see MORPH_* below).
 * Home uses the same fast view-transition dissolve as every other section, never a heavy Gaussian veil.
 */
type VeilMode = 'blur' | 'glass' | 'dissolve'

// Fallback morph (jump that skips a section, no View Transitions): total time in seconds and the blur at its peak, in px
const GLASS_MORPH_DURATION = 0.55
const GLASS_MORPH_BLUR = 2.5

// Real morph (View Transitions): the source view dissolves into the destination view.
const MORPH_MS = 700
const HOME_MORPH_MS = 480
const MORPH_BLUR_DESKTOP = 8
const MORPH_BLUR_MOBILE = 0
// Blur of the paired cards and headings at the moment they are most out of focus, in px
const MORPH_PAIR_BLUR_DESKTOP = 12
const MORPH_PAIR_BLUR_MOBILE = 7
const canViewTransition = () => typeof (document as Document & { startViewTransition?: unknown }).startViewTransition === 'function'

interface NavbarProps {
  isHidden?: boolean
  /** Is the custom cursor on? (its switch lives in the Options list) */
  customCursorEnabled?: boolean
  /** Turns the custom cursor on / off */
  onCustomCursorToggle?: () => void
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
// Gentler than cubic: used for the veils so they fade in and out without a visible start or stop
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2

// Minimum and maximum scroll time in seconds.
const MIN_DURATION = 0.45
const MAX_DURATION = 0.8


/**
 * Floating glass pill navigation. Home and every other section use the same lightweight content
 * dissolve/morph when View Transitions are available.
 */
export default function Navbar({ isHidden = false, customCursorEnabled = true, onCustomCursorToggle }: NavbarProps) {
  const lenis = useLenis()
  // Animations off: the Cursor and Morph rows leave the Options list (they only matter while animations are on)
  const animationsOn = !useLiteMode()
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

  // BACK-TO-TOP visibility (desktop AND mobile use this one value). It depends only on the scroll position, never on
  // which nav item is highlighted, and has a dead-band so it can never flap on and off while you scroll.
  //
  //   First time after a page load: it appears once the page has been scrolled past the middle of the About section.
  //   From then on (until the next refresh): it stays up everywhere below Home and goes away only when you are back on
  //   Home. It returns as soon as you leave Home for About, no matter how little of About you have scrolled.
  //
  // Nothing is stored anywhere (no localStorage, no sessionStorage): the "has it appeared yet?" flag lives only inside
  // this effect, so every refresh starts the rules again from the first one.
  const ABOUT_TRIGGER = 0.5   // first appearance: 0.5 = half of the About section. Change to 0.3, 0.7, etc. to tune.
  const HOME_LEAVE = 0.5      // after that: it returns once Home covers less than this share of the screen
  const HIDE_BAND = 80        // px of scrolling back up before the button hides again (never more than half the trigger)
  const [pastAbout, setPastAbout] = useState(false)
  const showTop = pastAbout
  const mobileShowTop = pastAbout

  useEffect(() => {
    let frame = 0
    let shown = false
    let hasAppeared = false // true once the button has appeared in this page load
    const update = () => {
      frame = 0
      const about = document.getElementById('about')
      if (!about) return
      const rect = about.getBoundingClientRect()
      const aboutTop = rect.top + window.scrollY
      const trigger = hasAppeared
        ? Math.max(aboutTop - window.innerHeight * HOME_LEAVE, 8)
        : aboutTop + rect.height * ABOUT_TRIGGER
      const band = Math.min(HIDE_BAND, trigger / 2)
      const next = shown ? window.scrollY >= trigger - band : window.scrollY >= trigger
      if (next !== shown) {
        shown = next
        if (next) hasAppeared = true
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

  // DESKTOP: the Back to top button is poured out of the nav pill like a drop of mercury (>= 768px only).
  // All of the motion lives in MercuryMotion (mercuryMotion.ts); this only connects it to the elements.
  useEffect(() => {
    if (isMobile) return
    const host = shapeRef.current
    const body = bodyRef.current
    const wrap = btnWrapperRef.current
    const btn = buttonRef.current
    if (!host || !body || !wrap || !btn) return

    const mercury = new MercuryMotion(
      { host, body, wrap, btn, arrow: arrowIconRef.current },
      shouldReduceMotion(),
    )
    springToRef.current = (t) => mercury.to(t)
    return () => {
      mercury.destroy()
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

    // Increase blur radius in fine increments through neighbouring and glass transitions.
    const blurPx = Math.round(progress * maxBlurPx * 10) / 10

    const filterVal = `blur(${blurPx}px)`
    const tint = 'transparent'
    const sheen = 'none'
    const veilState = `${mode}|${filterVal}|${tint}|${sheen}`
    if (lastVeil.current === veilState) return
    lastVeil.current = veilState

    const cursorBlur = `${blurPx}px`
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
    if (style.opacity !== '1') style.opacity = '1'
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
    document.documentElement.classList.remove('nav-morph', 'nav-morph-lite', 'nav-glide-lite', 'morph-allow')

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
    // Clicking the button of the section you are already on: nothing to scroll, but with Morph on ("same" or "all") its cards
    // and headings morph in place. Otherwise: already there, no blur flash for nothing.
    const sameMorph = fromIdx === toIdx && getMorphMode() !== 'off' && canViewTransition()
    if (distance < 2 && !sameMorph) return

    // Set gliding state to freeze cursor interactivity until destination is reached and blur is removed
    document.documentElement.setAttribute('data-nav-gliding', 'true')
    window.dispatchEvent(new CustomEvent('nav-glide-start', { detail: { id } }))

    const vh = window.innerHeight || 800
    const screenHops = distance / vh

    const homeMove = fromIdx === 0 || toIdx === 0
    const mode: VeilMode = homeMove ? 'dissolve' : 'glass'

    // Every non-home section change uses a true morph when supported: the page cuts to the destination and the
    // browser dissolves both views, with paired cards and headings morphing into their counterparts.
    if (canViewTransition()) {
      const root = document.documentElement
      const runId = ++morphToken.current
      applyVeil(0, 0)
      const morphMs = homeMove ? HOME_MORPH_MS : MORPH_MS
      const rootBlur = homeMove
        ? 0
        : (window.innerWidth < 768 ? MORPH_BLUR_MOBILE : MORPH_BLUR_DESKTOP)
      const pairBlur = homeMove
        ? 0
        : (window.innerWidth < 768 ? MORPH_PAIR_BLUR_MOBILE : MORPH_PAIR_BLUR_DESKTOP)
      root.style.setProperty('--nav-morph-ms', `${morphMs}ms`)
      root.style.setProperty('--nav-morph-blur', `${rootBlur}px`)
      root.style.setProperty('--nav-morph-pair-blur', `${pairBlur}px`)
      root.classList.add('nav-morph')
      if (sameMorph) root.classList.add('morph-allow') // keeps the morph names even though Morph is not "all"
      if (window.innerWidth < 768) root.classList.add('nav-morph-lite')
      lockSpy(morphMs + 500)

      // Elements that morph: name the biggest cards and headings on screen now ...
      const cardPairs = window.innerWidth < 768 ? MORPH_CARDS_MOBILE : MORPH_CARDS_DESKTOP
      const here = sectionAtMiddle(SECTION_ORDER)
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
        if (runId !== morphToken.current) return
        morphNames.current.forEach(clearMorphName)
        morphNames.current = []
        root.classList.remove('nav-morph', 'nav-morph-lite', 'morph-allow')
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

    // The no-View-Transitions fallback cuts beneath a short blur veil, without tinting translucent controls.
    const duration =
      mode === 'dissolve' ? 0.42
      : mode === 'glass' ? GLASS_MORPH_DURATION
      : clamp(0.5 + screenHops * 0.14, MIN_DURATION, MAX_DURATION)
    const maxBlur =
      mode === 'dissolve' ? 1
      : mode === 'glass' ? GLASS_MORPH_BLUR
      : clamp(1.5 + screenHops * 0.8, 2, 4.5)
    const fade = Math.min(0.5, duration * 0.4) // fade in and out of the blur: a share of the glide, so short glides stay quick
    let switched = false // covered fallback mode: has the page already cut to the destination?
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

      if (mode === 'glass' || mode === 'dissolve') {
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
        <div className="mx-auto grid w-full max-w-7xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <div className="justify-self-start">
            <HeaderControls>
              <AnimationsToggle className="hdr-btn" />
              <TintSettings className="hdr-btn" />
              {animationsOn && <MorphToggle className="hdr-btn" />}
            </HeaderControls>
          </div>
          <span
            key={active || 'top'}
            aria-live="polite"
            className="min-w-0 justify-self-center truncate px-1 text-center font-display text-base font-semibold tracking-tight text-frost"
          >
            {(active && active !== 'top' && links.find((l) => l.id === active)?.label) || 'Portfolio'}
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
          {/* LEFT: one collapsed button. Left half = Theme, right half = Options (opens a list DOWNWARD: Animations, Tint, Cursor, Morph, and any button added later) */}
          <div className="hidden md:flex justify-start">
            <HeaderControls>
              <AnimationsToggle className="hdr-btn" />
              <TintSettings className="hdr-btn" />
              {animationsOn && <CursorSettings className="hdr-btn" enabled={customCursorEnabled} onToggle={onCustomCursorToggle} />}
              {animationsOn && <MorphToggle className="hdr-btn" />}
            </HeaderControls>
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
                    data-cursor-hide
                    tabIndex={-1}
                    aria-hidden="true"
                    aria-label="Back to top"
                    title="Back to top"
                    onClick={handleBackToTop}
                    className="group/top-btn top-btn pointer-events-auto relative flex items-center justify-center rounded-full bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 w-[36px] h-[36px] sm:w-[44px] sm:h-[44px]"
                  >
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
                  <div className="gemini-aura-ring">
                    <div className="gemini-conic-stream" />
                  </div>
                </div>

                {/* Layer 2: Shimmer neon halo around the perimeter border */}
                <div aria-hidden="true" className="gemini-aura-shimmer">
                  <div className="gemini-aura-ring">
                    <div className="gemini-conic-stream" />
                  </div>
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
                    className="nav-pill-backing relative flex items-center gap-1 p-1.5 text-sm rounded-full overflow-hidden border border-transparent"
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
