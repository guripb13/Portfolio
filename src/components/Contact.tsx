import { useEffect, useRef, useState } from 'react'
import { resume } from '../data/resume'
import { copyText } from '../lib/clipboard'
import GlassCard from './GlassCard'

export default function Contact() {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<number | undefined>(undefined)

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
      className="relative flex min-h-svh scroll-mt-[-6rem] flex-col justify-center px-6 pb-[clamp(0.75rem,2svh,1.5rem)] pt-[clamp(4.5rem,9svh,6rem)] md:px-12 lg:mx-auto lg:w-full lg:max-w-7xl lg:px-24 lg:pb-[clamp(1rem,2.55svh,2.5rem)] [--nav-gap:8rem] lg:pt-[var(--nav-gap)]"
    >
      <GlassCard
        className="mx-auto w-full max-w-5xl px-6 py-[clamp(1.5rem,6svh,6rem)] text-center md:px-[clamp(2rem,5vw,4rem)] lg:py-[clamp(2rem,7.65svh,8rem)]"
        data-cursor
      >
        <h2 className="text-gradient mx-auto max-w-[16ch] text-[clamp(1.75rem,min(6.5vw,9svh),5.5rem)] lg:text-[clamp(2.5rem,min(6.5vw,11.05svh),8rem)]">Let's build something together</h2>
        <p className="mx-auto mt-[clamp(0.75rem,2.5svh,1.5rem)] max-w-[46ch] text-[clamp(0.9rem,2.4svh,1.125rem)] text-mist lg:mt-[clamp(1rem,2.98svh,2.5rem)] lg:text-[clamp(1rem,2.55svh,1.6rem)]">I'm open to freelance projects and full-time roles. Tell me what you're making and I'll reply within two working days.</p>
        <div className="email-copy-wrap relative z-10 mt-[clamp(1rem,4svh,2.5rem)] inline-flex max-w-full sm:max-w-full lg:mt-[clamp(1.25rem,4.67svh,3.5rem)]">
          <a href={`mailto:${resume.email}`} data-magnetic className="btn max-w-full !px-6 !py-[clamp(0.6rem,1.8svh,1rem)] text-center text-[clamp(0.875rem,2.2svh,1.125rem)] [overflow-wrap:anywhere] sm:!px-8 lg:!py-[clamp(0.75rem,2.04svh,1.5rem)] lg:text-[clamp(1rem,2.38svh,1.5rem)]">Email {resume.email}</a>
          <div className="email-copy-popover absolute bottom-[calc(100%+0.7rem)] left-1/2 z-20 w-max max-w-[calc(100vw-2rem)]">
            <button
              type="button"
              onClick={copyEmail}
              className="relative z-10 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-deep px-4 py-2.5 text-sm font-medium text-frost shadow-[0_8px_28px_rgba(0,0,0,0.4)] backdrop-blur-xl transition-colors hover:border-neon/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70"
              aria-label={copyStatus === 'copied' ? 'Email address copied' : 'Copy email address'}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0">
                {copyStatus === 'copied' ? (
                  <path d="m5 12.5 4.5 4.5L19 7" />
                ) : (
                  <>
                    <rect x="8" y="8" width="12" height="12" rx="2" />
                    <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
                  </>
                )}
              </svg>
              <span>{copyStatus === 'copied' ? 'Email copied' : copyStatus === 'failed' ? 'Could not copy' : 'Copy email'}</span>
            </button>
            <span aria-hidden="true" className="absolute left-1/2 top-[calc(100%-0.35rem)] size-3 -translate-x-1/2 rotate-45 border-b border-r border-white/15 bg-deep" />
          </div>
          <span className="sr-only" role="status" aria-live="polite">
            {copyStatus === 'copied' ? 'Email address copied to clipboard' : copyStatus === 'failed' ? 'Could not copy the email address' : ''}
          </span>
        </div>
        <ul className="mt-[clamp(1rem,4svh,2.5rem)] flex flex-wrap justify-center gap-3 lg:mt-[clamp(1.25rem,4.67svh,3.5rem)]">
          {resume.socials.map((s) => (
            <li key={s.label}><a href={s.href} target="_blank" rel="noreferrer noopener" data-magnetic className="btn btn-ghost !px-5 !py-[clamp(0.4rem,1.3svh,0.625rem)] text-sm lg:!px-7 lg:!py-[clamp(0.5rem,1.53svh,1rem)] lg:text-[clamp(0.875rem,1.87svh,1.2rem)]">{s.label}</a></li>
          ))}
        </ul>
      </GlassCard>
      <footer className="mx-auto mt-[clamp(0.75rem,2.5svh,2.5rem)] w-full max-w-5xl text-center text-sm text-mist lg:mt-[clamp(1rem,2.55svh,2.5rem)]">Designed & built by <strong className="font-bold">Guriqbal Singh</strong></footer>
    </section>
  )
}