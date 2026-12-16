import { useRef } from 'react'
import { gsap, useGSAP } from '../lib/gsap'
import { glideTo } from '../lib/navLock'
import { resume } from '../data/resume'
import GlassCard from './GlassCard'
import Words from './Words'

const { about } = resume

/** Shared card styling. min-w-0 / min-h-0 / overflow-hidden guarantee content can never push a card out of its cell. */
const CARD = 'ab-card glass min-h-0 min-w-0 overflow-hidden p-5 lg:p-[clamp(1rem,2.6svh,1.75rem)]'
const SMALL = 'ab-small text-[clamp(0.75rem,1.9svh,0.95rem)] leading-snug'

/** Same condition as the landscape CSS below: phones turned sideways. */
const LANDSCAPE_QUERY = '(orientation:landscape) and (max-height:520px) and (max-width:1023px)'

/**
 * Phones turned sideways (short, wide screens): the About cards are NOT squeezed onto one screen any more.
 * They flow down the page in rows of three (a 12-column "bento" with uneven column spans), keeping
 * comfortable, readable text sizes (rem based, not height based). The section scrolls naturally and the
 * existing scroll-reveal animation plays row by row.
 *
 *   Row 1:  Portrait (3)  |  Intro (6)       |  4+ years (3)
 *   Row 2:  6 certs (3)   |  Skills (6)      |  Languages (3)
 *   Row 3:  Education (12)
 *   Row 4:  Current focus bar
 */
const LANDSCAPE_CSS = `
@media (orientation:landscape) and (max-height:520px) and (max-width:1023px){
  #about{min-height:0 !important;justify-content:flex-start !important;padding-top:4.5rem !important;padding-bottom:2rem !important}
  #about > div{max-width:none !important;padding-left:max(1rem,env(safe-area-inset-left)) !important;padding-right:max(1rem,env(safe-area-inset-right)) !important}

  #about .about-grid{
    display:grid !important;
    grid-template-columns:repeat(12,minmax(0,1fr)) !important;
    grid-template-rows:none !important;
    grid-auto-rows:auto !important;
    height:auto !important;
    gap:.75rem !important;
    align-items:stretch;
  }
  #about .glass{border-radius:1rem !important}
  #about .ab-card{min-height:0 !important;padding:.9rem 1rem !important}

  /* ── Row 1 ── */
  #about [data-step="portrait"]{grid-column:1 / span 3 !important;grid-row:1 !important;aspect-ratio:auto !important;min-height:15rem !important;padding:0 !important}
  #about [data-step="intro"]{grid-column:4 / span 6 !important;grid-row:1 !important;gap:.75rem !important;justify-content:space-between}
  #about [data-step="stat-4"]{grid-column:10 / span 3 !important;grid-row:1 !important;gap:.5rem !important}

  /* ── Row 2 ── */
  #about [data-step="stat-6"]{grid-column:1 / span 3 !important;grid-row:2 !important;gap:.5rem !important}
  #about [data-step="skills"]{grid-column:4 / span 6 !important;grid-row:2 !important}
  #about [data-step="languages"]{grid-column:10 / span 3 !important;grid-row:2 !important;gap:.25rem !important}

  /* ── Row 3 ── */
  #about [data-step="education"]{grid-column:1 / -1 !important;grid-row:3 !important;gap:.75rem !important;justify-content:space-between}

  #about .ab-photo{inset:.5rem !important;border-radius:.8rem !important}

  /* Readable text sizes (fixed rem, independent of the short screen height) */
  #about .ab-head{font-size:1.6rem !important;line-height:1.1 !important}
  #about .ab-summary{font-size:.92rem !important;line-height:1.5 !important;margin-top:.5rem !important;max-width:none !important}
  #about .ab-small{font-size:.8rem !important;line-height:1.35 !important}
  #about .ab-loc{gap:.45rem !important}
  #about .ab-h3{font-size:1.1rem !important;line-height:1.15 !important}
  #about .ab-statnum{font-size:2.6rem !important}
  #about .ab-skills{margin-top:.6rem !important;gap:.4rem !important}
  #about .ab-chip{font-size:.74rem !important;padding:.12rem .6rem !important}
  #about .ab-school{font-size:1.35rem !important;line-height:1.15 !important}
  #about [data-step="education"] a{font-size:.72rem !important;padding:.25rem .75rem !important}
  #about .ab-langs{margin-top:.4rem !important}
  #about .ab-langs li{padding-top:.25rem !important;padding-bottom:.25rem !important}

  /* Current focus bar */
  #about .ab-focus{margin-top:.75rem !important;flex-direction:row !important;align-items:center !important;justify-content:space-between !important;gap:1rem !important;padding:.8rem 1.1rem !important}
  #about .ab-focus h3{font-size:1.15rem !important}
  #about .ab-focus p{font-size:.85rem !important;margin-top:.15rem !important}
  #about .ab-focus .btn{width:auto !important;padding:.55rem 1.1rem !important;font-size:.85rem !important;gap:.4rem !important}
}
`

