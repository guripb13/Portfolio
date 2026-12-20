import { useEffect, useRef, type HTMLAttributes } from 'react'
import { gsap } from '../lib/gsap'
import { shouldReduceMotion } from '../lib/motion'

const SLACK = 10 // px

interface Props extends HTMLAttributes<HTMLDivElement> {
  /** Adds a gentle 3D tilt that follows the pointer. */
  tilt?: boolean
  /** Slower, softer tilt (no springy bounce when the pointer leaves). */
  smooth?: boolean
}

/**
 * Advanced glass surface. The pointer-following sheen (CSS ::before) reads --gx / --gy,
 * which this component updates on pointermove.
 */
export default function GlassCard({ tilt = false, smooth = false, className = '', children, onPointerMove, onPointerLeave, onPointerEnter, ...rest }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const docMove = useRef<((e: PointerEvent) => void) | null>(null)

  /* The card's rect WITHOUT its tilt. A tilted card's own bounding box (and the area that receives pointer events) shifts
     and shrinks, so at a corner the tilt pushed the card out from under the cursor, the card then un-tilted, came back under
     the cursor, tilted again ... a loop. The tilt rotates around the centre, which stays put, so the untilted box is the
     centre plus / minus half of the layout size (offsetWidth / offsetHeight ignore transforms). */
  const flatRect = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const w = el.offsetWidth
    const h = el.offsetHeight
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    return { left: cx - w / 2, top: cy - h / 2, width: w, height: h }
  }

  const settle = () => {
    if (docMove.current) {
      document.removeEventListener('pointermove', docMove.current)
      docMove.current = null
    }
    if (tilt && ref.current) {
      gsap.to(ref.current, {
        rotationX: 0,
        rotationY: 0,
        duration: smooth ? 1.5 : 0.9,
        ease: smooth ? 'power3.out' : 'elastic.out(1,0.5)',
        overwrite: 'auto',
      })
    }
  }

  const apply = (clientX: number, clientY: number, pointerType: string) => {
    const el = ref.current
    if (!el) return false
    const r = flatRect(el)
    const x = (clientX - r.left) / r.width
    const y = (clientY - r.top) / r.height
    // A few px of slack: the projected centre of a tilted card drifts slightly, and a sharp edge would flip-flop
    if (clientX < r.left - SLACK || clientX > r.left + r.width + SLACK || clientY < r.top - SLACK || clientY > r.top + r.height + SLACK) return false
    const cl = (n: number) => Math.min(1, Math.max(0, n))
    el.style.setProperty('--gx', `${cl(x) * 100}%`)
    el.style.setProperty('--gy', `${cl(y) * 100}%`)
    if (tilt && pointerType === 'mouse' && !shouldReduceMotion()) {
      gsap.to(el, {
        rotationY: (cl(x) - 0.5) * 14,
        rotationX: -(cl(y) - 0.5) * 14,
        transformPerspective: 900,
        duration: smooth ? 1.2 : 0.5,
        ease: smooth ? 'power2.out' : 'power3.out',
        overwrite: 'auto',
      })
    }
    return true
  }

  const enter = (e: React.PointerEvent<HTMLDivElement>) => {
    // From here on the pointer is followed on the document, so the tilted card can never lose it at a corner
    if (tilt && e.pointerType === 'mouse' && !docMove.current) {
      const fn = (ev: PointerEvent) => {
        if (!apply(ev.clientX, ev.clientY, ev.pointerType)) settle()
      }
      docMove.current = fn
      document.addEventListener('pointermove', fn, { passive: true })
    }
    onPointerEnter?.(e)
  }
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    apply(e.clientX, e.clientY, e.pointerType)
    onPointerMove?.(e)
  }
  const leave = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current
    if (tilt && el && docMove.current) {
      // Still inside the untilted card (the tilt only moved the card away from the pointer): not a real leave
      const r = flatRect(el)
      if (e.clientX >= r.left - SLACK && e.clientX <= r.left + r.width + SLACK && e.clientY >= r.top - SLACK && e.clientY <= r.top + r.height + SLACK) return
    }
    settle()
    onPointerLeave?.(e)
  }

  useEffect(
    () => () => {
      if (docMove.current) document.removeEventListener('pointermove', docMove.current)
    },
    [],
  )

  return (
    <div ref={ref} className={`glass ${className}`} onPointerEnter={enter} onPointerMove={move} onPointerLeave={leave} {...rest}>
      {children}
    </div>
  )
}
