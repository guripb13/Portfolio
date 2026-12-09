import Flip from 'gsap/Flip'
import { gsap } from './gsap'

gsap.registerPlugin(Flip)

export const FLIP_DURATION = 0.65
export const FLIP_EASE = 'power2.inOut'

export type CertificateFlipState = ReturnType<typeof Flip.getState>

export { Flip }
