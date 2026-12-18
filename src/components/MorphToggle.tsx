import { toggleMorph, useMorphEnabled } from '../lib/morphSettings'

/**
 * A row of the top-left Options list, next to Animations and Cursor. On: jumping between sections morphs the big cards and
 * headings into their counterparts. Off: only the soft page dissolve, with no element morphing.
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
      className={`hero-fade btn btn-ghost pointer-events-auto backdrop-blur-md items-center gap-2 border border-white/15 hover:border-white/30 ${className}`}
    >
      <span className="relative flex items-center justify-center size-4" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`size-3.5 transition-colors duration-300 ${on ? 'text-neon-soft' : 'text-mist'}`}
        >
          <rect x="3" y="4" width="9" height="9" rx="2.5" />
          <rect x="12" y="11" width="9" height="9" rx="2.5" strokeDasharray={on ? undefined : '2.2 2.6'} opacity={on ? 1 : 0.6} />
        </svg>
      </span>
      <span className="font-medium tracking-wide">{on ? 'Morph: On' : 'Morph: Off'}</span>
    </button>
  )
}
