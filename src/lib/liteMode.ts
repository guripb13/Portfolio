import { useSyncExternalStore } from 'react'

/* Phones start with Animations OFF (the lighter experience); desktops and tablets start ON. The button still toggles it. */
let lite = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
if (lite && typeof document !== 'undefined') document.documentElement.classList.add('lite-mode')
const listeners = new Set<() => void>()

export const getLite = () => lite

export const toggleLite = () => {
  lite = !lite
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('lite-mode', lite)
  }
  listeners.forEach((cb) => cb())
}

export const setLite = (value: boolean) => {
  if (lite === value) return
  lite = value
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('lite-mode', lite)
  }
  listeners.forEach((cb) => cb())
}

export const subscribeLite = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const useLiteMode = () => {
  return useSyncExternalStore(subscribeLite, getLite, () => false)
}
