import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import 'lenis/dist/lenis.css'
import './index.css'
import './liquid-glass.css'
import './mobile-top.css'
import './header-pair.css'
import './transparent-glass.css'
import './nav-glass.css'
import './touch-targets.css'
import './tint.css'
import './viewer-nav.css'
/* Applies a saved Tint (the Options list) before the first paint, so the glass never flashes the default look */
import './lib/tintSettings'
import Loader from './components/Loader'
import { resume } from './data/resume'
import { canOpen, startSiteLoad } from './lib/siteLoad'
import { initGlassGlare } from './lib/glassGlare'

/*
 * LOADING FLOW
 * 1. index.html paints an instant HTML/CSS loader shell (no JS needed).
 * 2. This tiny entry file (React + Loader only) mounts the real Loader.
 * 3. At the same moment, the whole website is downloaded IN PARALLEL as a separate chunk,
 *    together with photos, fonts and layout. Their real progress drives the Loader ring.
 * 4. A final quality check re-verifies every required file. Only after it passes does the ring reach 100%,
 *    the exit animation play and the site open.
 */

/* The page script is running: the instant HTML shell stays empty, this file now decides if a loader is needed at all */
document.getElementById('boot')?.classList.add('boot-js')

/* If the whole site is ready within this many ms (counted from the start of the page load) there is NO loader: the site just opens with its animation */
const LOADER_AFTER_MS = 2000

/* Nothing on the page can be dragged out (links, buttons, images): no link / image "ghost" while holding and dragging */
document.addEventListener('dragstart', (e) => {
  const t = e.target as Element | null
  if (t && t.closest && t.closest('a, button, [role="button"], img')) e.preventDefault()
})

/* The glare on every glass surface starts from the edge the mouse comes in from (see lib/glassGlare.ts) */
initGlassGlare()

/* Image priority: the portraits hold the ring below 100% until they are downloaded; certificates load afterwards, in display order */
const PHOTOS = [resume.photo, resume.aboutPhoto]
const CERTIFICATES = resume.projects.map((p) => p.image ?? '')

const appPromise = startSiteLoad(() => import('./App'), PHOTOS, CERTIFICATES)
const App = lazy(() => appPromise)

function Root() {
  const [isAppLoaded, setIsAppLoaded] = useState(false)
  const [showLoader, setShowLoader] = useState(false)

  /* Watch the real progress: ready in time -> open the site directly; still loading after LOADER_AFTER_MS -> show the loader (it then shows the real percentage) */
  useEffect(() => {
    const id = window.setInterval(() => {
      if (canOpen()) {
        window.clearInterval(id)
        window.__bootDone?.()
        setIsAppLoaded(true)
      } else if (performance.now() >= LOADER_AFTER_MS) {
        window.clearInterval(id)
        setShowLoader(true)
      }
    }, 50)
    return () => window.clearInterval(id)
  }, [])

  return (
    <>
      <Suspense fallback={null}>
        <App isAppLoaded={isAppLoaded} />
      </Suspense>
      {showLoader && (
        <Loader
          onReady={() => { setIsAppLoaded(true) }}
          onExited={() => setShowLoader(false)}
        />
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
