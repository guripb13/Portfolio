import { useSyncExternalStore } from 'react'

/**
 * How much of the site MORPHS (the big cards and headings of the section you leave fly and reshape into their counterparts
 * in the section you land on). The soft page dissolve itself is the same in every mode. Controlled by the Morph row of the
 * Options list.
 *   off   no element ever morphs: sections only dissolve softly
 *   same  (default) only clicking the nav button of the section you are ALREADY on morphs, in place
 *   on    every nav click morphs: in place, and between sections
 */
export type MorphMode = 'off' | 'same' | 'on'

export const MORPH_MODES: readonly MorphMode[] = ['off', 'same', 'on']
export const MORPH_DEFAULT: MorphMode = 'same'

const STORAGE_KEY = 'portfolio.morph'

const isMode = (v: unknown): v is MorphMode => v === 'off' || v === 'same' || v === 'on'

const load = (): MorphMode => {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY)
    if (isMode(v)) return v
  } catch {
    /* storage is blocked (private mode, strict settings): use the default */
  }
  return MORPH_DEFAULT
}

let mode: MorphMode = typeof window === 'undefined' ? MORPH_DEFAULT : load()

/* Between sections the paired cards and headings lose their view-transition-name unless the mode is "on", so the browser has
   nothing to pair and only the soft dissolve remains. The Navbar adds `morph-allow` for a same-section click in "same" mode,
   which keeps the names. Done in CSS so the navigation code stays small. */
const apply = () => {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('morph-off', mode !== 'on')
  if (!document.getElementById('morph-off-style')) {
    const style = document.createElement('style')
    style.id = 'morph-off-style'
    style.textContent =
      'html.morph-off:not(.morph-allow) [style*="view-transition-name: morph-"] { view-transition-name: none !important; }'
    document.head.appendChild(style)
  }
}
apply()
const listeners = new Set<() => void>()

export const getMorphMode = () => mode

export const setMorphMode = (next: MorphMode) => {
  if (next === mode) return
  mode = next
  try {
    window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    /* ignore: the choice just lasts until the page is closed */
  }
  apply()
  listeners.forEach((cb) => cb())
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const useMorphMode = () => useSyncExternalStore(subscribe, getMorphMode, () => MORPH_DEFAULT)
