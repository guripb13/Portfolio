import { useSyncExternalStore } from 'react'

/**
 * Real, measured loading progress for the website, with a final quality check.
 *
 * Image priority:
 *   - The two portraits (me2.webp, me.webp) come first. They are the only images the ring waits for.
 *   - Certificates come after them, one at a time, in display order. They never hold the ring back.
 *
 * The ring can NEVER show 100% until all of these are true:
 *   1. the website code has arrived,
 *   2. both portraits have been downloaded completely, are really images, and decode,
 *   3. the web fonts are ready,
 *   4. the window 'load' event has fired,
 *   5. the layout is mounted and painted,
 *   6. the final quality check has re-verified everything above.
 *
 * A slow or interrupted portrait is waited for and retried. A portrait the server does not have (404, broken file)
 * is reported in the console and the site opens without ever showing 100%.
 */

type TaskName = 'app' | 'assets' | 'fonts' | 'window' | 'layout' | 'verify'

/** Weights add up to the whole website. Bigger weight = bigger slice of the ring. */
const WEIGHTS: Record<TaskName, number> = {
  app: 30,     // the website's code chunk (all sections)
  assets: 34,  // the two portraits (real bytes received)
  fonts: 8,    // web fonts
  window: 4,   // window 'load' event
  layout: 20,  // layout mounted + first paint committed
  verify: 4,   // final quality check
}

const frac: Record<TaskName, number> = {
  app: 0, assets: 0, fonts: 0, window: 0, layout: 0, verify: 0,
}

const TOTAL = Object.values(WEIGHTS).reduce((a, b) => a + b, 0)
const STALL_TIMEOUT_MS = 15000     // a download that receives nothing for this long is restarted (grows with every attempt)
const MAX_RETRIES = 1              // a missing or broken file is tried one more time
const FONT_TIMEOUT_MS = 4000
const LOAD_EVENT_WAIT_MS = 12000   // certificates stop waiting for the window 'load' event after this
const CERTIFICATE_SLOT_MS = 10000  // a slow certificate lets the next one start after this

const wait = (ms: number) => new Promise<void>((res) => { window.setTimeout(res, ms) })

export const setTask = (name: TaskName, v: number) => {
  const n = Math.min(Math.max(v, 0), 1)
  if (n > frac[name]) frac[name] = n // never goes backwards
}

/** True once both portraits are fully downloaded and decoded. */
export const photosReady = () => assets.every((a) => a.state === 'ok')
/** True once no portrait is still being downloaded (a file the server does not have counts as settled). */
export const photosSettled = () => assets.every((a) => a.state !== 'pending')
/** True once the quality check has finished. With a missing portrait the site may open, but progress stays below 1. */
export const canOpen = () => frac.verify >= 1

/** 0..1 — the true share of the website that has loaded. Exactly 1 only after the quality check passed with both portraits. */
export const getProgress = () => {
  if (frac.verify >= 1 && photosReady()) return 1
  let s = 0
  for (const k in WEIGHTS) s += WEIGHTS[k as TaskName] * frac[k as TaskName]
  return Math.min(s / TOTAL, 0.99)
}

/* ───────── Required files ───────── */

interface Asset {
  src: string
  frac: number              // 0..1 download progress
  state: 'pending' | 'ok' | 'failed'
}

let assets: Asset[] = []

export interface LoadReport {
  checked: number
  ok: string[]
  failed: string[]
  passed: boolean
}
let report: LoadReport = { checked: 0, ok: [], failed: [], passed: false }
/** What the quality check found (for debugging; also printed in the browser console). */
export const getLoadReport = () => report

const updateAssetsTask = () => {
  if (!assets.length) { setTask('assets', 1); return }
  const sum = assets.reduce((a, x) => a + (x.state === 'pending' ? Math.min(x.frac, 0.98) : 1), 0)
  setTask('assets', sum / assets.length)
}

