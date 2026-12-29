import { useEffect, useRef, useState } from 'react'
import { gsap, ScrollTrigger, useGSAP } from '../lib/gsap'
import { resume, type Job } from '../data/resume'
import { getLite } from '../lib/liteMode'
import GlassCard from './GlassCard'
import ExperienceDialog from './ExperienceDialog'

/** Phones and touch-only screens. Everything marked 'mobile only' below is OFF on desktop (mouse + wide window). */
const MOBILE_MQ = '(max-width: 767px), (hover: none) and (pointer: coarse)'

/** Vertical timeline whose gradient line draws itself with scroll; each milestone pops in. */
export default function Timeline() {
  const root = useRef<HTMLElement>(null)
  const [opened, setOpened] = useState<{ job: Job; card: HTMLElement } | null>(null)

  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      if (getLite()) {
        gsap.set('.tl-progress', { scaleY: 1 })
        return
      }
      gsap.fromTo('.tl-progress', { scaleY: 0 }, { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '.tl-track', start: 'top 60%', end: 'bottom 60%', scrub: true } })
      const cleanups: (() => void)[] = []
      gsap.utils.toArray<HTMLElement>('.tl-item').forEach((item) => {
        gsap.from(item.querySelector('.tl-card'), { opacity: 0, y: 50, scale: 0.92, duration: 0.9, ease: 'back.out(1.5)', scrollTrigger: { trigger: item, start: 'top 82%' } })
        gsap.to(item.querySelector('.tl-dot'), { scale: 1, backgroundColor: '#3d8bff', boxShadow: '0 0 0 6px rgba(61,139,255,.25), 0 0 24px rgba(61,139,255,.9)', duration: 0.5, scrollTrigger: { trigger: item.querySelector('.tl-dot') || item, start: 'center 60%', toggleActions: 'play none none reverse' } })

        const GLOW_MS = 2500
        const card = item.querySelector('.tl-card') as HTMLElement
        const dotEl = item.querySelector('.tl-dot') as HTMLElement
        if (!card || !dotEl) return
        let t = 0

        const playGlow = () => {
          card.classList.add('is-dot-glow')
          window.clearTimeout(t)
          t = window.setTimeout(() => card.classList.remove('is-dot-glow'), GLOW_MS)
        }
        const stopGlow = () => {
          window.clearTimeout(t)
          card.classList.remove('is-dot-glow')
        }

        // Glow starts the moment the whole card is on screen (its bottom edge reaches the bottom of the viewport).
        // The trigger is the <li> (item), not the card: the card is animated with y/scale, which would shift the trigger point.
        ScrollTrigger.create({
          trigger: item,
          start: 'bottom bottom',   // when the bottom of the item hits the bottom of the viewport
          onEnter: playGlow,
          onLeaveBack: stopGlow,
        })
        dotEl.addEventListener('pointerenter', playGlow)
        cleanups.push(() => {
          window.clearTimeout(t)
          card.classList.remove('is-dot-glow')
          dotEl.removeEventListener('pointerenter', playGlow)
        })
      })
      return () => {
        cleanups.forEach((c) => c())
      }
    })
    mm.add('(prefers-reduced-motion: reduce)', () => {
      gsap.set('.tl-progress', { scaleY: 1 })
    })
    return () => mm.revert()
  }, { scope: root })

  // MOBILE ONLY. The comet on each card orbits through an animated custom property, which the browser runs on the main
  // thread (style recalculation every frame) even while the ring is invisible. On phones it is paused while the card is
  // outside the viewport. On screen nothing changes, and on desktop this does nothing at all.
  useEffect(() => {
    const host = root.current
    if (!host || typeof IntersectionObserver === 'undefined') return
    const mq = window.matchMedia(MOBILE_MQ)
    const cards = host.querySelectorAll('.tl-card')
    const rings = (card: Element) => card.querySelectorAll<HTMLElement>('.tl-ring, .tl-halo')
    let io: IntersectionObserver | null = null

    const stop = () => {
      io?.disconnect()
      io = null
      cards.forEach((c) => rings(c).forEach((n) => { n.style.animationPlayState = '' }))
    }
    const start = () => {
      if (io) return
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            const state = e.isIntersecting ? '' : 'paused'
            rings(e.target).forEach((n) => { n.style.animationPlayState = state })
          }
        },
        { rootMargin: '200px 0px' },
      )
      cards.forEach((c) => io!.observe(c))
    }
    const sync = () => (mq.matches ? start() : stop())

    sync()
    mq.addEventListener('change', sync)
    return () => {
      mq.removeEventListener('change', sync)
      stop()
    }
  }, [])

  return (
    <section id="experience" ref={root} className="relative py-28 md:py-40">
      <div className="mx-auto max-w-5xl px-6 md:px-12 md:max-lg:px-5">
        <h2 id="experience-heading" className="text-[clamp(2.25rem,5vw,4.25rem)]">Where I've worked</h2>

        <ol className="tl-track relative mt-16 space-y-10 md:space-y-14">
          <div
            className="tl-line absolute bottom-0 left-4 top-0 w-px -translate-x-1/2 bg-white/10 md:left-1/2"
            aria-hidden="true"
          >
            <div className="tl-progress h-full w-full origin-top bg-neon" />
          </div>

          {resume.experience.map((job, i) => {
            const isRight = i % 2 === 1
            return (
              <li
                key={job.company}
                className={`tl-item relative pl-12 md:w-1/2 md:pl-0 ${
                  isRight ? 'md:ml-auto md:pl-14 md:max-lg:pl-7' : 'md:mr-auto md:pr-14 md:max-lg:pr-7'
                }`}
              >
                <span
                  data-cursor-dot
                  aria-hidden="true"
                  className={`tl-dot ${
                    isRight ? 'tl-dot-right' : 'tl-dot-left'
                  } absolute size-3.5 scale-75 rounded-full border border-white/40 bg-void top-1/2 -mt-[7px] z-10 transition-colors duration-300 before:absolute before:-inset-4 before:rounded-full before:content-['']`}
                />
                <GlassCard data-experience-card data-cursor-hide className={`tl-card p-6 md:p-8 md:max-lg:max-w-[21rem] md:max-lg:p-5 ${isRight ? '' : 'md:max-lg:ml-auto'}`}>
                  {/* hover glow: crisp orbiting border + soft halo */}
                  <span aria-hidden="true" className="tl-halo" />
                  <span aria-hidden="true" className="tl-ring" />
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`View details: ${job.role} at ${job.company}`}
                    onClick={(e) => setOpened({ job, card: e.currentTarget.parentElement! })}
                    className="absolute inset-0 z-10 cursor-pointer rounded-[inherit]"
                  />

                  <p className="text-sm text-neon-soft">{job.period}</p>
                  <h3 className="mt-2 text-2xl md:text-[2.5rem] md:max-lg:mt-1 md:max-lg:text-[1.5rem]">{job.role}</h3>
                  <p className="mt-1 font-medium text-[0.8rem]  text-mist text-frost/90 md:max-lg:text-[0.875rem]">{job.company}</p>
                  <p lang="en" className="mt-4 text-justify  text-[0.9rem] leading-[1.65] text-mist md:max-lg:mt-3 md:max-lg:text-[0.8rem] md:max-lg:leading-[1.5]">{job.summary}</p>
                  <p aria-hidden="true" className="mt-4 text-sm text-neon-soft">View details</p>
                </GlassCard>
              </li>
            )
          })}
        </ol>
      </div>
      {opened && <ExperienceDialog {...opened} onClosed={() => setOpened(null)} />}
    </section>
  )
}
