import { useSyncExternalStore } from 'react'

/**
 * How the cursor's OUTER CIRCLE behaves (the centre dot is never affected).
 *
 *  optimized   the default. The circle melts into the dot over busy surfaces (cards, nav, ...) and uses the full liquid physics.
 *  max         the circle is never hidden. It stays on every section, with no exceptions.
 *  efficiency  the same hiding as optimized, but without the liquid physics: the ring just follows the pointer.
 */
export type CursorMode = 'optimized' | 'max' | 'efficiency'

export const CURSOR_MODES: readonly CursorMode[] = ['optimized', 'max', 'efficiency']
export const DEFAULT_CURSOR_MODE: CursorMode = 'optimized'

const STORAGE_KEY = 'portfolio.cursor-mode'

const isCursorMode = (value: unknown): value is CursorMode =>
  typeof value === 'string' && (CURSOR_MODES as readonly string[]).includes(value)

const load = (): CursorMode => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (isCursorMode(saved)) return saved
  } catch {
    /* storage is blocked (private mode, strict settings): use the default */
  }
  return DEFAULT_CURSOR_MODE
}

let mode: CursorMode = typeof window === 'undefined' ? DEFAULT_CURSOR_MODE : load()
const listeners = new Set<() => void>()

export const getCursorMode = () => mode

export const setCursorMode = (next: CursorMode) => {
  if (next === mode) return
  mode = next
  try {
    window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    /* not saved, but the choice still works for this visit */
  }
  listeners.forEach((cb) => cb())
}

export const subscribeCursorMode = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const useCursorMode = () => useSyncExternalStore(subscribeCursorMode, getCursorMode, () => DEFAULT_CURSOR_MODE)
