import { useSyncExternalStore } from 'react'

/**
 * Whether a jump between sections MORPHS its elements (the big cards and headings of the section you leave fly and reshape
 * into their counterparts in the section you land on), or only dissolves the whole page softly with no element morphing.
 * The page dissolve itself is the same in both cases. Controlled by the Morph button next to the Cursor button.
 */
const STORAGE_KEY = 'portfolio.morph'

const load = (): boolean => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'on'
  } catch {
    return false /* storage is blocked (private mode, strict settings): use the default (off) */
  }
}

let enabled = typeof window === 'undefined' ? false : load()

/* Morph off: the paired cards and headings lose their view-transition-name, so the browser has nothing to pair and only
   the soft dissolve of the whole page remains. Done in CSS so the navigation code needs no change. */
const apply = () => {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('morph-off', !enabled)
  if (!document.getElementById('morph-off-style')) {
    const style = document.createElement('style')
    style.id = 'morph-off-style'
    style.textContent = 'html.morph-off [style*="view-transition-name: morph-"] { view-transition-name: none !important; }'
    document.head.appendChild(style)
  }
}
apply()
const listeners = new Set<() => void>()

export const getMorphEnabled = () => enabled

export const setMorphEnabled = (next: boolean) => {
  if (next === enabled) return
  enabled = next
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off')
  } catch {
    /* ignore: the choice just lasts until the page is closed */
  }
  apply()
  listeners.forEach((cb) => cb())
}

export const toggleMorph = () => setMorphEnabled(!enabled)

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const useMorphEnabled = () => useSyncExternalStore(subscribe, getMorphEnabled, () => false)
