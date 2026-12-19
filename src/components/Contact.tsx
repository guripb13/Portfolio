import { useEffect, useRef, useState } from 'react'
import { resume } from '../data/resume'
import { copyText } from '../lib/clipboard'
import { POPOVER_QUERY, useHoverIntent, useMediaQuery } from '../lib/hoverIntent'
import GlassCard from './GlassCard'
import '../email-copy.css'

type CopyStatus = 'idle' | 'copied' | 'failed'

const COPY_LABEL: Record<CopyStatus, string> = {
  idle: 'Copy email',
  copied: 'Email copied',
  failed: 'Could not copy',
}

const LINK_LABEL: Record<CopyStatus, string> = {
  idle: 'Copy link',
  copied: 'Link copied',
  failed: 'Could not copy',
}

/**
 * LinkedIn / GitHub. A mouse on a wide screen gets a "Copy link" pop-up UNDER the button (beside it would overlap the next
 * button), opened by pointer intent with a safe triangle, with an invisible wall between the two (see email-copy.css).
 * On touch and narrow screens nothing is added: the button just opens the link.
 */
function SocialLink({ label, href, popoverMode }: { label: string; href: string; popoverMode: boolean }) {
  const [status, setStatus] = useState<CopyStatus>('idle')
  const timer = useRef<number | undefined>(undefined)
  const linkRef = useRef<HTMLAnchorElement>(null)
  const copyRef = useRef<HTMLButtonElement>(null)
  const open = useHoverIntent({ trigger: linkRef, target: copyRef, enabled: popoverMode })

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copyLink = async () => {
    const copied = await copyText(href)
    setStatus(copied ? 'copied' : 'failed')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatus('idle'), 2200)
  }

  return (
    <li className="ec-host ec-social" data-open={open}>
      <a href={href} target="_blank" rel="noreferrer noopener" ref={linkRef} data-magnetic className="btn btn-ghost !px-5 !py-[clamp(0.4rem,1.3svh,0.625rem)] text-sm lg:!px-7 lg:!py-[clamp(0.5rem,1.53svh,1rem)] lg:text-[clamp(0.875rem,1.87svh,1.2rem)]">{label}</a>

      {popoverMode && (
        <>
          <button
            ref={copyRef}
            type="button"
            data-cursor
            data-state={status}
            onClick={copyLink}
            title={`Copy ${label} link`}
            aria-label={status === 'copied' ? `${label} link copied` : status === 'failed' ? `Could not copy the ${label} link` : `Copy ${label} link`}
            className="btn btn-ghost ec-copy"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              {status === 'copied' ? (
                <path d="m5 12.5 4.5 4.5L19 7" />
              ) : status === 'failed' ? (
                <path d="M12 6v8M12 18h.01" />
              ) : (
                <>
                  <rect x="8" y="8" width="12" height="12" rx="2" />
                  <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
                </>
              )}
            </svg>
            <span className="ec-copy-text">{LINK_LABEL[status]}</span>
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {status === 'copied' ? `${label} link copied to clipboard` : status === 'failed' ? `Could not copy the ${label} link` : ''}
          </span>
        </>
      )}
    </li>
  )
}

