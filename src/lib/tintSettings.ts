import { useSyncExternalStore } from 'react'

/**
 * TINT: how much colour sits behind the site's glass (buttons, the nav bar, boxes, panels). Controlled by the Tint row of the
 * Options list (components/TintSettings.tsx).
 *
 *    0   fully clear: no fill at all, only the blur, the rim and the label are left
 *   20   the default look (exactly what the site looked like before the Tint button existed)
 *  100   fully solid: a dense dark surface in the dark theme, a dense light surface in the light theme
 *
 * The value is turned into four CSS variables on <html>, and tint.css does the rest in both themes:
 *   --tint          the raw number, 0 to 100
 *   --tint-lo       how much of the default look is kept          (0% at tint 0, 100% from tint 20 up)
 *   --tint-hi       how far the fill has moved to the solid look  (0% up to tint 20, 100% at tint 100)
 *   --tint-hi-inv   100% minus --tint-hi (written out, so the CSS needs no maths)
 */
const STORAGE_KEY = 'portfolio.tint'

export const TINT_MIN = 0
export const TINT_MAX = 100
export const TINT_DEFAULT = 20

const clampTint = (n: number): number => {
  if (!Number.isFinite(n)) return TINT_DEFAULT
  return Math.min(TINT_MAX, Math.max(TINT_MIN, Math.round(n)))
}

const parse = (raw: string | null): number => (raw === null ? TINT_DEFAULT : clampTint(Number(raw)))

const load = (): number => {
  try {
    return parse(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return TINT_DEFAULT /* storage is blocked (private mode, strict settings): use the default */
  }
}

let tint = typeof window === 'undefined' ? TINT_DEFAULT : load()
const listeners = new Set<() => void>()

const round = (n: number) => Math.round(n * 1000) / 1000

const apply = () => {
  if (typeof document === 'undefined') return
  const lo = round((Math.min(tint, TINT_DEFAULT) / TINT_DEFAULT) * 100)
  const hi = round((Math.max(tint - TINT_DEFAULT, 0) / (TINT_MAX - TINT_DEFAULT)) * 100)
  const style = document.documentElement.style
  style.setProperty('--tint', String(tint))
  style.setProperty('--tint-lo', `${lo}%`)
  style.setProperty('--tint-hi', `${hi}%`)
  style.setProperty('--tint-hi-inv', `${round(100 - hi)}%`)
}
/* Runs as soon as this file is loaded (main.tsx imports it), so a saved tint is on the very first paint */
apply()

const emit = () => listeners.forEach((cb) => cb())

export const getTint = () => tint

export const setTint = (next: number) => {
  const value = clampTint(next)
  if (value === tint) return
  tint = value
  try {
    window.localStorage.setItem(STORAGE_KEY, String(value))
  } catch {
    /* ignore: the choice just lasts until the page is closed */
  }
  apply()
  emit()
}

export const resetTint = () => setTint(TINT_DEFAULT)

/* Another tab changed it: follow along */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return
    const value = parse(e.newValue)
    if (value === tint) return
    tint = value
    apply()
    emit()
  })
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const useTint = () => useSyncExternalStore(subscribe, getTint, () => TINT_DEFAULT)
