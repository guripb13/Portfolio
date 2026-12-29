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
  const surface = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const lenis = useLenis()
  const skills = experienceSkills[job.company] ?? []

  const progress = useRef({ p: 0 }) // 0 = sitting on the card, 1 = open in the centre

  /**
   * The dialog is laid out once, at its final size, and never moves or scales. The card's own shape grows around it:
   * a clip window starts at the card's rectangle and opens to the full dialog, so the skills and details stay still
   * and are simply revealed as the card expands.
   */
  const render = () => {
    const dialog = panel.current
    const bg = surface.current
    if (!dialog || !bg) return
    const { p } = progress.current
    const open = p === 1
    const from = card.getBoundingClientRect()
    const to = dialog.getBoundingClientRect()
    const fade = clamp(p / 0.12) // the card hands over to the dialog almost immediately, the growth does the rest

    // Inset of the dialog's box that matches the card's box (0 at the start, full box at the end)
    const il = Math.max(0, (from.left - to.left) * (1 - p))
    const it = Math.max(0, (from.top - to.top) * (1 - p))
    const ir = Math.max(0, (to.right - from.right) * (1 - p))
    const ib = Math.max(0, (to.bottom - from.bottom) * (1 - p))
    const radius = mix(parseFloat(getComputedStyle(card).borderRadius), 24, p)

    dialog.style.clipPath = open ? '' : `inset(${it}px ${ir}px ${ib}px ${il}px round ${radius}px)`
    dialog.style.opacity = String(fade)
    dialog.style.background = open ? '' : 'transparent'
    dialog.style.borderColor = open ? '' : 'transparent'
    dialog.style.boxShadow = open ? '' : 'none'
    card.style.opacity = String(1 - fade)
    dialog.querySelectorAll<HTMLElement>('[data-extra]').forEach((el) => {
      el.style.opacity = open ? '' : '1'
    })
    // The solid surface grows with the window so the card's glass turns into the dialog's background
    Object.assign(bg.style, {
      display: open ? 'none' : 'block',
      left: `${from.left + (to.left - from.left) * p}px`,
      top: `${from.top + (to.top - from.top) * p}px`,
      width: `${from.width + (to.width - from.width) * p}px`,
      height: `${from.height + (to.height - from.height) * p}px`,
      borderRadius: `${radius}px`,
      opacity: String(fade),
    })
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

      {/* The morphing background: a card-sized box at the start, the dialog at the end */}
      <div ref={surface} aria-hidden="true" className="pointer-events-none absolute hidden border border-neon/30 bg-deep shadow-2xl" />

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
          data-extra
          data-cursor-preserve
          className="absolute right-3 top-3 z-10 grid size-10 cursor-pointer place-items-center rounded-full border border-neon/30 bg-deep text-frost transition-colors hover:bg-neon/20"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div data-lenis-prevent className="min-h-0 overflow-y-auto overscroll-contain px-6 pb-8 pt-16 text-left sm:px-12 sm:pb-12">
          <p data-extra className="inline-block rounded-full border border-neon/30 bg-neon/10 px-4 py-1.5 text-sm text-neon-soft">{job.period}</p>
          <h3 id="experience-dialog-title" className="mt-5 text-balance text-[clamp(1.6rem,4.5vw,2.5rem)] leading-tight">{job.role}</h3>
          <p className="mt-2 text-balance font-medium text-frost/90">{job.company}</p>
          <p className="mt-6 max-w-prose text-pretty leading-relaxed text-mist">{job.summary}</p>

          {skills.length > 0 && (
            <div data-extra>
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