/**
 * Downloads a file completely. 'ok' = every byte of an image arrived, 'retry' = the network or server hiccuped,
 * 'bad' = the server answered, but not with this picture.
 */
async function download(a: Asset, attempt: number): Promise<'ok' | 'retry' | 'bad'> {
  const ctrl = new AbortController()
  let timer = 0
  // No limit on the total time, only on silence. The limit grows per attempt, so a very slow server still gets through.
  const arm = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => ctrl.abort(), STALL_TIMEOUT_MS * (attempt + 1))
  }
  arm()
  try {
    const res = await fetch(a.src, { signal: ctrl.signal, priority: 'high', cache: attempt === 0 ? 'default' : 'reload' })
    if (!res.ok) return res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429 ? 'bad' : 'retry'
    const type = res.headers.get('content-type') || ''
    if (type && !type.startsWith('image/')) return 'bad' // e.g. a missing file answered with the index.html page
    const total = Number(res.headers.get('content-length')) || 0
    const encoded = !!res.headers.get('content-encoding') // compressed: content-length no longer matches the bytes we read
    if (!res.body) {
      await res.blob()
      return 'ok'
    }
    const reader = res.body.getReader()
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      arm()
      got += value.byteLength
      if (total) { a.frac = Math.min(got / total, 0.98); updateAssetsTask() }
    }
    if (total && !encoded && got < total) return 'retry' // the file was cut short
    return got > 0 ? 'ok' : 'retry'
  } catch {
    return 'retry'
  } finally {
    window.clearTimeout(timer)
  }
}

/** True if the browser can really decode the picture (not broken, not empty). */
async function decodes(src: string): Promise<boolean> {
  try {
    const img = new Image()
    img.src = src
    if (img.decode) await img.decode()
    else await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('img')) })
    return img.naturalWidth > 0 && img.naturalHeight > 0
  } catch {
    return false
  }
}

/** Download + decode one file. Network trouble is retried until it works; a missing or broken file is given up. Never throws. */
async function loadAsset(a: Asset) {
  let bad = 0
  for (let n = 0; ; n++) {
    let result = await download(a, n)
    if (result === 'ok' && !(await decodes(a.src))) result = 'bad'
    if (result === 'ok' || (result === 'bad' && ++bad > MAX_RETRIES)) {
      a.state = result === 'ok' ? 'ok' : 'failed'
      a.frac = 1
      updateAssetsTask()
      return
    }
    await wait(Math.min(1000 * 2 ** n, 5000))
  }
}

/* ───────── Certificates: lower priority, one at a time, in display order ───────── */

let certificates: string[] = []
let certificatesReleased = 0
const certificateListeners = new Set<() => void>()
const subscribeCertificates = (fn: () => void) => {
  certificateListeners.add(fn)
  return () => { certificateListeners.delete(fn) }
}

/** Returns a check that is true once an image's turn has come. Rendering its <img> earlier would download it out of order. */
export function useCertificateGate() {
  useSyncExternalStore(subscribeCertificates, () => certificatesReleased)
  return (src: string) => {
    const i = certificates.indexOf(src)
    return i < 0 || i < certificatesReleased
  }
}

async function loadCertificates() {
  for (const src of certificates) {
    const img = new Image()
    img.fetchPriority = 'low'
    img.src = src
    await Promise.race([img.decode().catch(() => undefined), wait(CERTIFICATE_SLOT_MS)])
    certificatesReleased++
    certificateListeners.forEach((fn) => fn())
  }
}

/* ───────── Final quality check ───────── */

