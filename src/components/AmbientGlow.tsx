import { useEffect, useRef } from 'react'
import { gsap } from '../lib/gsap'
import { useShouldReduceMotion } from '../lib/motion'

/** Only real elements (cards, buttons) dim the ambient glow. Empty section space must NOT count. */
const HOVER_TARGETS = '.glass, .btn'
/** How far the glow dims on hover. Never 0: the glass cards tint themselves (via backdrop-filter)
 *  from whatever colour is actually behind them, so the light needs to stay present to react with. */
const HOVER_DIM_OPACITY = 0.4

/**
 * rgb     : glow colour (a spread of blues)
 * alpha   : peak strength, so keep it low for a subtle look
 * speed   : orbit speed in rad/s (0.05 is about one lap every 2 minutes)
 * r0/rAmp : average orbit radius and how far it wanders, as a fraction of the screen's long side
 * f1/f2   : how fast the radius drifts (two slow waves mixed = looks random, never sharp)
 */
const GLOWS = [
  // 1. Bright blue
  {
    rgb: '61, 139, 255',
    alpha: 0.3,
    speed: 0.052,
    r0: 0.28,
    rAmp: 0.12,
    f1: 0.031,
    f2: 0.047,
    phase: 0,
  },
  // 2. Deep blue
  {
    rgb: '38, 68, 208',
    alpha: 0.34,
    speed: -0.043,
    r0: 0.35,
    rAmp: 0.14,
    f1: 0.027,
    f2: 0.039,
    phase: (2 * Math.PI) / 3,
  },
  // 3. Light cyan-blue
  {
    rgb: '125, 185, 255',
    alpha: 0.25,
    speed: 0.061,
    r0: 0.22,
    rAmp: 0.1,
    f1: 0.035,
    f2: 0.051,
    phase: (4 * Math.PI) / 3,
  },
]

/** Phones and touch-only screens. The throttle below is OFF on desktop (mouse + wide window), whatever the hardware. */
const MOBILE_MQ = '(max-width: 767px), (hover: none) and (pointer: coarse)'

/**
 * MOBILE ONLY: how often the orbit is redrawn (seconds between updates). 0 = every frame, which is what desktop always does.
 * The glows drift at most ~20px per second, so on a phone a redraw 30 (or, on a low-end phone, 20) times a second moves
 * them by about 1px between redraws: not visible, but the ~30 glass layers above this one have to re-blur far less often.
 */
function orbitInterval(mobile: boolean): number {
  if (!mobile) return 0
  const nav = navigator as Navigator & { deviceMemory?: number }
  const weak = (nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4
  return weak ? 1 / 20 : 1 / 30
}

export default function AmbientGlow() {
  const containerRef = useRef<HTMLDivElement>(null)
  const glowRefs = useRef<(HTMLDivElement | null)[]>([])
  // Live: toggling Animations off stops the orbit immediately, no reload needed.
  const reduced = useShouldReduceMotion()

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const glowEls = glowRefs.current

    // MOBILE ONLY: the viewport size is cached (measured on resize) and the orbit is redrawn less often.
    // On desktop `interval` is 0, so the size is read live and the orbit is drawn every frame, exactly as before.
    const mobileMq = window.matchMedia(MOBILE_MQ)
    let interval = orbitInterval(mobileMq.matches)
    const onMq = () => { interval = orbitInterval(mobileMq.matches) }
    mobileMq.addEventListener('change', onMq)

    let cw = window.innerWidth
    let ch = window.innerHeight
    const measure = () => {
      cw = window.innerWidth
      ch = window.innerHeight
    }
    window.addEventListener('resize', measure, { passive: true })

    let lastDraw = -Infinity

    // Orbit loop driven by GSAP ticker
    const updateOrbit = (time: number) => {
      // 0.9: keeps an even rhythm when frame times jitter
      if (interval && time - lastDraw < interval * 0.9) return
      lastDraw = time
      const w = interval ? cw : window.innerWidth
      const h = interval ? ch : window.innerHeight
      const cx = w * 0.5
      const cy = h * 0.5
      const longSide = Math.max(w, h)

      for (let i = 0; i < GLOWS.length; i++) {
        const el = glowEls[i]
        if (!el) continue
        const g = GLOWS[i]
        const r = g.r0 + g.rAmp * (Math.sin(time * g.f1) * 0.6 + Math.cos(time * g.f2) * 0.4)
        const angle = g.phase + g.speed * time
        const x = cx + Math.cos(angle) * (r * longSide)
        const y = cy + Math.sin(angle) * (r * longSide)
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`
      }
    }

    if (reduced) {
      // Static position if user prefers reduced motion
      updateOrbit(0)
    } else {
      gsap.ticker.add(updateOrbit)
    }

    // Hover fade logic (only on devices with pointer hover)
    const hasHover = window.matchMedia('(hover: hover)').matches
    let leaveTimer = 0
    let isFadedOut = false

    const handlePointer = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest(HOVER_TARGETS)

      if (target) {
        if (leaveTimer) {
          window.clearTimeout(leaveTimer)
          leaveTimer = 0
        }
        if (!isFadedOut) {
          isFadedOut = true
          gsap.to(container, {
            opacity: HOVER_DIM_OPACITY,
            duration: 1.8,
            ease: 'power2.out',
            overwrite: 'auto',
          })
        }
      } else {
        if (isFadedOut && !leaveTimer) {
          // 0.25s delay so moving between neighbouring cards doesn't flicker
          leaveTimer = window.setTimeout(() => {
            isFadedOut = false
            leaveTimer = 0
            gsap.to(container, {
              opacity: 1,
              duration: 1.8,
              ease: 'power2.out',
              overwrite: 'auto',
            })
          }, 250)
        }
      }
    }

    const handleMouseLeave = () => {
      if (isFadedOut && !leaveTimer) {
        leaveTimer = window.setTimeout(() => {
          isFadedOut = false
          leaveTimer = 0
          gsap.to(container, {
            opacity: 1,
            duration: 1.8,
            ease: 'power2.out',
            overwrite: 'auto',
          })
        }, 250)
      }
    }

    if (hasHover) {
      window.addEventListener('mousemove', handlePointer, { passive: true })
      document.addEventListener('mouseleave', handleMouseLeave)
    }

    return () => {
      mobileMq.removeEventListener('change', onMq)
      window.removeEventListener('resize', measure)
      if (!reduced) {
        gsap.ticker.remove(updateOrbit)
      }
      if (hasHover) {
        window.removeEventListener('mousemove', handlePointer)
        document.removeEventListener('mouseleave', handleMouseLeave)
      }
      if (leaveTimer) {
        window.clearTimeout(leaveTimer)
      }
    }
  }, [reduced])

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{ zIndex: 0 }}
    >
      {GLOWS.map((g, i) => (
        <div
          key={i}
          ref={(el) => {
            glowRefs.current[i] = el
          }}
          className="absolute top-0 left-0 rounded-full pointer-events-none will-change-transform"
          style={{
            translate: '-50% -50%',
            width: 'clamp(540px, 50vw, 850px)',
            height: 'clamp(540px, 50vw, 850px)',
            background: `radial-gradient(circle closest-side, rgba(${g.rgb}, ${g.alpha}) 0%, rgba(${g.rgb}, ${g.alpha * 0.65}) 28%, rgba(${g.rgb}, ${g.alpha * 0.25}) 55%, transparent 75%)`,
          }}
        />
      ))}
    </div>
  )
}
