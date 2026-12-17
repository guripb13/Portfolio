import { useLiteMode, toggleLite } from '../lib/liteMode'

interface AnimationsToggleProps {
  className?: string
  compact?: boolean
}

/**
 * Turns the site's decorative motion on or off: the ambient background glow, the nav's rainbow
 * glow, hover sweeps, the custom cursor and its magnetic pull, card tilt, and every entrance /
 * scroll-reveal animation. Off behaves like turning on "reduce motion" in an OS: the page still
 * works exactly the same, it just stops moving on its own and reacts to input instantly instead
 * of easing into it. See lib/liteMode.ts (the toggle's state) and lib/motion.ts (how components
 * read it).
 */
export default function AnimationsToggle({ className = '', compact = false }: AnimationsToggleProps) {
  const lite = useLiteMode()
  const animationsOn = !lite

  return (
    <button
      type="button"
      aria-label={`Turn animations ${animationsOn ? 'off' : 'on'}`}
      aria-pressed={animationsOn}
      data-magnetic
      data-cursor-hide
      onClick={toggleLite}
      className={`hero-fade btn btn-ghost pointer-events-auto backdrop-blur-md items-center gap-2 border border-white/15 hover:border-white/30 ${className}`}
    >
      <span className="relative flex items-center justify-center size-4" aria-hidden="true">
        {animationsOn ? (
          // Sparkles icon: animations are on
          <svg
            className="size-3.5 text-neon-soft transition-transform duration-300"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" fill="currentColor" fillOpacity="0.18" />
            <path d="M19 3.2l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5.5-1.5z" />
            <path d="M5 15.2l.45 1.35L6.8 17l-1.35.45L5 18.8l-.45-1.35L3.2 17l1.35-.45.45-1.35z" />
          </svg>
        ) : (
          // Sparkles icon crossed out: animations are off
          <svg
            className="size-3.5 text-mist transition-transform duration-300"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" opacity="0.5" />
            <line x1="4.5" y1="4.5" x2="19.5" y2="19.5" />
          </svg>
        )}
      </span>
      <span className="font-medium tracking-wide">
        {compact ? (animationsOn ? 'On' : 'Off') : (animationsOn ? 'Animations: On' : 'Animations: Off')}
      </span>
    </button>
  )
}
