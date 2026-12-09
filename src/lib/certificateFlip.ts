import Flip from 'gsap/Flip'
import { gsap } from './gsap'

gsap.registerPlugin(Flip)

export const FLIP_DURATION = 0.65
export const FLIP_EASE = 'power2.inOut'

export type CertificateFlipState = ReturnType<typeof Flip.getState>

interface CertificateFlipOptions {
  direction?: 'from' | 'to'
  absolute?: boolean
  zIndex?: number
  onComplete?: () => void
}

function logFlipRect(target: HTMLElement) {
  if (import.meta.env.DEV) console.log('flip rect', target.getBoundingClientRect())
}

function hasUsableRect(target: HTMLElement) {
  const rect = target.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) return true
  console.error('Certificate Flip target has no measurable size', target, rect)
  return false
}

export function captureCertificateFlipState(target: HTMLElement): CertificateFlipState | null {
  logFlipRect(target)
  if (!hasUsableRect(target)) return null
  return Flip.getState(target)
}

export function runCertificateFlip(
  state: CertificateFlipState,
  target: HTMLElement,
  { direction = 'from', absolute = false, zIndex, onComplete }: CertificateFlipOptions = {},
) {
  logFlipRect(target)
  if (!hasUsableRect(target)) return null

  const vars = {
    targets: target,
    duration: FLIP_DURATION,
    ease: FLIP_EASE,
    absolute,
    scale: true,
    ...(zIndex === undefined ? {} : { zIndex }),
    onComplete: () => {
      gsap.set(target, { clearProps: 'all' })
      if (import.meta.env.DEV) {
        const computed = window.getComputedStyle(target)
        const rect = target.getBoundingClientRect()
        console.log('[certificate Flip reset]', {
          rect,
          opacity: computed.opacity,
          display: computed.display,
          visibility: computed.visibility,
        })
      }
      onComplete?.()
    },
  }

  return direction === 'to' ? Flip.to(state, vars) : Flip.from(state, vars)
}

export { Flip }
