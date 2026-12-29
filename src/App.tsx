import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ReactLenis, useLenis, type LenisRef } from 'lenis/react'
import { gsap, ScrollTrigger } from './lib/gsap'
import type { CertificateFlipState } from './lib/certificateFlip'
import { glideTo } from './lib/navLock'
import { useShouldReduceMotion } from './lib/motion'
import { markLayoutReady } from './lib/siteLoad'
import { useFlickScroll } from './lib/flickScroll'
import CustomCursor from './components/CustomCursor'
import AmbientGlow from './components/AmbientGlow'
import SectionBackdrop from './components/SectionBackdrop'
import Navbar from './components/Navbar'
import Hero from './components/Hero'
import About from './components/About'
import Projects from './components/Projects'
import ProjectViewer from './components/ProjectViewer'
import Timeline from './components/Timeline'
import Contact from './components/Contact'

/*
 * The page sections never depend on the viewer's state, so they are memoized:
 * switching certificates inside the viewer no longer re-renders the whole website behind it.
 */
const AboutSection = memo(About)
const TimelineSection = memo(Timeline)
const ContactSection = memo(Contact)
const HeroSection = memo(Hero)
const ProjectsSection = memo(Projects)

/** Keeps ScrollTrigger in sync with Lenis' smoothed scroll position. */
function ScrollSync() {
  useLenis(() => ScrollTrigger.update())
  useFlickScroll()
  return null
}

export default function App({ isAppLoaded = false }: { isAppLoaded?: boolean }) {
  const lenisRef = useRef<LenisRef>(null)
  const reduced = useShouldReduceMotion()
  const [customCursorEnabled, setCustomCursorEnabled] = useState(true)
  const [activeProject, setActiveProject] = useState<number | null>(null)
  // Keeps the carousel in step with the viewer, so that Close always lands on the right card.
  const [carouselActiveIndex, setCarouselActiveIndex] = useState<number | null>(null)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [certificateFlipState, setCertificateFlipState] = useState<CertificateFlipState | null>(null)
  const viewerOpenRef = useRef(false)
  const [pageHidden, setPageHidden] = useState(false)
  // Pending delayed steps. Cancelled whenever a new open / close starts,
  // so a quick close-then-open (or open-then-close) can never apply a stale step.
  const timers = useRef<number[]>([])
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }, [])
  const cancelLater = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }, [])
  const toggleCustomCursor = useCallback(() => {
    setCustomCursorEnabled((enabled) => !enabled)
  }, [])

  // Tell the Loader the layout is mounted and painted (drives the last part of the ring)
  useEffect(() => {
    markLayoutReady()
  }, [])

  useEffect(() => {
    // Lenis must be driven by GSAP's ticker, otherwise pinned sections desync.
    const raf = (time: number) => lenisRef.current?.lenis?.raf(time * 1000)
    gsap.ticker.add(raf)
    gsap.ticker.lagSmoothing(0)
    // Recalculate trigger positions once web fonts have changed text metrics
    document.fonts?.ready.then(() => ScrollTrigger.refresh())
    return () => {
      gsap.ticker.remove(raf)
      cancelLater()
    }
  }, [cancelLater])

  const handleOpenProject = useCallback((index: number, flipState?: CertificateFlipState) => {
    if (viewerOpenRef.current) return
    viewerOpenRef.current = true
    cancelLater()
    setActiveProject(index)
    setCarouselActiveIndex(index)
    setCertificateFlipState(flipState ?? null)
    setViewerOpen(true)
    lenisRef.current?.lenis?.stop()
  }, [cancelLater])

  // The opening animation has finished: the page behind is now fully covered, so it can stop being painted.
  const handleOpened = useCallback(() => {
    setCertificateFlipState(null)
    if (viewerOpenRef.current) setPageHidden(true)
  }, [])

  // The viewer starts closing: the page must be visible again for the picture to land on its card.
  // (The page keeps the scroll position it had: Lenis stays stopped until the viewer is gone.)
  const handleCloseViewerStart = useCallback(() => {
    cancelLater()
    setPageHidden(false)
  }, [cancelLater])

  // The closing animation has finished.
  const handleCloseViewer = useCallback(() => {
    viewerOpenRef.current = false
    cancelLater()
    setCertificateFlipState(null)
    setPageHidden(false)
    setViewerOpen(false)
    lenisRef.current?.lenis?.start()
  }, [cancelLater])

  // "Get in touch" on the last panel: the viewer fades away, then the page glides to Contact
  const handleContactFromViewer = useCallback(() => {
    handleCloseViewer()
    later(() => {
      glideTo('contact')
    }, 320)
  }, [handleCloseViewer, later])

  return (
    <ReactLenis root ref={lenisRef} options={{ autoRaf: false, lerp: reduced ? 1 : 0.1, smoothWheel: !reduced }}>
      <ScrollSync />
      <a href="#about" className="skip-link">Skip to content</a>
      <div className="ambient" aria-hidden="true" />
      <AmbientGlow />
      <SectionBackdrop suspended={viewerOpen} />
      <CustomCursor enabled={customCursorEnabled} />

      {/* Top Fixed Sticky Navbar */}
      <Navbar isHidden={viewerOpen || !isAppLoaded} customCursorEnabled={customCursorEnabled} onCustomCursorToggle={toggleCustomCursor} />

      {/* Keep the page in place behind the project viewer. */}
      <div
        className={`w-full min-h-screen ${viewerOpen ? 'pointer-events-none' : ''}`}
        style={pageHidden ? { visibility: 'hidden' } : undefined}
      >
        <main>
          <HeroSection isAppLoaded={isAppLoaded} />
          <AboutSection />
          <ProjectsSection onOpenProject={handleOpenProject} syncActiveIndex={carouselActiveIndex} />
          <TimelineSection />
          <ContactSection />
        </main>
      </div>

      {/* Project Viewer */}
      <ProjectViewer
        initialIndex={activeProject}
        isOpen={viewerOpen}
        flipState={certificateFlipState}
        onFlipComplete={handleOpened}
        onCloseStart={handleCloseViewerStart}
        onClose={handleCloseViewer}
        onContact={handleContactFromViewer}
        onActiveIndexChange={setCarouselActiveIndex}
      />
    </ReactLenis>
  )
}
