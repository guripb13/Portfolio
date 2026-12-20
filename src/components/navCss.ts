/*
 * Fixes for the rainbow glow around the nav (they override the rules in index.css, so that file does not change):
 *  1. gemini-spin also animated an unregistered CSS variable (--gemini-angle). That forced the whole glow to repaint
 *     in one piece every 7 seconds, a periodic micro-stutter. It now only rotates (compositor only).
 *  2. Hovering the nav changed animation-duration, which makes a running animation JUMP. The speed-up is now
 *     done in Navbar.tsx through playbackRate, which is eased and never jumps.
 *  3. gemini-aura-pulse animated filter: blur() on a large layer, forever. That is the most expensive thing on the page
 *     to animate. The blur is now fixed on the border-only ring while only opacity + scale breathe.
 */
export const NAV_FIX_CSS = `
@keyframes gemini-spin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}
@keyframes gemini-aura-pulse {
  0%, 100% { opacity: .65; transform: scale(1); }
  50% { opacity: .88; transform: scale(1.035); }
}
.group\\/nav:hover .gemini-conic-stream { animation-duration: 14s; }
.gemini-aura-ambient .gemini-aura-ring { filter: blur(16px); }

/* Section morph (View Transitions): the old view and the new view are real snapshots of the page. The old one softens,
   shrinks a hair and fades out while the new one starts slightly larger and out of focus, then focuses and settles into
   place underneath it. Both share one ease-in-out curve, so the whole page (backgrounds included) is visibly half-way
   between the two views in the middle of the morph, instead of staying on the old one until the very end. */
@keyframes nav-morph-out {
  from { opacity: 1; filter: blur(0px); transform: scale(1); }
  to   { opacity: 0; filter: blur(var(--nav-morph-blur, 0px)); transform: scale(0.985); }
}
@keyframes nav-morph-in {
  from { filter: blur(var(--nav-morph-blur, 0px)); transform: scale(1.02); }
  to   { filter: blur(0px); transform: scale(1); }
}
/* The destination stays fully opaque the whole time and only the old view fades away over it: the same exact cross-dissolve,
   but one moving layer instead of two blended ones (no blend mode), which is what keeps it smooth on phones. */
html.nav-morph::view-transition-group(root) { animation-duration: var(--nav-morph-ms, 700ms); }
html.nav-morph::view-transition-old(root),
html.nav-morph::view-transition-new(root) {
  animation-duration: var(--nav-morph-ms, 700ms);
  animation-timing-function: cubic-bezier(0.45, 0, 0.3, 1);
  animation-fill-mode: both;
  mix-blend-mode: normal;
  transform-origin: 50% 50%;
}
html.nav-morph::view-transition-old(root) { animation-name: nav-morph-out; z-index: 2; }
html.nav-morph::view-transition-new(root) { animation-name: nav-morph-in; }
/* The paired cards and headings: each one travels from its place to its counterpart's place and reshapes, crossfading */
html.nav-morph::view-transition-group(*) {
  animation-duration: var(--nav-morph-ms, 700ms);
  animation-timing-function: cubic-bezier(0.5, 0, 0.35, 1);
  animation-fill-mode: both;
}
html.nav-morph::view-transition-old(*),
html.nav-morph::view-transition-new(*) { width: 100%; height: 100%; object-fit: fill; mix-blend-mode: normal; }
/* A paired card is captured on its own, without the page behind it, so its backdrop blur has nothing to blur and would
   paint as a pale, square-cornered plate. The blur is switched off on the paired cards for the length of the morph. */
html.nav-morph [style*="view-transition-name: morph-"] { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
/* The pairs rack focus while they travel: the card you leave softens as it fades, and the card you land on
   starts slightly out of focus and sharpens into place. The arriving card stays fully opaque (only the leaving one fades over it), so
   there is still no blend mode and no see-through dip, and exactly one card is ever visible in each spot. */
/* Each card still travels and reshapes over the whole morph, but what is INSIDE it changes only in the middle of that journey:
   the leaving content holds until 30% of the move is done, softens and fades out between 30% and 70%, and is gone by 70%, while the
   arriving content sharpens into focus over the same stretch. The arriving card stays fully opaque (only the leaving one fades
   over it), so there is still no blend mode and no see-through dip, and exactly one card is ever visible in each spot. */
@keyframes nav-morph-pair-fade {
  0%, 30% { opacity: 1; animation-timing-function: cubic-bezier(0.4, 0, 0.6, 1); }
  70%, 100% { opacity: 0; }
}
@keyframes nav-morph-pair-blur-out {
  0%, 30% { filter: blur(0px); animation-timing-function: cubic-bezier(0.4, 0, 0.6, 1); }
  70%, 100% { filter: blur(var(--nav-morph-pair-blur, 0px)); }
}
@keyframes nav-morph-pair-blur-in {
  0%, 30% { filter: blur(var(--nav-morph-pair-blur, 0px)); animation-timing-function: cubic-bezier(0.4, 0, 0.6, 1); }
  70%, 100% { filter: blur(0px); }
}
html.nav-morph::view-transition-old(*) {
  animation-name: nav-morph-pair-fade, nav-morph-pair-blur-out;
  animation-timing-function: linear, linear;
  z-index: 2;
}
html.nav-morph::view-transition-new(*) {
  animation-name: nav-morph-pair-blur-in;
  animation-timing-function: linear;
}
/* Phones only: the frosted backdrop blur of the cards is re-computed on every frame of the live destination view, which is the
   most expensive thing in the morph. It is switched off for the length of the morph (about half a second). */
html.nav-morph-lite section, html.nav-morph-lite section * { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
/* Neighbouring glide: while the blur veil is strong (the middle of the glide, when the page moves fastest), the cards' own
   frosted backdrop blur is switched off, so the GPU re-blurs the screen once per frame instead of once per card. It is
   switched on and off only while the veil hides the change. */
html.nav-glide-lite section, html.nav-glide-lite section * { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
/* The floating navigation stays crisp and live: it is lifted out of the dissolve */
html.nav-morph [data-vt="nav"] { view-transition-name: site-nav; }
html.nav-morph [data-vt="bar"] { view-transition-name: site-bar; }
html.nav-morph [data-vt="top"] { view-transition-name: site-top; }
html.nav-morph::view-transition-group(site-nav),
html.nav-morph::view-transition-group(site-bar),
html.nav-morph::view-transition-group(site-top) { animation: none; }
html.nav-morph::view-transition-old(site-nav),
html.nav-morph::view-transition-old(site-bar),
html.nav-morph::view-transition-old(site-top) { display: none; }
html.nav-morph::view-transition-new(site-nav),
html.nav-morph::view-transition-new(site-bar),
html.nav-morph::view-transition-new(site-top) { animation: none; mix-blend-mode: normal; }
/* Back to top: the button and the liquid neck are part of the same glass outline as the pill, so ONE fill (--ng-fill) is
   painted on that outline and the button gets exactly the same density as the navigation bar. The pill's own backing
   is switched off, so the pill is not filled twice. This is the fill the pill used to carry on its own
   (0.82 dark, about 0.91 / 0.85 light). The cap highlight and the body tint of nav-glass.css stay underneath it. */
:root { --ng-fill: linear-gradient(rgb(38 42 54 / 0.82), rgb(38 42 54 / 0.82)); }
html[data-theme="light"] { --ng-fill: linear-gradient(140deg, rgba(252, 253, 255, 0.91) 0%, rgba(230, 239, 254, 0.85) 100%); }
html .nav-shape-surface,
html[data-theme="light"] .nav-shape-surface {
  background-image:
    var(--ng-fill),
    linear-gradient(180deg, var(--ng-cap) 1.5px, var(--ng-cap-mid) 12px, rgb(255 255 255 / 0) 28px),
    linear-gradient(180deg, var(--ng-body-top), var(--ng-body-bottom));
}
html .nav-pill-backing,
html[data-theme="light"] .nav-pill-backing { background: transparent; }
/* In light mode the desktop button also had its own solid white fill, border and shadow: the glass outline draws those now */
html[data-theme="light"] button.top-btn[aria-label="Back to top"] {
  background-color: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
}
`
