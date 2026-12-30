import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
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

// How much each line of the card grows, and the space above it once open: date, title, company, summary, "View details"
const GROW = [1.2, 1.3, 1.35, 1.35, 1]
const SPACE = [0, 12, 10, 24, 0]

/** The card's own text elements. The dialog renders them with the same classes and width, so no line ever re-wraps. */
const readCard = (card: HTMLElement) => {
  const items = [...card.querySelectorAll<HTMLElement>(':scope > p, :scope > h3')]
  const room = Math.min(window.innerWidth - 32, 672) - (window.innerWidth < 640 ? 48 : 96)
  // About 325px goes to padding, spacing and skills; grow less on short screens so there is little or no scrolling
  const fit = (window.innerHeight - 390) / items.slice(0, 4).reduce((sum, el) => sum + el.offsetHeight, 0)
  return items.map((el, i) => ({
    Tag: el.tagName.toLowerCase() as 'p' | 'h3',
    className: el.className,
    text: el.textContent,
    width: el.offsetWidth,
    scale: Math.max(1, Math.min(GROW[i], room / el.offsetWidth, fit)),
  }))
}

/** Gives a scaled line the layout height it visibly takes (a transform alone does not). */
function Sized({ scale, width, children }: { scale: number; width: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current!
    el.style.height = `${(el.firstElementChild as HTMLElement).offsetHeight * scale}px`
  })
  return <div ref={box} style={{ width: width * scale }}>{children}</div>
}

export default function ExperienceDialog({ job, card, onClosed }: Props) {
  const backdrop = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const lenis = useLenis()
  const skills = experienceSkills[job.company] ?? []
  const [lines] = useState(() => readCard(card))

  const progress = useRef({ p: 0 }) // 0 = sitting on the card, 1 = open in the centre

  /**
   * One frame, Apple style: the box grows out of the card while every line of text travels from its place on the card
   * to its place in the open view. Nothing is swapped or cross-faded.
   */
  const render = () => {
    const el = panel.current
    if (!el) return
    const { p } = progress.current
    const rest = 1 - p
    const from = card.getBoundingClientRect()
    const sources = card.querySelectorAll<HTMLElement>(':scope > p, :scope > h3')
    const moving = [...el.querySelectorAll<HTMLElement>('[data-move]')]

    // Measure where everything rests, without any transform
    el.style.transform = ''
    moving.forEach((line) => { line.style.transform = '' })
    const box = el.getBoundingClientRect()
    const rests = moving.map((line) => line.getBoundingClientRect())
    const dx = from.left + from.width / 2 - (box.left + box.width / 2)
    const dy = from.top + from.height / 2 - (box.top + box.height / 2)

    el.style.transform = p === 1 ? '' : `translate(${dx * rest}px, ${dy * rest}px)`
    el.style.clipPath = p === 1 ? '' : `inset(${((box.height - from.height) / 2) * rest}px ${((box.width - from.width) / 2) * rest}px round 24px)`
    moving.forEach((line, i) => {
      const start = sources[i].getBoundingClientRect()
      const x = (start.left - rests[i].left - dx) * rest
      const y = (start.top - rests[i].top - dy) * rest
      line.style.transform = p === 1 ? '' : `translate(${x}px, ${y}px) scale(${1 + (lines[i].scale - 1) * p})`
      if (p === 1) line.style.transform = `scale(${lines[i].scale})`
    })

    // Only what exists on one side fades: "View details" leaves, the close button and skills arrive
    const hint = moving[4]
    if (hint) hint.style.opacity = String(Math.max(0, 1 - p * 3))
    el.querySelectorAll<HTMLElement>('[data-extra]').forEach((n) => { n.style.opacity = String(Math.max(0, (p - 0.6) / 0.4)) })
    card.style.opacity = '0' // the dialog stands exactly where the card was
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
        className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-neon/30 bg-deep shadow-2xl sm:max-h-[calc(100dvh-4rem)]"
      >
        <button
          ref={closeButton}
          type="button"
          onClick={close}
          aria-label="Close"
          data-cursor-preserve
          data-extra
          className="absolute right-3 top-3 z-10 grid size-10 cursor-pointer place-items-center rounded-full border border-neon/30 bg-deep text-frost transition-colors hover:bg-neon/20"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div data-lenis-prevent className="min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-6 pb-8 pt-16 text-left sm:px-12 sm:pb-12">
          {/* One centred column, so the margins match on both sides */}
          <div className="mx-auto" style={{ width: Math.max(...lines.map((l) => l.width * l.scale)) }}>
          {lines.map(({ Tag, className, text, width, scale }, i) => (
            // The wrapper reserves the enlarged size; "View details" takes no room in the open view
            <div key={i} style={{ marginTop: SPACE[i], height: i === 4 ? 0 : undefined }}>
              <Sized scale={scale} width={width}>
                <Tag data-move lang="en" className={`origin-top-left ${className}`} style={{ marginTop: 0, width }}>{text}</Tag>
              </Sized>
            </div>
          ))}

          </div>

          {skills.length > 0 && (
            <div data-extra className="text-center">
              <h4 className="mt-8 text-lg">Skills gained</h4>
              <ul className="mt-4 flex flex-wrap justify-center gap-2">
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