/** Scroll-linked reveal: it runs from a card entering the bottom of the screen until it is this far up (fractions of the screen height). */
const REVEAL_END_AT = 0.62
const REVEAL_SPAN = 0.32
/** Seconds the reveal takes to catch up with the scroll position: it follows the scroll smoothly instead of stepping with it. */
const REVEAL_SMOOTH = 0.6

/**
 * About: bento layout whose entrance animation is linked to the scroll the first time the section is reached.
 * The cards reveal as you scroll to them (and follow smoothly, never in a sudden burst), and once everything has
 * played the section is a plain static one for the rest of the visit. A section you jump past with the navigation
 * bar is finished instantly, without being animated (see finishPassedTriggers in Navbar.tsx).
 */
export default function About() {
  const root = useRef<HTMLElement>(null)
  const playedRef = useRef(false) // once true, About is a plain static section for the rest of the visit

  useGSAP(() => {
    const rootEl = root.current
    if (!rootEl) return

    const all = (sel: string) => Array.from(rootEl.querySelectorAll<HTMLElement>(sel))
    const PARTS = '.ab-photo,.ab-word,.ab-line,.ab-chip,.ab-row,.ab-rule'
    const doneCards = new Set<HTMLElement>() // cards already revealed (survives breakpoint rebuilds)

    const setCounts = (scope: ParentNode, final: boolean) =>
      scope.querySelectorAll<HTMLElement>('[data-count]').forEach((n) => {
        n.textContent = final ? (n.dataset.count ?? '') : '0'
      })

    /** Puts one card (and its contents) into its normal, un-animated state */
    const showCard = (card: HTMLElement) => {
      gsap.set([card, ...Array.from(card.querySelectorAll<HTMLElement>(PARTS))], {
        clearProps: 'transform,opacity,scale,clipPath',
      })
      setCounts(card, true)
    }
    const showFinal = () => all('.ab-card').forEach(showCard)

    // Already played, or the user restored a scroll position below the section: never hide anything
    if (playedRef.current || window.scrollY > rootEl.offsetTop + rootEl.offsetHeight) {
      playedRef.current = true
      showFinal()
      return
    }

    /** Adds one card's tweens to a timeline: clean container lift, sharp text, smooth counters */
    const addCard = (tl: gsap.core.Timeline, card: HTMLElement, t: number) => {
      const within = (sel: string) => Array.from(card.querySelectorAll<HTMLElement>(sel))

      // Clean, single lift and fade on the card container itself - NO scale distorting text or glass
      tl.fromTo(
        card,
        { y: 26, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.46, ease: 'power2.out', force3D: true },
        t
      )

      // Photo unmask clipPath (if photo is present in card)
      const photos = within('.ab-photo')
      if (photos.length) {
        tl.fromTo(
          photos,
          { clipPath: 'inset(0% 0% 100% 0% round 16px)' },
          { clipPath: 'inset(0% 0% 0% 0% round 16px)', duration: 0.6, ease: 'power2.out' },
          t + 0.05
        )
      }

      // Title masked words (Intro card) - pure vertical slide inside mask, no competing container transform
      const words = within('.ab-word')
      if (words.length) {
        tl.fromTo(
          words,
          { yPercent: 85, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: 0.45, ease: 'power2.out', stagger: 0.035 },
          t + 0.06
        )
      }

      // Skill chips
      const chips = within('.ab-chip')
      if (chips.length) {
        tl.fromTo(
          chips,
          { scale: 0.75, opacity: 0 },
          { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(1.5)', stagger: 0.02 },
          t + 0.1
        )
      }

      // Language rows
      const rows = within('.ab-row')
      if (rows.length) {
        tl.fromTo(
          rows,
          { x: -16, opacity: 0 },
          { x: 0, opacity: 1, duration: 0.38, ease: 'power2.out', stagger: 0.04 },
          t + 0.08
        )
      }

      // Language dividers
      const rules = within('.ab-rule')
      if (rules.length) {
        tl.fromTo(
          rules,
          { scaleX: 0, transformOrigin: 'left center' },
          { scaleX: 1, duration: 0.4, ease: 'power2.out', stagger: 0.04 },
          t + 0.12
        )
      }

      // Number counters: smoothly ticks up from 0 with tabular numbers, zero lateral shake
      within('[data-count]').forEach((c) => {
        const o = { v: 0 }, end = Number(c.dataset.count)
        tl.to(
          o,
          {
            v: end,
            duration: 0.48,
            ease: 'power1.out',
            onUpdate: () => {
              c.textContent = String(Math.round(o.v))
            },
          },
          t + 0.02
        )
      })
    }

    const mm = gsap.matchMedia()

    const docTop = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY

    /**
     * Scroll range (in px) over which one card reveals. Normally from the card entering the bottom of the screen until it
     * is 62% of the way up. A card that already sits low on the screen when the section is reached (the one-screen desktop
     * bento) could never get that far up, so its range ends when the section top reaches the top of the screen: the
     * section is always fully revealed once you have arrived at it.
     */
    const revealRange = (triggerEl: HTMLElement) => {
      const vh = window.innerHeight
      const cardTop = docTop(triggerEl)
      const sectionTop = docTop(rootEl)
      let end = cardTop - vh * REVEAL_END_AT
      if (cardTop - sectionTop < vh * 0.9) end = Math.min(end, sectionTop)
      return { start: end - vh * REVEAL_SPAN, end }
    }

    const getSequence = () => {
      const cardIntro = rootEl.querySelector<HTMLElement>('[data-step="intro"]')
      const cardPortrait = rootEl.querySelector<HTMLElement>('[data-step="portrait"]')
      const cardStat4 = rootEl.querySelector<HTMLElement>('[data-step="stat-4"]')
      const cardStat6 = rootEl.querySelector<HTMLElement>('[data-step="stat-6"]')
      const cardSkills = rootEl.querySelector<HTMLElement>('[data-step="skills"]')
      const cardEdu = rootEl.querySelector<HTMLElement>('[data-step="education"]')
      const cardLang = rootEl.querySelector<HTMLElement>('[data-step="languages"]')
      const cardFocus = rootEl.querySelector<HTMLElement>('[data-step="focus"]')

      return [
        cardIntro,
        cardPortrait,
        cardStat4,
        cardStat6,
        cardSkills,
        cardEdu,
        cardLang,
        cardFocus,
      ].filter(Boolean) as HTMLElement[]
    }

    /* ── Smooth natural scroll reveal (matching phone view across all screens):
          Reveals cards in exact occurrence order. Outside landscape, Stat-6 immediately follows Stat-4.
          In phone landscape, Stat-6 sits in row 2 with Skills + Languages, so it reveals WITH them
          (its own position), never early with the row-1 stat. ── */
    const buildFlow = () => {
      if (playedRef.current) { showFinal(); return }
      const sequence = getSequence()
      const cardStat4 = rootEl.querySelector<HTMLElement>('[data-step="stat-4"]')
      const isPhoneLandscape = window.matchMedia(LANDSCAPE_QUERY).matches

      sequence.forEach((card) => {
        if (!doneCards.has(card)) setCounts(card, false)
      })

      // Immediate sequence timing: each step starts with zero lag; stat-6 immediately follows stat-4 (+60ms)
      const delays: Record<string, number> = {
        intro: 0,
        portrait: 0,
        'stat-4': 0,
        'stat-6': isPhoneLandscape ? 0 : 0.06,
        skills: 0,
        education: 0,
        languages: 0.05,
        focus: 0,
      }

      sequence.forEach((card) => {
        if (doneCards.has(card)) return
        const step = card.dataset.step ?? ''
        const isStat6 = step === 'stat-6'
        // Pair stat-6 with stat-4's scroll position (portrait / desktop only).
        // In phone landscape it uses its own position, so it animates together with Skills + Languages.
        const triggerEl = isStat6 && cardStat4 && !isPhoneLandscape ? cardStat4 : card

        const tl: gsap.core.Timeline = gsap.timeline({
          defaults: { ease: 'power2.out' },
          scrollTrigger: {
            trigger: triggerEl,
            start: () => revealRange(triggerEl).start,
            end: () => revealRange(triggerEl).end,
            scrub: REVEAL_SMOOTH,
          },
          onComplete: () => {
            // Fully revealed: stop following the scroll, so the card stays as it is when you scroll back up
            gsap.killTweensOf(tl) // the scrub's catch-up tween, so nothing pulls the finished card back
            tl.scrollTrigger?.kill(false, true) // (revert = false, allowAnimation = true): keep the finished animation as it is
            doneCards.add(card)
            if (doneCards.size === sequence.length) {
              playedRef.current = true
            }
          },
        })

        const delay = delays[step] ?? 0
        addCard(tl, card, delay)
      })
    }

    mm.add('(prefers-reduced-motion: no-preference)', buildFlow)
    mm.add('(prefers-reduced-motion: reduce)', showFinal)

    return () => mm.revert()
  }, { scope: root })

  const goLearning = (e: React.MouseEvent) => {
    e.preventDefault()
    glideTo('work')
  }

  return (
    <section id="about" ref={root} className="relative flex min-h-svh flex-col justify-center pb-16 pt-24 lg:pb-10">
      <style>{LANDSCAPE_CSS}</style>
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 md:px-12 lg:px-24">
        {/* Mobile: 2-col flow · Tablet: portrait beside stats · Desktop (tall): 3-col, 6-row one-screen bento · Desktop (short): same bento at natural height */}
        <div className="about-grid">

          {/* Intro */}
          <div data-step="intro" data-cursor-hide className={`${CARD} col-span-2 flex flex-col justify-between gap-5 lg:col-span-1 lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:gap-0`}>
            <div>
              <h2 className="ab-head text-[clamp(1.9rem,5.2svh,3.1rem)]"><Words text="A bit about me" /></h2>
              <p className="ab-line ab-summary mt-[clamp(0.5rem,1.6svh,1rem)] max-w-[44ch] text-[clamp(0.95rem,2.3svh,1.1rem)] leading-relaxed text-mist">{about.summary}</p>
            </div>
            <p className={`ab-line ab-loc flex items-center gap-2 text-mist ${SMALL}`}>
              <span aria-hidden="true" className="size-2 rounded-full bg-neon shadow-[0_0_10px_rgb(61_139_255)]" />{about.location}
            </p>
          </div>

          {/* Portrait */}
          <GlassCard data-step="portrait" data-cursor-hide tilt className="ab-card relative col-span-2 aspect-[5/4] min-h-0 w-full min-w-0 overflow-hidden md:col-span-1 md:row-span-2 md:aspect-auto md:min-h-[21rem] lg:col-start-2 lg:row-span-4 lg:row-start-1 lg:min-h-0">
            <div className="ab-photo absolute inset-2.5 overflow-hidden rounded-[1.1rem] bg-black/20 sm:inset-3">
              <img
                src={resume.aboutPhoto}
                alt={`Portrait of ${resume.name}`}
                decoding="async"
                loading="lazy"
                className="h-full w-full object-cover object-top"
              />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 mix-blend-screen" style={{ background: 'var(--glow-tl)' }} />
            </div>
          </GlassCard>

          {/* Stat 1: 4+ years serving the public at a CSC e-Governance centre */}
          <div
            data-step="stat-4"
            data-cursor-hide
            className={`${CARD} col-span-1 flex min-h-[8.5rem] flex-col justify-between gap-3 md:col-start-2 lg:min-h-0 lg:gap-0 lg:col-start-3 lg:row-span-2 lg:row-start-1`}
          >
            <p aria-label={`${about.stats[0].value}${about.stats[0].suffix}`} className="ab-statnum font-display tabular-nums text-[clamp(2.5rem,7svh,5rem)] font-bold leading-none tracking-tight">
              <span aria-hidden="true" data-count={about.stats[0].value}>{about.stats[0].value}</span><span aria-hidden="true">{about.stats[0].suffix}</span>
            </p>
            <p className={`ab-line text-mist ${SMALL}`}>{about.stats[0].label}</p>
          </div>

          {/* Stat 2: 6 certifications and job simulations completed (comes immediately after 4+ years CSC) */}
          <a
            data-step="stat-6"
            data-cursor-hide
            href="#work"
            data-cursor
            onClick={(e) => {
              e.preventDefault()
              glideTo('work')
            }}
            aria-label={`View courses and simulations: ${about.stats[1].value}${about.stats[1].suffix} ${about.stats[1].label}`}
            className={`${CARD} group/stat relative col-span-1 flex min-h-[8.5rem] flex-col justify-between gap-3 text-left transition-[border-color,background-color] duration-200 hover:border-white/30 hover:bg-white/[0.08] cursor-pointer md:col-start-2 lg:min-h-0 lg:gap-0 lg:col-start-3 lg:row-span-2 lg:row-start-3`}
          >
            <div className="flex items-start justify-between">
              <p aria-label={`${about.stats[1].value}${about.stats[1].suffix}`} className="ab-statnum font-display tabular-nums text-[clamp(2.5rem,7svh,5rem)] font-bold leading-none tracking-tight">
                <span aria-hidden="true" data-count={about.stats[1].value}>{about.stats[1].value}</span><span aria-hidden="true">{about.stats[1].suffix}</span>
              </p>
              <span
                aria-hidden="true"
                className="flex size-7 items-center justify-center rounded-full border border-white/10 bg-white/5 text-mist transition-all duration-300 group-hover/stat:border-white/30 group-hover/stat:bg-white/15 group-hover/stat:text-white group-hover/stat:translate-x-0.5 group-hover/stat:-translate-y-0.5"
              >
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 17L17 7M17 7H7M17 7V17" />
                </svg>
              </span>
            </div>
            <p className={`ab-line text-mist ${SMALL}`}>{about.stats[1].label}</p>
          </a>

          {/* Skills */}
          <div
            id="skills"
            data-step="skills"
            data-skills-section
            data-cursor-hide
            className={`${CARD} col-span-2 flex flex-col lg:col-span-1 lg:col-start-1 lg:row-span-3 lg:row-start-4`}
          >
            <h3 className="ab-line ab-h3 font-display text-[clamp(1.1rem,2.6svh,1.4rem)]">What I work with</h3>
            <ul className="ab-skills mt-[clamp(0.6rem,1.8svh,1rem)] flex flex-wrap content-start gap-1.5 sm:gap-2">
              {resume.skills.map((s) => (
                <li key={s} className="ab-chip rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-0.5 text-[clamp(0.75rem,1.6svh,0.875rem)] transition-colors duration-300 hover:bg-white/[0.14]">{s}</li>
              ))}
            </ul>
          </div>

          {/* Education */}
          <div data-step="education" className={`${CARD} col-span-2 flex flex-col justify-between gap-4 sm:col-span-1 lg:col-start-2 lg:row-span-2 lg:row-start-5 lg:gap-0`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="ab-line ab-h3 font-display text-[clamp(1.1rem,2.6svh,1.4rem)]">Education</h3>
              <a
                href={about.education.website || 'https://sliet.ac.in/'}
                target="_blank"
                rel="noreferrer noopener"
                data-cursor
                aria-label={`Visit ${about.education.school} official website (opens in new window)`}
                className="ab-line group/edu inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[clamp(0.7rem,1.6svh,0.8rem)] font-medium text-frost backdrop-blur-md transition-all duration-300 hover:border-white/30 hover:bg-white/[0.16] hover:text-white"
              >
                <span>Official website</span>
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="transition-transform duration-300 group-hover/edu:translate-x-0.5 group-hover/edu:-translate-y-0.5">
                  <path d="M7 17L17 7M17 7H7M17 7V17" />
                </svg>
              </a>
            </div>
            <div>
              <p className="ab-line ab-school font-display text-[clamp(1.4rem,3.8svh,1.9rem)] font-bold leading-tight">{about.education.school}</p>
              <p className={`ab-line mt-1 text-mist ${SMALL}`}>{about.education.course}</p>
              <p className={`ab-line ${SMALL}`}>{about.education.period}</p>
            </div>
          </div>

          {/* Languages */}
          <div data-step="languages" data-cursor-hide className={`${CARD} col-span-2 flex flex-col gap-2 sm:col-span-1 lg:col-start-3 lg:row-span-2 lg:row-start-5 lg:gap-0`}>
            <h3 className="ab-line ab-h3 font-display text-[clamp(1.1rem,2.6svh,1.4rem)]">Languages</h3>
            <ul className="ab-langs mt-2 flex flex-1 flex-col justify-around">
              {about.languages.map((l, i) => (
                <li key={l.name} className={`ab-row relative flex items-baseline justify-between gap-3 py-1.5 lg:py-1 ${SMALL}`}>
                  <span>{l.name}</span><span className="text-right text-mist">{l.level}</span>
                  {i < about.languages.length - 1 && <span aria-hidden="true" className="ab-rule absolute inset-x-0 bottom-0 h-px bg-white/10" />}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Current focus */}
        <div data-step="focus" data-cursor-hide className="ab-card ab-focus glass mt-3 flex flex-col gap-4 p-5 sm:mt-4 sm:flex-row sm:items-center sm:justify-between lg:px-8 lg:py-[clamp(0.9rem,2.4svh,1.5rem)]">
          <div className="min-w-0">
            <h3 className="ab-line font-display text-[clamp(1.25rem,3.2svh,1.9rem)] leading-tight">{about.focus.title}</h3>
            <p className="ab-line mt-1 text-mist">{about.focus.line}</p>
          </div>
          <a href="#work" data-magnetic data-cursor-preserve onClick={goLearning} className="btn w-full shrink-0 justify-center sm:w-auto sm:self-auto">
            {about.focus.cta}
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
          </a>
        </div>
      </div>
    </section>
  )
}
