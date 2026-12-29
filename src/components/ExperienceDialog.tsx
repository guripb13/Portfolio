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

  /** Transform that lays the centred panel exactly over the card. */
  const overCard = () => {
    const from = card.getBoundingClientRect()
    const to = panel.current!.getBoundingClientRect()
    return {
      x: from.left + from.width / 2 - (to.left + to.width / 2),
      y: from.top + from.height / 2 - (to.top + to.height / 2),
      scaleX: from.width / to.width,
      scaleY: from.height / to.height,
    }
  }

  const close = () => {
    if (closing.current) return
    closing.current = true
    if (reduce()) return onClosed()
    gsap.to(content.current, { opacity: 0, duration: 0.15, overwrite: true })
    gsap.to(backdrop.current, { opacity: 0, duration: 0.45, overwrite: true })
    gsap.to(panel.current, { ...overCard(), duration: 0.45, ease: 'power3.inOut', overwrite: true, onComplete: onClosed })
  }

  useLayoutEffect(() => {
    if (reduce()) return
    const ctx = gsap.context(() => {
      gsap.from(backdrop.current, { opacity: 0, duration: 0.35 })
      gsap.from(panel.current, { ...overCard(), duration: 0.6, ease: 'power4.out' })
      gsap.from(content.current, { opacity: 0, duration: 0.35, delay: 0.2 })
    })
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // While open: freeze the page, hide the source card, keep focus in the dialog
  useEffect(() => {
    const root = document.getElementById('root')
    const trigger = document.activeElement as HTMLElement | null
    lenis?.stop()
    card.style.visibility = 'hidden'
    if (root) root.inert = true
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      lenis?.start()
      card.style.visibility = ''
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
      <div ref={backdrop} onClick={close} aria-hidden="true" className="absolute inset-0 bg-black/70 backdrop-blur-md" />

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
