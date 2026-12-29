import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLenis } from 'lenis/react'
import { gsap } from '../lib/gsap'
import type { Job } from '../data/resume'
import { experienceSkills } from '../data/experienceSkills'

interface Props {
  job: Job
  card: HTMLElement // the clicked card: the animation starts and ends on it
  onClosed: () => void // called after the return animation
}

// Like the certificate lightbox, only the OS setting removes this animation
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Critically damped spring, like iOS opening and closing an app: quick to move, long soft landing, no bounce. */
const spring = (t: number) => (1 - (1 + 8 * t) * Math.exp(-8 * t)) / (1 - 9 * Math.exp(-8))

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (n: number) => Math.min(1, Math.max(0, n))

export default function ExperienceDialog({ job, card, onClosed }: Props) {
  const backdrop = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const lenis = useLenis()
  const skills = experienceSkills[job.company] ?? []

  const progress = useRef({ p: 0 }) // 0 = sitting on the card, 1 = open in the centre

  /**
   * The whole dialog moves as one piece, like an iOS app zooming out of its icon: it starts at the card's size and
   * position (scaled uniformly, so no text re-wraps or squashes) and grows to its full size. Title, summary and skills
   * all travel with the card.
   */
  const render = () => {
    const dialog = panel.current
    if (!dialog) return
    const { p } = progress.current
    const from = card.getBoundingClientRect()
    const fade = clamp(p / 0.15) // the card's glass hands over to the dialog right at the start

    // Layout box of the dialog (ignores transforms): its top-left sits at (L, T) in the viewport
    const L = dialog.offsetLeft
    const T = dialog.offsetTop
    const W = dialog.offsetWidth
    const s = mix(Math.min(1, from.width / W), 1, p)
    const tx = mix(from.left - L, 0, p)
    const ty = mix(from.top - T, 0, p)

    dialog.style.transformOrigin = '0 0'
    dialog.style.transform = p === 1 ? '' : `translate(${tx}px, ${ty}px) scale(${s})`
    dialog.style.opacity = String(fade)
    dialog.style.background = p === 1 ? '' : 'transparent'
    dialog.style.borderColor = p === 1 ? '' : 'transparent'
    dialog.style.boxShadow = p === 1 ? '' : 'none'
    card.style.opacity = String(1 - fade)
  }

  const close = () => {
    if (closing.current) return
    closing.current = true
    if (reduce()) return onClosed()
    gsap.killTweensOf([progress.current, backdrop.current])
    gsap.to(backdrop.current, { opacity: 0, duration: 0.5, ease: 'power2.out' })
    gsap.to(progress.current, { p: 0, duration: 0.55, ease: spring, onUpdate: render, onComplete: onClosed })
  }

  useLayoutEffect(() => {
    const original = card.style.opacity
    const state = progress.current
    if (reduce()) {
      state.p = 1
      render()
    } else {
      state.p = 0
      render()
      gsap.fromTo(backdrop.current, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power2.out' })
      gsap.to(state, { p: 1, duration: 0.65, ease: spring, onUpdate: render })
    }
    return () => {
      gsap.killTweensOf([state, backdrop.current])
      card.style.opacity = original
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // While open: freeze the page, keep focus in the dialog
  useEffect(() => {
    const root = document.getElementById('root')
    const trigger = document.activeElement as HTMLElement | null
    lenis?.stop()
    if (root) root.inert = true
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      lenis?.start()
      if (root) root.inert = false
      trigger?.focus({ preventScroll: true })
    }
  }, [card, lenis])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      // Close is the only control, so Tab stays on it
      if (e.key === 'Tab') {
        e.preventDefault()
        closeButton.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center p-4 sm:p-8">
      {/* Click anywhere outside the card -> close */}
      <div ref={backdrop} onClick={close} aria-hidden="true" className="absolute inset-0 bg-black/70 backdrop-blur-sm" />

      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={`${job.role} at ${job.company}`}
        data-cursor-hide
        className="relative flex max-h-[calc(100dvh-2rem)] max-w-full flex-col overflow-hidden rounded-3xl border border-neon/30 bg-deep shadow-2xl sm:max-h-[calc(100dvh-4rem)]"
      >
        <button
          ref={closeButton}
          type="button"
          onClick={close}
          aria-label="Close"
          data-cursor-preserve
          className="absolute right-3 top-3 z-10 grid size-10 cursor-pointer place-items-center rounded-full border border-neon/30 bg-deep text-frost transition-colors hover:bg-neon/20"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div data-lenis-prevent className="min-h-0 overflow-y-auto overscroll-contain px-6 pb-8 pt-16 text-left sm:px-12 sm:pb-12">
          <p className="inline-block rounded-full border border-neon/30 bg-neon/10 px-4 py-1.5 text-sm text-neon-soft">{job.period}</p>
          <h3 id="experience-dialog-title" className="mt-5 text-balance text-[clamp(1.6rem,4.5vw,2.5rem)] leading-tight">{job.role}</h3>
          <p className="mt-2 text-balance font-medium text-frost/90">{job.company}</p>
          <p className="mt-6 max-w-prose text-pretty leading-relaxed text-mist">{job.summary}</p>

          {skills.length > 0 && (
            <div>
              <h4 className="mt-8 text-lg">Skills gained</h4>
              <ul className="mt-4 flex flex-wrap gap-2">
                {skills.map((skill) => (
                  <li key={skill} className="rounded-full border border-neon/25 px-3.5 py-1.5 text-sm text-frost">{skill}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

    </div>,
    document.body,
  )
}