export default function Contact() {
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle')
  const timer = useRef<number | undefined>(undefined)
  const linkRef = useRef<HTMLAnchorElement>(null)
  const copyRef = useRef<HTMLButtonElement>(null)

  /* A mouse on a wide screen: the Copy button is a pop-up beside the Email button, opened by pointer intent with a safe
     triangle (lib/hoverIntent.ts). Everywhere else it is a plain button in the row, so nothing needs hovering. */
  const popoverMode = useMediaQuery(POPOVER_QUERY)
  const open = useHoverIntent({ trigger: linkRef, target: copyRef, enabled: popoverMode })

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copyEmail = async () => {
    const copied = await copyText(resume.email)
    setCopyStatus(copied ? 'copied' : 'failed')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopyStatus('idle'), 2200)
  }

  return (
    <section
      id="contact"
      className="relative flex min-h-svh scroll-mt-[-6rem] flex-col justify-center px-6 pb-[clamp(0.75rem,2svh,1.5rem)] max-md:pb-[calc(6rem+env(safe-area-inset-bottom,0px))] pt-[clamp(4.5rem,9svh,6rem)] md:px-12 lg:mx-auto lg:w-full lg:max-w-7xl lg:px-24 lg:pb-[clamp(1rem,2.55svh,2.5rem)] [--nav-gap:8rem] lg:pt-[var(--nav-gap)]"
    >
      <GlassCard
        className="mx-auto w-full max-w-5xl px-6 py-[clamp(1.5rem,6svh,6rem)] text-center md:px-[clamp(2rem,5vw,4rem)] lg:py-[clamp(2rem,7.65svh,8rem)]"
        data-cursor
      >
        <h2 className="text-gradient mx-auto max-w-[16ch] text-[clamp(1.75rem,min(6.5vw,9svh),5.5rem)] lg:text-[clamp(2.5rem,min(6.5vw,11.05svh),8rem)]">Let's build something together</h2>
        <p className="mx-auto mt-[clamp(0.75rem,2.5svh,1.5rem)] max-w-[46ch] text-[clamp(0.9rem,2.4svh,1.125rem)] text-mist lg:mt-[clamp(1rem,2.98svh,2.5rem)] lg:text-[clamp(1rem,2.55svh,1.6rem)]">I'm open to freelance projects and full-time roles. Tell me what you're making and I'll reply within two working days.</p>

        {/* One row: [ Email ] [ Copy ]. Phones: short label + the address under the row. A mouse on a wide screen: Copy opens to the right (see email-copy.css). */}
        <div
          className="ec-wrap ec-host relative z-10 mt-[clamp(1rem,4svh,2.5rem)] lg:mt-[clamp(1.25rem,4.67svh,3.5rem)]"
          data-open={open}
        >
          <div className="ec-row">
            <a
              ref={linkRef}
              href={`mailto:${resume.email}`}
              data-magnetic
              aria-label={`Email ${resume.email}`}
              className="btn ec-link max-w-full !px-5 !py-[clamp(0.6rem,1.8svh,1rem)] text-center text-[clamp(0.875rem,2.2svh,1.125rem)] [overflow-wrap:anywhere] sm:!px-8 lg:!py-[clamp(0.75rem,2.04svh,1.5rem)] lg:text-[clamp(1rem,2.38svh,1.5rem)]"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="m4 7.5 8 6 8-6" />
              </svg>
              <span className="ec-short" aria-hidden="true">Email me</span>
              <span className="ec-long" aria-hidden="true">Email {resume.email}</span>
            </a>

            <button
              ref={copyRef}
              type="button"
              data-cursor
              data-state={copyStatus}
              onClick={copyEmail}
              title="Copy email address"
              aria-label={copyStatus === 'copied' ? 'Email address copied' : copyStatus === 'failed' ? 'Could not copy the email address' : 'Copy email address'}
              className="btn btn-ghost ec-copy"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                {copyStatus === 'copied' ? (
                  <path d="m5 12.5 4.5 4.5L19 7" />
                ) : copyStatus === 'failed' ? (
                  <path d="M12 6v8M12 18h.01" />
                ) : (
                  <>
                    <rect x="8" y="8" width="12" height="12" rx="2" />
                    <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
                  </>
                )}
              </svg>
              <span className="ec-copy-text">{COPY_LABEL[copyStatus]}</span>
            </button>
          </div>

          {/* Phones: the address in small text; after a copy it says so. Hidden from 640px (the address is in the button). */}
          <p className="ec-note" data-state={copyStatus} aria-hidden="true">
            {copyStatus === 'copied' ? 'Email copied to clipboard' : copyStatus === 'failed' ? 'Could not copy. Please email me directly.' : resume.email}
          </p>

          <span className="sr-only" role="status" aria-live="polite">
            {copyStatus === 'copied' ? 'Email address copied to clipboard' : copyStatus === 'failed' ? 'Could not copy the email address' : ''}
          </span>
        </div>

        <ul className="mt-[clamp(1rem,4svh,2.5rem)] flex flex-wrap justify-center gap-3 lg:mt-[clamp(1.25rem,4.67svh,3.5rem)]">
          {resume.socials.map((s) => (
            <SocialLink key={s.label} label={s.label} href={s.href} popoverMode={popoverMode} />
          ))}
        </ul>
      </GlassCard>
      <footer className="mx-auto mt-[clamp(0.75rem,2.5svh,2.5rem)] w-full max-w-5xl text-center text-sm text-mist lg:mt-[clamp(1rem,2.55svh,2.5rem)]">Designed & built by <strong className="font-bold">Guriqbal Singh</strong></footer>
    </section>
  )
}
