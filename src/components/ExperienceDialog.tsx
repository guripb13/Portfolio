import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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

// Ease in and out: slow at the beginning, quicker in the middle, slow at the end. Same curve for opening and closing
const EASE = 'power3.inOut'
const OPEN_SECONDS = 0.8
const CLOSE_SECONDS = 0.7

// How much each line of the card grows, and the space above it once open: date, title, company, summary, "View details"
const GROW = [1.2, 1.3, 1.35, 1.35, 1]
const SPACE = [0, 12, 10, 24, 0]

/** Splits an element's text into the lines the browser drew, with each line's place relative to the card. */
const readLines = (el: HTMLElement, card: DOMRect) => {
  const node = el.firstChild as Text
  const range = document.createRange()
  const found: { from: number; to: number; top: number }[] = []
  for (let i = 0; i < node.length; i++) {
    if (/\s/.test(node.data[i])) continue
    range.setStart(node, i)
    range.setEnd(node, i + 1)
    const { top } = range.getClientRects()[0]
    const line = found[found.length - 1]
    if (line && Math.abs(top - line.top) < 2) line.to = i + 1
    else found.push({ from: i, to: i + 1, top })
  }
  return found.map(({ from, to }, i) => {
    range.setStart(node, from)
    range.setEnd(node, to)
    const box = range.getBoundingClientRect()
    // A word the browser hyphenated across two lines keeps its hyphen
    const split = i < found.length - 1 && found[i + 1].from === to && node.data[to - 1] !== '-'
    return { text: node.data.slice(from, to) + (split ? '-' : ''), x: box.left - card.left, y: box.top - card.top, width: box.width }
  })
}

/** The card's own text, line by line. The open view keeps those lines and only re-centres them. */
const readCard = (card: HTMLElement) => {
  const items = [...card.querySelectorAll<HTMLElement>(':scope > p, :scope > h3')]
  const room = Math.min(window.innerWidth - 32, 672) - (window.innerWidth < 640 ? 48 : 96)
  // About 325px goes to padding, spacing and skills; grow less on short screens so there is little or no scrolling
  const fit = (window.innerHeight - 390) / items.slice(0, 4).reduce((sum, el) => sum + el.offsetHeight, 0)
  const box = card.getBoundingClientRect()
  return items.map((el, i) => {
    const style = getComputedStyle(el)
    return {
      Tag: el.tagName.toLowerCase() as 'p' | 'h3',
      className: el.className,
      justified: style.textAlign === 'justify',
      width: el.offsetWidth,
      lineHeight: parseFloat(style.lineHeight),
      scale: Math.max(1, Math.min(GROW[i], room / el.offsetWidth, fit)),
      lines: readLines(el, box),
    }
  })
}

export default function ExperienceDialog({ job, card, onClosed }: Props) {
  const backdrop = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const lenis = useLenis()
  const skills = experienceSkills[job.company] ?? []
  const [blocks] = useState(() => readCard(card))

  const progress = useRef({ p: 0 }) // 0 = sitting on the card, 1 = open in the centre

  /**
   * One frame, Apple style: the box grows out of the card while every line of text travels from its place on the card
   * to the centre of the open view. At p = 0 each line sits exactly where the card drew it.
   */
  const render = () => {
    const el = panel.current
    if (!el) return
    const { p } = progress.current
    const rest = 1 - p
    const from = card.getBoundingClientRect()
    const moving = [...el.querySelectorAll<HTMLElement>('[data-move]')]

    // Measure where everything rests, without any transform
    el.style.transform = ''
    moving.forEach((line) => { line.style.transform = '' })
    const box = el.getBoundingClientRect()
    const range = document.createRange()
    const rests = moving.map((line) => {
      range.selectNodeContents(line)
      const text = range.getBoundingClientRect()
      const own = line.getBoundingClientRect()
      return { left: own.left, top: own.top, inX: text.left - own.left, inY: text.top - own.top }
    })
    const dx = from.left + from.width / 2 - (box.left + box.width / 2)
    const dy = from.top + from.height / 2 - (box.top + box.height / 2)

    el.style.transform = p === 1 ? '' : `translate(${dx * rest}px, ${dy * rest}px)`
    el.style.clipPath = p === 1 ? '' : `inset(${((box.height - from.height) / 2) * rest}px ${((box.width - from.width) / 2) * rest}px round 24px)`
    const all = blocks.flatMap((block) => block.lines.map((line) => ({ ...line, scale: block.scale })))
    moving.forEach((line, i) => {
      const { x, y, scale } = all[i]
      const { left, top, inX, inY } = rests[i]
      const s = 1 + (scale - 1) * p
      const startX = from.left + x
      const startY = from.top + y
      // Where the text should be now, minus where the box (already moved by the panel) would put it
      const tx = startX + (left + inX * scale - startX) * p - (left + inX * s) - dx * rest
      const ty = startY + (top + inY * scale - startY) * p - (top + inY * s) - dy * rest
      line.style.transform = p === 1 ? `scale(${scale})` : `translate(${tx}px, ${ty}px) scale(${s})`
    })

    // Only what exists on one side fades: "View details" leaves, the close button and skills arrive
    el.querySelectorAll<HTMLElement>('[data-hint]').forEach((n) => { n.style.opacity = String(Math.max(0, 1 - p * 3)) })
    el.querySelectorAll<HTMLElement>('[data-extra]').forEach((n) => { n.style.opacity = String(Math.max(0, (p - 0.6) / 0.4)) })
    card.style.opacity = '0' // the dialog stands exactly where the card was
  }

  const close = () => {
    if (closing.current) return
    closing.current = true
    if (reduce()) return onClosed()
    gsap.killTweensOf([progress.current, backdrop.current])
    gsap.to(backdrop.current, { opacity: 0, duration: CLOSE_SECONDS, ease: EASE })
    gsap.to(progress.current, { p: 0, duration: CLOSE_SECONDS, ease: EASE, onUpdate: render, onComplete: onClosed })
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
      gsap.fromTo(backdrop.current, { opacity: 0 }, { opacity: 1, duration: OPEN_SECONDS, ease: EASE })
      gsap.to(state, { p: 1, duration: OPEN_SECONDS, ease: EASE, onUpdate: render })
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
          className="absolute left-3 top-3 z-10 grid size-10 cursor-pointer place-items-center rounded-full border border-neon/30 bg-deep text-frost transition-colors hover:bg-neon/20"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div data-lenis-prevent className="min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-6 pb-8 pt-16 sm:px-12 sm:pb-12">
          {/* Every line is centred on its own, so both margins always match */}
          {blocks.map(({ Tag, className, justified, width, lineHeight, scale, lines }, i) => (
            // "View details" takes no room in the open view
            <Tag key={i} lang="en" data-hint={i === 4 ? '' : undefined} className={className} style={{ marginTop: SPACE[i], height: i === 4 ? 0 : undefined, textAlign: 'left' }}>
              {lines.map((line, n) => {
                // Full lines of the summary stay justified; every other line is as wide as its words
                const full = justified && n < lines.length - 1
                return (
                  <span key={n} className="mx-auto block" style={{ width: (full ? width : line.width) * scale, height: lineHeight * scale }}>
                    <span data-move className="block origin-top-left whitespace-nowrap" style={full ? { width, textAlignLast: 'justify' } : { width: 'max-content' }}>{line.text}</span>
                  </span>
                )
              })}
            </Tag>
          ))}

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
