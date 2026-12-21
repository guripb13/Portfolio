import { useSyncExternalStore } from 'react'

/**
 * TINT: how much colour sits behind the site's glass (buttons, the nav bar, boxes, panels). Controlled by the Tint row of the
 * Options list (components/TintSettings.tsx).
 *
 *    0   fully clear: no fill at all, only the blur, the rim and the label are left
 *   20   the site's original clear look (TINT_BASE, the pivot of the whole scale)
 *  100   fully solid: a dense dark surface in the dark theme, a dense light surface in the light theme
 *
 * The DEFAULT depends on the device: 80 on desktop and tablet, 90 on phones (under 768px, same breakpoint as the rest of the
 * site). Until the person moves the slider nothing is saved and the default follows the screen (rotate, resize). Once they
 * choose a value it is saved and wins everywhere; Reset forgets it and goes back to the device's default.
 *
 * PREVIEW, THEN APPLY: while the Tint panel is open, the slider only previews. The four variables below are written on the
 * Theme | Options button, the Options list and the open settings panels (PREVIEW_SCOPE), NOT on <html>, so the browser
 * restyles a handful of elements per slider step instead of the whole page. When the panel closes, commitTintPreview()
 * saves the value and writes it on <html>, and the whole site follows at once.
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
const TINT_DEFAULT_DESKTOP = 80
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

/** Write the four variables for one tint value on a style object (<html> or a preview element) */
const writeVars = (style: CSSStyleDeclaration, tint: number) => {
  const lo = round((Math.min(tint, TINT_BASE) / TINT_BASE) * 100)
  const hi = round((Math.max(tint - TINT_BASE, 0) / (TINT_MAX - TINT_BASE)) * 100)
  style.setProperty('--tint', String(tint))
  style.setProperty('--tint-lo', `${lo}%`)
  style.setProperty('--tint-hi', `${hi}%`)
  style.setProperty('--tint-hi-inv', `${round(100 - hi)}%`)
}
const VARS = ['--tint', '--tint-lo', '--tint-hi', '--tint-hi-inv']

const apply = () => {
  if (typeof document === 'undefined') return
  writeVars(document.documentElement.style, current())
}
/* Runs as soon as this file is loaded (main.tsx imports it), so the right tint is on the very first paint */
apply()

const emit = () => listeners.forEach((cb) => cb())
const refresh = () => {
  apply()
  emit()
}

/* ───────── Preview (panel open) ───────── */
/** Where the preview shows: the Theme | Options button with its list, and the settings panels that belong to the list.
 *  tint.css re-derives the glass tokens on exactly these selectors, keep the two lists the same. */
const PREVIEW_SCOPE = '.hcx-root, .cs-panel, .tn-panel, .mo-panel'

let preview: number | null = null // the value being tried while the panel is open (null = not previewing)
let previewIsReset = false // the person pressed Reset while previewing: closing forgets the saved choice
let previewFrame = 0

const scopeElements = () => document.querySelectorAll<HTMLElement>(PREVIEW_SCOPE)

const flushPreview = () => {
  previewFrame = 0
  if (preview === null) return
  const value = preview
  scopeElements().forEach((el) => writeVars(el.style, value))
}

const clearPreviewVars = () => {
  scopeElements().forEach((el) => VARS.forEach((v) => el.style.removeProperty(v)))
}

/** Try a value. Only the preview scope is restyled, at most once per frame, and nothing is saved yet. */
export const previewTint = (next: number, isReset = false) => {
  const value = clampTint(next)
  if (value === preview && isReset === previewIsReset) return
  preview = value
  previewIsReset = isReset
  emit() // the label and the knob follow at once
  if (!previewFrame) previewFrame = requestAnimationFrame(flushPreview)
}

/** The panel closed: save what was tried and let the whole site follow. Does nothing when nothing was tried. */
export const commitTintPreview = () => {
  if (preview === null) return
  if (previewFrame) {
    cancelAnimationFrame(previewFrame)
    previewFrame = 0
  }
  const value = preview
  const reset = previewIsReset
  preview = null
  previewIsReset = false
  clearPreviewVars()
  if (reset) resetTint()
  else if (value !== current()) setTint(value)
  emit()
}

export const getTint = () => current()

/** What the controls show: the value being tried, or the saved one */
const getShownTint = () => preview ?? current()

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

/** Forget the saved choice: back to the default of the device (90 on a phone, 80 elsewhere) */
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

export const useTint = () => useSyncExternalStore(subscribe, getShownTint, () => TINT_DEFAULT_DESKTOP)
