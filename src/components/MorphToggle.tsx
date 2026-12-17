import { toggleMorph, useMorphEnabled } from '../lib/morphSettings'

/**
 * Sits right next to the Cursor button. On: jumping between sections morphs the big cards and headings into their
 * counterparts. Off: only the soft page dissolve, with no element morphing.
 */
export default function MorphToggle({ className = '' }: { className?: string }) {
  const on = useMorphEnabled()

  return (
    <button
      type="button"
      data-cursor-hide
      aria-label={`Section morph ${on ? 'on' : 'off'}`}
      aria-pressed={on}
      title={on ? 'Morph on: cards and headings morph between sections' : 'Morph off: sections only dissolve'}
      onClick={toggleMorph}
      className={`btn btn-ghost pointer-events-auto items-center gap-2 border border-white/15 px-3 py-2 text-xs font-medium backdrop-blur-md transition-colors hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70 ${className}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
        <rect x="3" y="4" width="9" height="9" rx="2.5" />
        <rect x="12" y="11" width="9" height="9" rx="2.5" strokeDasharray={on ? undefined : '2.2 2.6'} opacity={on ? 1 : 0.6} />
      </svg>
      <span>Morph</span>
      <span
        aria-hidden="true"
        className={`rounded-full px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide transition-colors ${
          on ? 'bg-neon/10 text-neon' : 'bg-void/10 text-mist'
        }`}
      >
        {on ? 'On' : 'Off'}
      </span>
    </button>
  )
}