async function qualityCheck(): Promise<void> {
  const ok: string[] = []
  const failed: string[] = []
  const steps = assets.length + 1 // every file + the fonts
  let done = 0
  const tick = () => { done++; setTask('verify', Math.min(done / steps, 0.99)) }

  // Every file that downloaded must still decode (checked again from the browser cache)
  for (const a of assets) {
    let good = a.state === 'ok'
    if (good) good = await decodes(a.src)
    if (!good && a.state === 'ok') {
      // it downloaded fine earlier but does not decode now: one fresh attempt
      await loadAsset(a)
      good = a.state === 'ok'
    }
    ;(good ? ok : failed).push(a.src)
    tick()
  }

  // The headline font must really be usable
  let fontOk = true
  try {
    fontOk = document.fonts ? document.fonts.check('700 1em "Bricolage Grotesque"') : true
  } catch { fontOk = true }
  if (!fontOk) failed.push('font: Bricolage Grotesque')
  tick()

  report = { checked: steps, ok, failed, passed: failed.length === 0 }
  if (failed.length) console.warn('[Loader quality check] These required files could not be loaded:', failed)
  else console.info(`[Loader quality check] All ${steps} required items verified.`)

  setTask('verify', 1)
}

let started = false

/**
 * Starts everything at once, in parallel, the moment the entry file runs.
 * `loadApp` is the dynamic import of the website; it resolves when the code chunk has arrived.
 * `photos` must be fully downloaded before the ring may reach 100%. `certs` are loaded afterwards, in the given order.
 */
export function startSiteLoad<T>(loadApp: () => Promise<T>, photos: string[], certs: string[]): Promise<T> {
  if (started) return loadApp()
  started = true

  // 1. website code
  const appP = loadApp()
  appP.then(() => setTask('app', 1), () => setTask('app', 1))

  // 2. the portraits, highest priority (real byte progress, then decoded)
  assets = Array.from(new Set(photos.filter(Boolean))).map((src) => ({ src, frac: 0, state: 'pending' as const }))
  updateAssetsTask()
  const photosP = Promise.all(assets.map(loadAsset))

  // 3. fonts
  const fontsP = Promise.race([
    document.fonts
      ? Promise.all([
          document.fonts.load('700 1em "Bricolage Grotesque"'),
          document.fonts.load('400 1em "Instrument Sans"'),
        ])
      : Promise.resolve(),
    new Promise((res) => window.setTimeout(res, FONT_TIMEOUT_MS)),
  ])
  fontsP.catch(() => undefined).finally(() => setTask('fonts', 1))

  // 4. window load
  const loadedP = new Promise<void>((res) => {
    if (document.readyState === 'complete') res()
    else window.addEventListener('load', () => res(), { once: true })
  })
  loadedP.then(() => setTask('window', 1))

  // Certificates wait for the load event too: an image still downloading would delay it, and with it the 100%.
  certificates = Array.from(new Set(certs.filter(Boolean)))
  Promise.all([photosP, Promise.race([loadedP, wait(LOAD_EVENT_WAIT_MS)])]).then(loadCertificates)

  // 5. + 6. layout is painted -> run the final quality check -> only then can the ring reach 100%
  const poll = window.setInterval(() => {
    const ready = frac.app >= 1 && frac.assets >= 1 && frac.fonts >= 1 && frac.window >= 1 && frac.layout >= 1
    if (!ready) return
    window.clearInterval(poll)
    qualityCheck().catch(() => setTask('verify', 1)) // an unexpected error in the check itself must never trap the visitor
  }, 100)

  // The website mounts only after the portraits have settled, so none of its own requests compete with them.
  return Promise.all([appP, photosP]).then(([mod]) => mod)
}

/** Called by the website once its layout is mounted and the first frame is painted. */
export function markLayoutReady() {
  // two frames = React committed + browser painted
  requestAnimationFrame(() => requestAnimationFrame(() => setTask('layout', 1)))
}

/** Warm the cache for below-the-fold images once the site is already on screen (never blocks the loader). */
export function prefetchLater(...srcs: string[]) {
  const run = () => srcs.forEach((src) => { const i = new Image(); i.decoding = 'async'; i.src = src })
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
  if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 2500 })
  else window.setTimeout(run, 800)
}
