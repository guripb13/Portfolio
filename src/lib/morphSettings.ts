import { useSyncExternalStore } from 'react'

/**
 * Whether a jump between sections MORPHS its elements (the big cards and headings of the section you leave fly and reshape
 * into their counterparts in the section you land on), or only dissolves the whole page softly with no element morphing.
 * The page dissolve itself is the same in both cases. Controlled by the Morph button next to the Cursor button.
 */
const STORAGE_KEY = 'portfolio.morph'

const load = (): boolean => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true /* storage is blocked (private mode, strict settings): use the default */
  }
}

let enabled = typeof window === 'undefined' ? true : load()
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
  listeners.forEach((cb) => cb())
}

export const toggleMorph = () => setMorphEnabled(!enabled)

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const useMorphEnabled = () => useSyncExternalStore(subscribe, getMorphEnabled, () => true)
