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

export default function ExperienceDialog({ job, card, onClosed }: Props) {
  const backdrop = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const lenis = useLenis()
  const skills = experienceSkills[job.company] ?? []

  const progress = useRef({ p: 0 }) // 0 = sitting on the card, 1 = open in the centre

  /** Draws one frame. The panel is never scaled (that squashes text): it moves and its visible area grows. */
  const render = () => {
    const el = panel.current
    if (!el) return
    const { p } = progress.current
    const from = card.getBoundingClientRect()
    const w = el.offsetWidth
    const h = el.offsetHeight
    const rest = 1 - p
    const x = (from.left + from.width / 2 - (el.offsetLeft + w / 2)) * rest
    const y = (from.top + from.height / 2 - (el.offsetTop + h / 2)) * rest
    const cutX = (Math.max(0, w - from.width) / 2) * rest
    const cutY = (Math.max(0, h - from.height) / 2) * rest
    const fade = Math.min(1, p / 0.3) // card and panel cross-fade near the card end
    el.style.transform = p === 1 ? '' : `translate3d(${x}px, ${y}px, 0)`
    el.style.clipPath = p === 1 ? '' : `inset(${cutY}px ${cutX}px round 24px)`
    el.style.opacity = String(fade)
    card.style.opacity = String(1 - fade)
  }

  const close = () => {
    if (closing.current) return
    closing.current = true
    if (reduce()) return onClosed()
    const items = content.current!.children
    gsap.killTweensOf([progress.current, backdrop.current, ...items])
    gsap.to([...items, closeButton.current], { opacity: 0, duration: 0.2, ease: 'power1.out' })
    gsap.to(backdrop.current, { opacity: 0, duration: 0.5, delay: 0.05, ease: 'power1.inOut' })
    gsap.to(progress.current, { p: 0, duration: 0.55, delay: 0.05, ease: 'power3.inOut', onUpdate: render, onComplete: onClosed })
  }

  useLayoutEffect(() => {
    const original = card.style.opacity
    const state = progress.current
    const items = content.current!.children
    if (reduce()) {
      state.p = 1
      render()
    } else {
      state.p = 0
      render()
      gsap.fromTo(backdrop.current, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power1.out' })
      gsap.to(state, { p: 1, duration: 0.65, ease: 'power3.inOut', onUpdate: render })
      gsap.fromTo(items, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45, delay: 0.3, stagger: 0.05, ease: 'power2.out' })
      gsap.fromTo(closeButton.current, { opacity: 0 }, { opacity: 1, duration: 0.3, delay: 0.45 })
    }
    return () => {
      gsap.killTweensOf([state, backdrop.current, closeButton.current, ...items])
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
        aria-labelledby="experience-dialog-title"
        data-cursor-hide
        className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-neon/30 bg-deep shadow-2xl sm:max-h-[calc(100dvh-4rem)]"
      >
        <button
          ref={closeButton}
          type="button"
          onClick={close}
          aria-label="Close"
          data-cursor-preserve
          className="absolute left-3 top-3 z-10 grid size-10 cursor-pointer place-items-center rounded-full border border-neon/30 bg-deep text-frost transition-colors hover:bg-neon/20"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div ref={content} data-lenis-prevent className="min-h-0 overflow-y-auto overscroll-contain px-6 pb-10 pt-16 text-center sm:px-14 sm:pb-14 sm:pt-20">
          <p className="mx-auto inline-block rounded-full border border-neon/30 bg-neon/10 px-4 py-1.5 text-sm text-neon-soft">{job.period}</p>
          <h3 id="experience-dialog-title" className="mt-5 text-balance text-[clamp(1.6rem,4.5vw,2.5rem)] leading-tight">{job.role}</h3>
          <p className="mt-2 text-balance text-frost/90">{job.company}</p>
          <div aria-hidden="true" className="mx-auto mt-6 h-px w-16 bg-neon/50" />
          <p className="mx-auto mt-6 max-w-prose text-pretty leading-relaxed text-mist">{job.summary}</p>

          {skills.length > 0 && (
            <>
              <h4 className="mt-8 text-lg">Skills gained</h4>
              <ul className="mt-4 flex flex-wrap justify-center gap-2">
                {skills.map((skill) => (
                  <li key={skill} className="rounded-full border border-neon/25 px-3.5 py-1.5 text-sm text-frost">{skill}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
