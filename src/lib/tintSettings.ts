import { useSyncExternalStore } from 'react'

/**
 * TINT: how much colour sits behind the site's glass (buttons, the nav bar, boxes, panels). Controlled by the Tint row of the
 * Options list (components/TintSettings.tsx).
 *
 *    0   fully clear: no fill at all, only the blur, the rim and the label are left
 *   20   the site's original clear look (TINT_BASE, the pivot of the whole scale)
 *  100   fully solid: a dense dark surface in the dark theme, a dense light surface in the light theme
 *
 * The DEFAULT depends on the device: 20 on desktop and tablet, 90 on phones (under 768px, same breakpoint as the rest of the
 * site). Until the person moves the slider nothing is saved and the default follows the screen (rotate, resize). Once they
 * choose a value it is saved and wins everywhere; Reset forgets it and goes back to the device's default.
 *
 * The value is turned into four CSS variables on <html>, and tint.css does the rest in both themes:
 *   --tint          the raw number, 0 to 100
 *   --tint-lo       how much of the original look is kept         (0% at tint 0, 100% from tint 20 up)
 *   --tint-hi       how far the fill has moved to the solid look  (0% up to tint 20, 100% at tint 100)
 *   --tint-hi-inv   100% minus --tint-hi (written out, so the CSS needs no maths)
 */
const STORAGE_KEY = 'portfolio.tint'
const PHONE_QUERY = '(max-width: 767px)'

export const TINT_MIN = 0
export const TINT_MAX = 100
/** The pivot of the scale: the look the site had before the Tint button existed */
export const TINT_BASE = 20
const TINT_DEFAULT_DESKTOP = 20
const TINT_DEFAULT_PHONE = 90

/** The default for the screen the person is on right now */
export const getTintDefault = (): number =>
  typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches ? TINT_DEFAULT_PHONE : TINT_DEFAULT_DESKTOP

const clampTint = (n: number): number => Math.min(TINT_MAX, Math.max(TINT_MIN, Math.round(n)))

/** A saved value, or null when there is none (or it is not a number) */
const parse = (raw: string | null): number | null => {
  if (raw === null) return null
  const n = Number(raw)
  return Number.isFinite(n) ? clampTint(n) : null
}

const load = (): number | null => {
  try {
    return parse(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return null /* storage is blocked (private mode, strict settings): use the default */
  }
}

/* null = the person never chose: follow the device's default */
let saved: number | null = typeof window === 'undefined' ? null : load()
const listeners = new Set<() => void>()

const current = (): number => saved ?? getTintDefault()

const round = (n: number) => Math.round(n * 1000) / 1000

const apply = () => {
  if (typeof document === 'undefined') return
  const tint = current()
  const lo = round((Math.min(tint, TINT_BASE) / TINT_BASE) * 100)
  const hi = round((Math.max(tint - TINT_BASE, 0) / (TINT_MAX - TINT_BASE)) * 100)
  const style = document.documentElement.style
  style.setProperty('--tint', String(tint))
  style.setProperty('--tint-lo', `${lo}%`)
  style.setProperty('--tint-hi', `${hi}%`)
  style.setProperty('--tint-hi-inv', `${round(100 - hi)}%`)
}
/* Runs as soon as this file is loaded (main.tsx imports it), so the right tint is on the very first paint */
apply()

const emit = () => listeners.forEach((cb) => cb())
const refresh = () => {
  apply()
  emit()
}

export const getTint = () => current()

export const setTint = (next: number) => {
  const value = clampTint(next)
  if (value === saved) return
  saved = value
  try {
    window.localStorage.setItem(STORAGE_KEY, String(value))
  } catch {
    /* ignore: the choice just lasts until the page is closed */
  }
  refresh()
}

/** Forget the saved choice: back to the default of the device (90 on a phone, 20 elsewhere) */
export const resetTint = () => {
  if (saved === null) return
  saved = null
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
  refresh()
}

if (typeof window !== 'undefined') {
  /* Another tab changed it: follow along */
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return
    const value = parse(e.newValue)
    if (value === saved) return
    saved = value
    refresh()
  })
  /* No saved choice and the screen crossed the phone breakpoint (rotated, resized): the default changes with it */
  window.matchMedia(PHONE_QUERY).addEventListener('change', () => {
    if (saved === null) refresh()
  })
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const useTint = () => useSyncExternalStore(subscribe, getTint, () => TINT_DEFAULT_DESKTOP)
