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

const MAX_ZOOM = 1.35

export default function ExperienceDialog({ job, card, onClosed }: Props) {
  const backdrop = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null) // reserves the enlarged size of the text
  const text = useRef<HTMLDivElement>(null) // the card's own text, scaled up
  const flight = useRef<HTMLDivElement>(null)
  const flyer = useRef<HTMLElement | null>(null)
  const zoom = useRef(1)
  const closeButton = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const lenis = useLenis()
  const skills = experienceSkills[job.company] ?? []

  const progress = useRef({ p: 0 }) // 0 = sitting on the card, 1 = open in the centre

  const cardText = () => Array.from(card.querySelectorAll<HTMLElement>(':scope > p, :scope > h3'))

  /**
   * Copies the card's text into the dialog at the card's own width, then enlarges it as one piece. Every line breaks
   * exactly where it does on the card, so no word ever jumps, re-wraps or cross-fades during the animation.
   */
  const fit = () => {
    const dialog = panel.current
    const box = frame.current
    const block = text.current
    const source = cardText()
    if (!dialog || !box || !block || !scroller.current || !source.length) return

    const width = source[0].offsetWidth
    const pad = parseFloat(getComputedStyle(scroller.current).paddingLeft)
    const room = window.innerWidth - (window.innerWidth < 640 ? 32 : 64) - 2 * pad - 2
    const k = Math.min(MAX_ZOOM, room / width)
    zoom.current = k

    block.replaceChildren(
      ...source.map((el) => {
        const copy = el.cloneNode(true) as HTMLElement
        copy.style.visibility = ''
        return copy
      }),
    )
    // "View details" belongs to the card only: keep it out of the layout, it just dissolves during the animation
    const hint = block.lastElementChild as HTMLElement
    Object.assign(hint.style, { position: 'absolute', top: '100%', left: '0', opacity: '0' })
    hint.dataset.hint = ''

    block.style.width = `${width}px`
    block.style.transform = `scale(${k})`
    box.style.width = `${width * k}px`
    box.style.height = `${block.offsetHeight * k}px`
    dialog.style.width = `${width * k + 2 * pad + 2}px`
  }

  /** Lifts the text into a free layer, so it can travel outside the dialog's clipping box. */
  const takeOff = () => {
    const block = text.current
    if (!block || !flight.current || flyer.current) return
    const rect = block.getBoundingClientRect()
    const copy = block.cloneNode(true) as HTMLElement
    Object.assign(copy.style, { position: 'absolute', left: `${rect.left}px`, top: `${rect.top}px`, visibility: '' })
    flight.current.appendChild(copy)
    flyer.current = copy
    block.style.visibility = 'hidden'
  }

  /** Puts the real text back and removes the travelling copy. */
  const land = () => {
    flyer.current?.remove()
    flyer.current = null
    if (text.current) text.current.style.visibility = ''
  }

  /** Draws one frame. The background changes size; the text only moves and scales uniformly. */
  const render = () => {
    const dialog = panel.current
    const bg = surface.current
    const block = text.current
    if (!dialog || !bg || !block) return
    const { p } = progress.current
    const open = p === 1
    const from = card.getBoundingClientRect()
    const to = dialog.getBoundingClientRect()
    const fade = clamp(p / 0.25) // the card's glass turns into the solid surface while everything moves fastest

    Object.assign(bg.style, {
      display: open ? 'none' : 'block',
      left: `${mix(from.left, to.left, p)}px`,
      top: `${mix(from.top, to.top, p)}px`,
      width: `${mix(from.width, to.width, p)}px`,
      height: `${mix(from.height, to.height, p)}px`,
      borderRadius: `${mix(parseFloat(getComputedStyle(card).borderRadius), parseFloat(getComputedStyle(dialog).borderRadius), p)}px`,
      opacity: String(fade),
    })
    dialog.style.background = open ? '' : 'transparent'
    dialog.style.borderColor = open ? '' : 'transparent'
    dialog.style.boxShadow = open ? '' : 'none'
    // Nothing in the dialog may show outside the background while it is still growing or shrinking
    const left = mix(from.left, to.left, p)
    const top = mix(from.top, to.top, p)
    dialog.style.clipPath = open
      ? ''
      : `inset(${top - to.top}px ${to.right - left - mix(from.width, to.width, p)}px ${to.bottom - top - mix(from.height, to.height, p)}px ${left - to.left}px)`
    card.style.opacity = String(1 - fade)
    dialog.querySelectorAll<HTMLElement>('[data-extra]').forEach((el) => {
      el.style.opacity = open ? '' : String(clamp((p - 0.6) / 0.4))
    })

    const copy = flyer.current
    if (copy) {
      const start = cardText()[0].getBoundingClientRect()
      const end = block.getBoundingClientRect()
      const scale = mix(1, zoom.current, p)
      const x = mix(start.left, end.left, p) - parseFloat(copy.style.left)
      const y = mix(start.top, end.top, p) - parseFloat(copy.style.top)
      copy.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
      // If the dialog was scrolled, the part above its top edge stays hidden while closing
      const cut = (Math.max(0, scroller.current!.getBoundingClientRect().top - end.top) / zoom.current) * p
      copy.style.clipPath = cut ? `inset(${cut}px 0 -10% 0)` : ''
      copy.querySelector<HTMLElement>('[data-hint]')!.style.opacity = String(1 - clamp(p / 0.2))
    }
  }

  const close = () => {
    if (closing.current) return
    closing.current = true
    if (reduce()) return onClosed()
    gsap.killTweensOf([progress.current, backdrop.current])
    takeOff()
    render()
    cardText().forEach((el) => (el.style.visibility = 'hidden'))
    gsap.to(backdrop.current, { opacity: 0, duration: 0.5, ease: 'power2.out' })
    gsap.to(progress.current, { p: 0, duration: 0.55, ease: spring, onUpdate: render, onComplete: onClosed })
  }

  useLayoutEffect(() => {
    const original = card.style.opacity
    const state = progress.current
    fit()
    if (reduce()) {
      state.p = 1
      render()
    } else {
      state.p = 0
      takeOff()
      render()
      cardText().forEach((el) => (el.style.visibility = 'hidden'))
      gsap.fromTo(backdrop.current, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power2.out' })
      gsap.to(state, { p: 1, duration: 0.65, ease: spring, onUpdate: render, onComplete: land })
    }
    const onResize = () => {
      if (!closing.current) fit()
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      gsap.killTweensOf([state, backdrop.current])
      land()
      cardText().forEach((el) => (el.style.visibility = ''))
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

        <div ref={scroller} data-lenis-prevent className="min-h-0 overflow-y-auto overscroll-contain px-6 pb-8 pt-16 sm:px-12 sm:pb-12">
          <div ref={frame}>
            <div ref={text} className="relative origin-top-left" />
          </div>

          {skills.length > 0 && (
            <div data-extra>
              <div aria-hidden="true" className="mt-8 h-px w-16 bg-neon/50" />
              <h4 className="mt-6 text-lg">Skills gained</h4>
              <ul className="mt-4 flex flex-wrap gap-2">
                {skills.map((skill) => (
                  <li key={skill} className="rounded-full border border-neon/25 px-3.5 py-1.5 text-sm text-frost">{skill}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Text in flight between the card and the dialog */}
      <div ref={flight} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" />
    </div>,
    document.body,
  )
}
