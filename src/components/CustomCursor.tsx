import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { gsap } from '../lib/gsap'
import { throttle } from '../lib/perf'
import { useLiteMode } from '../lib/liteMode'
import { getCursorMode, subscribeCursorMode } from '../lib/cursorSettings'

/* ───────── Tuning knobs ───────── */
const OUTLINE = 'a, button, [role="button"], [data-magnetic]' // the ring becomes the BORDER of these
const GROW = '[data-cursor]'   // big surfaces (cards): the ring just enlarges instead of wrapping them
const COLLAPSE = '[data-cursor-hide], [data-experience-card]'
const PRESERVE_CURSOR = '[data-cursor-preserve]'
const PAD = 5                   // px gap between a button / link and the ring that wraps it
const GRACE_MS = 150            // after leaving a target, the ring waits this long before returning to the pointer
const BASE = 28                 // idle ring diameter (px)
const GROW_SIZE = 38            // ring diameter over [data-cursor] cards
const PRESS_SCALE = 0.86        // ring size while the mouse button is held (1 = no change)
const MAX_WRAP_W = 460          // elements bigger than this are never wrapped by the ring
const MAX_WRAP_H = 220
const HINT_DELAY = 0.7          // seconds the ring stays calm after you land on a card, before the first "click"
const HINT_EVERY = 1.9          // seconds between clicks while you keep hovering
const TAP_DUR = 0.4             // length of one click motion
const TAP_DOWN = 0.1            // how much of that is the fast press-in
const TAP_DEPTH = 0.12          // how far the ring shrinks on a hint click (0.12 = 12% smaller)
const CURSOR_MIN_WIDTH = 768    // narrower windows (phone size) never show the custom cursor
const RECHECK_EVERY = 0.1       // seconds between "is the thing I am wrapping still under the pointer?" checks
const EFFICIENCY_FOLLOW = 26    // "Efficiency" outer circle mode: how fast the plain (physics-free) ring catches up with the pointer (1 / s)

/* ───────── Liquid (mercury) knobs ─────────
 * The ring is a droplet of liquid metal and the dot is a solid ball floating inside it.
 *  - While the dot moves inside the droplet, the droplet barely reacts.
 *  - When the dot touches the skin, the skin bulges around it and the droplet is dragged along,
 *    then wobbles back into a round shape (surface tension) when you stop.
 *  - The dot can only push the skin out by MAX_PUSH. Past that the droplet is towed by a short "rope",
 *    so however far or fast you drag, the shape stays a clean teardrop (no spikes, no loose fingers).
 *  - While the ring wraps a button / link the dot never deforms the outline: it stays a crisp border.
 */
const DOT_R = 2.5               // radius of the dot (px). Must match the dot's 5px size below
const SKIN = 4                  // thickness of the liquid film that wraps the dot when it pushes the skin (px)
const WAVE_SPEED = 80           // how fast ripples travel around the skin (px / s). Higher = tighter, more "metal"
const STRETCH = 0.00018         // how much the droplet elongates along its direction of travel
const MAX_STRETCH = 0.14        // ... and the limit of that elongation (0.14 = 14%), reached smoothly (no hard cap)
const VOLUME = 0.5              // 0..1  how strongly the droplet keeps its volume (a bulge makes the rest slim down)
const MAX_PUSH = 5              // the most the dot may push the skin outward (px). Bigger = a fatter teardrop while dragging
const SKIRT = 10                // how many skin points on each side of the bulge are eased into it (bigger = softer bulge edge)
const ROPE_RATE = 600           // how fast the droplet is pulled back when the dot gets further than MAX_PUSH (1 / s)
const ROPE_BREAK = 600          // if the pointer is this far (px) beyond the rope, it is a jump (re-entering the window): the droplet just flies over

/*
 * Look of the cursor. Everything is a CSS variable so it follows the light / dark theme.
 *  --pc-line      idle ring colour          --pc-hot       ring colour while it wraps a button / link
 *  --pc-hot-fill  soft fill inside that ring  --pc-dot      centre dot
 *  --pc-fill      faint liquid tint inside the idle ring (set to transparent to remove it)
 */
const CURSOR_CSS = `
:root{
  --pc-line: rgb(255 255 255 / .55);
  --pc-line-strong: rgb(255 255 255 / .85);
  --pc-fill: rgb(255 255 255 / .035);
  --pc-dot: #fff;
  --pc-hot: rgb(125 180 255 / .95);
  --pc-hot-fill: rgb(61 139 255 / .08);
}
html[data-theme="light"]{
  --pc-line: rgb(14 19 38 / .5);
  --pc-line-strong: rgb(14 19 38 / .8);
  --pc-fill: rgb(14 19 38 / .03);
  --pc-dot: #0e1326;
  --pc-hot: rgb(37 99 235 / .9);
  --pc-hot-fill: rgb(37 99 235 / .07);
}
/* the basics (position, opacity) are inline on the elements; these are only the looks that change with the state */
.pc-lens{
  position:fixed;left:0;top:0;z-index:89;width:36px;height:36px;margin:-18px 0 0 -18px;
  border-radius:50%;pointer-events:none;opacity:0;background:rgb(0 105 255 / .92);
  mix-blend-mode:color;will-change:transform,opacity;transition:opacity .22s ease;
}
@media (prefers-reduced-motion:reduce){
  .pc-lens,.pc-ring{transition-duration:0s!important}
}
.pc-ring path{ fill: var(--pc-fill); stroke: var(--pc-line); stroke-width: 1; stroke-linejoin: round; transition: stroke .25s ease, fill .25s ease, stroke-width .25s ease; }
.pc-ring.is-grow path{ stroke: var(--pc-line-strong); }
.pc-ring.is-locked path{ stroke: var(--pc-hot); fill: var(--pc-hot-fill); }
.pc-ring.is-card-locked path{ stroke: var(--pc-hot); stroke-width: 1.5; fill: transparent; }
/* the dot is two layers: the outer one is moved to the pointer, the inner one is scaled (so scaling can never shift the dot) */
.pc-dot-i{ display: block; width: 100%; height: 100%; border-radius: 50%; background: var(--pc-dot, #fff); transition: scale .3s cubic-bezier(.16, 1, .3, 1), background-color .25s ease; }
.pc-ring.is-locked ~ .pc-dot .pc-dot-i{ scale: .6; }
.pc-ring.is-card-locked ~ .pc-dot .pc-dot-i{ scale: .85; }
/* the screen is blurring while the navigation glides: keep the cursor calm and neutral */
html[data-nav-gliding] .pc-ring path{ stroke: var(--pc-line) !important; fill: var(--pc-fill) !important; stroke-width: 1 !important; }
/* narrow windows (phone size) and lite mode never show the custom cursor */
@media (max-width: 767px){ .pc-lens, .pc-ring, .pc-dot{ display: none !important; } }
html.lite-mode .pc-lens, html.lite-mode .pc-ring, html.lite-mode .pc-dot{ display: none !important; }
`

/** Inline, so the cursor can never end up invisible because a stylesheet did not apply */
const RING_STYLE: React.CSSProperties = {
  position: 'fixed', left: 0, top: 0, zIndex: 90, pointerEvents: 'none', opacity: 0,
  width: 1, height: 1, overflow: 'visible', willChange: 'transform',
  transition: 'opacity .22s ease',
}
const DOT_STYLE: React.CSSProperties = {
  position: 'fixed', left: 0, top: 0, zIndex: 91, pointerEvents: 'none', opacity: 0,
  width: 5, height: 5, margin: '-2.5px 0 0 -2.5px', willChange: 'transform',
  transition: 'opacity .22s ease',
}
const DOT_INNER_STYLE: React.CSSProperties = {
  display: 'block', width: '100%', height: '100%', borderRadius: '50%', background: 'var(--pc-dot, #fff)',
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Liquid engine (no DOM in here, only numbers)
 *
 * The ring is a closed skin made of 64 points that sit on a rounded rectangle (a circle, a pill, or the
 * outline of a button). Each point can be pushed in or out along its normal and behaves like a little
 * spring that is also tied to its two neighbours, so a bump travels around the skin as a ripple.
 * The dot is a solid ball: any skin point it would overlap is pushed out of the way (a pocket forms
 * around the ball, and its edge is eased into the calm skin so there is never a sharp corner).
 * The whole droplet is a heavy spring body that is dragged by the ball once the ball reaches the skin.
 * ═══════════════════════════════════════════════════════════════════════════ */
/* ENGINE-START */
const N = 64
const NM = N - 1
const RC = DOT_R + SKIN
const NEG = -1e9

interface Drive {
  px: number; py: number          // the dot (pointer)
  tx: number; ty: number          // where the droplet wants to be
  tw: number; th: number; tr: number // the shape it wants (width / height / corner radius)
  f: number                       // press + tap scale applied on top of the shape
  kb: number; kw: number; cb: number // body spring: strong (beyond the free zone), weak (inside it), damping
  dead: boolean                   // true: the dot floats freely inside the droplet until it touches the skin
  sw: number; sz: number          // shape spring: speed and damping ratio
  lq: number                      // 0 = rigid outline (buttons) ... 1 = full liquid
  contact: boolean                // the dot may push the skin
  snap: number                    // > 0: reduced motion / efficiency mode, plain exponential follow at this rate, no liquid
}

const createLiquid = () => {
  const rx = new Float64Array(N), ry = new Float64Array(N) // rest position of every skin point (relative to the droplet centre)
  const nx = new Float64Array(N), ny = new Float64Array(N) // outward normal of every skin point
  const u = new Float64Array(N), vu = new Float64Array(N)   // push along the normal, and its speed
  const uT = new Float64Array(N)                            // where the push wants to settle (travel stretch)
  const uP = new Float64Array(N)                            // the push at the start of the frame (to see how much the skin really moved)
  const ac = new Float64Array(N)                            // acceleration of every skin point (scratch)
  const rq = new Float64Array(N)                            // how far the dot needs every skin point pushed (scratch)
  const exq = new Float64Array(N)                           // ... and how much of that is more than the skin would be at anyway (scratch)
  const X = new Float64Array(N), Y = new Float64Array(N)    // final skin points (scratch)
  const seg = new Float64Array(8)
  const skirt = new Float64Array(SKIRT + 1)                 // how much of a bulge is shared with its neighbours (smooth fall-off)
  for (let k = 0; k <= SKIRT; k++) { const c = Math.cos((Math.PI / 2) * (k / (SKIRT + 1))); skirt[k] = c * c }

  const out = { x: 0, y: 0 }
  let bvx = 0, bvy = 0, bax = 0, bay = 0
  let svx = 0, svy = 0 // the real (smoothed) speed of the droplet, whatever moved it: spring, rope or anything else
  // The shape is width, height and ROUNDNESS (0 = sharp rectangle ... 1 = circle / pill), not a fixed corner radius.
  // Roundness is always relative to the current size, so a shrinking ring can never turn into a small square.
  let w = BASE, h = BASE, rho = 1, vw = 0, vh = 0, vrho = 0
  let lqS = 1
  let tow = false // the dot has the droplet on its rope
  let rw = -1, rh = -1, rr = -1 // shape the rest points were built for
  let L = 0, area0 = 0, sp = 1, half = BASE / 2
  let asleep = false, force = true
  let lbx = NaN, lby = NaN
  const sig = new Float64Array(10).fill(NaN)

  /** Rest skin: points spread evenly along a rounded rectangle, starting at the middle of the right edge, clockwise */
  const buildRest = (W: number, H: number, R0: number) => {
    const hw = Math.max(0.5, W / 2), hh = Math.max(0.5, H / 2)
    const rad = Math.max(0, Math.min(R0, hw, hh))
    const a = hw - rad, b = hh - rad
    const arc = (Math.PI * rad) / 2
    seg[0] = 2 * b; seg[1] = arc; seg[2] = 2 * a; seg[3] = arc; seg[4] = 2 * b; seg[5] = arc; seg[6] = 2 * a; seg[7] = arc
    L = 4 * a + 4 * b + 2 * Math.PI * rad
    sp = L / N
    half = Math.min(hw, hh)
    for (let i = 0; i < N; i++) {
      let s = (b + i * sp) % L
      let k = 0
      while (k < 7 && s >= seg[k]) { s -= seg[k]; k++ }
      const t = seg[k] > 1e-9 ? s / seg[k] : 0
      let x = 0, y = 0, cx = 0, cy = 0, ph = 0
      switch (k) {
        case 0: x = hw; y = -b + 2 * b * t; cx = 1; cy = 0; break
        case 2: x = a - 2 * a * t; y = hh; cx = 0; cy = 1; break
        case 4: x = -hw; y = b - 2 * b * t; cx = -1; cy = 0; break
        case 6: x = -a + 2 * a * t; y = -hh; cx = 0; cy = -1; break
        default: {
          // the four rounded corners
          const ox = k === 1 || k === 7 ? a : -a
          const oy = k === 1 || k === 3 ? b : -b
          ph = (k === 1 ? 0 : k === 3 ? 0.5 : k === 5 ? 1 : 1.5) * Math.PI + t * (Math.PI / 2)
          cx = Math.cos(ph); cy = Math.sin(ph)
          x = ox + rad * cx; y = oy + rad * cy
        }
      }
      rx[i] = x; ry[i] = y; nx[i] = cx; ny[i] = cy
    }
    let A = 0
    for (let i = 0; i < N; i++) { const j = (i + 1) & NM; A += rx[i] * ry[j] - rx[j] * ry[i] }
    area0 = A / 2
  }

  const reset = (x: number, y: number) => {
    out.x = x; out.y = y
    bvx = bvy = bax = bay = 0
    svx = svy = 0
    w = h = BASE; rho = 1; vw = vh = vrho = 0
    u.fill(0); vu.fill(0); uT.fill(0)
    lqS = 1
    tow = false
    rw = rh = rr = -1
    asleep = false; force = true
    sig.fill(NaN)
  }

  const anchor = (x: number, y: number) => {
    out.x = x; out.y = y
    bvx = bvy = bax = bay = svx = svy = 0
    tow = false
    asleep = false; force = true
  }

  /** Advance the droplet by dt seconds. Returns bit 1 = the droplet moved, bit 2 = its outline changed. */
  const update = (dt: number, I: Drive) => {
    // Nothing is asking for movement and everything has settled: do no work at all
    if (asleep && !force &&
      Math.abs(sig[0] - I.px) < 0.01 && Math.abs(sig[1] - I.py) < 0.01 && Math.abs(sig[2] - I.tx) < 0.01 && Math.abs(sig[3] - I.ty) < 0.01 &&
      Math.abs(sig[4] - I.tw * I.f) < 0.01 && Math.abs(sig[5] - I.th * I.f) < 0.01 && Math.abs(sig[6] - I.tr) < 0.01 &&
      sig[7] === (I.contact ? 1 : 0) && sig[8] === (I.dead ? 1 : 0) && sig[9] === I.lq) return 0
    asleep = false

    let flags = 0
    let restChanged = false
    let maxDu = 0
    const x0 = out.x, y0 = out.y

    // how round the target is: 1 = circle / pill (the free ring, round buttons), lower = boxier (cards, square-ish buttons)
    const rhoT = Math.min(1, Math.max(0, I.tr / Math.max(0.5, Math.min(I.tw, I.th) / 2)))

    if (I.snap > 0) {
      // reduced motion / efficiency mode: follow quickly, no wobble, no bulge
      const k = 1 - Math.exp(-dt * I.snap)
      out.x += (I.tx - out.x) * k; out.y += (I.ty - out.y) * k
      w += (I.tw - w) * k; h += (I.th - h) * k; rho += (rhoT - rho) * k
      vw = vh = vrho = bvx = bvy = svx = svy = 0
      tow = false
      for (let i = 0; i < N; i++) { if (u[i] !== 0) maxDu = 1; u[i] = 0; vu[i] = 0 }
    } else {
      /* 1. the shape (width / height / roundness) is a spring: it overshoots a little and settles, like liquid finding its form.
       *    Roundness is its own, critically damped spring (no overshoot) and is quicker when the target is a circle / pill,
       *    so a ring that leaves a button is already round while it is still shrinking. That is what stops the "square" ring. */
      const ns = Math.min(6, Math.ceil(dt / 0.008))
      const sdt = dt / ns
      const om2 = I.sw * I.sw, cz = 2 * I.sz * I.sw
      const wr = I.sw * (rhoT > 0.97 ? 2.2 : 1), wr2 = wr * wr
      const minD = Math.min(I.tw, I.th, BASE) * 0.8 // a springy shrink may never squash the ring flat
      for (let s = 0; s < ns; s++) {
        vw += (om2 * (I.tw - w) - cz * vw) * sdt; w += vw * sdt
        vh += (om2 * (I.th - h) - cz * vh) * sdt; h += vh * sdt
        if (w < minD) { w = minD; if (vw < 0) vw = 0 }
        if (h < minD) { h = minD; if (vh < 0) vh = 0 }
        vrho += (wr2 * (rhoT - rho) - 2 * wr * vrho) * sdt; rho += vrho * sdt
        if (rho < 0) { rho = 0; if (vrho < 0) vrho = 0 } else if (rho > 1) { rho = 1; if (vrho > 0) vrho = 0 }
      }
    }

    const W = Math.max(3, w * I.f), H = Math.max(3, h * I.f)
    const Rr = rho * Math.min(W, H) / 2
    // the stroke is centred on the path, so the path sits half a stroke inside the box (same outer size as a 1px border)
    if (Math.abs(W - rw) > 0.02 || Math.abs(H - rh) > 0.02 || Math.abs(Rr - rr) > 0.02) {
      rw = W; rh = H; rr = Rr
      buildRest(W - 1, H - 1, Rr - 0.5)
      restChanged = true
    }

    if (I.snap <= 0) {
      lqS += (I.lq - lqS) * (1 - Math.exp(-dt * 10))

      /* 2. while it travels, the droplet stretches along its direction of travel (a smooth ellipse that keeps its area).
       *    The stretch grows smoothly and levels off, so there is no hard limit that could show up as a kink. */
      const spd = Math.hypot(svx, svy)
      const sigma = lqS * MAX_STRETCH * (1 - Math.exp(-(spd * STRETCH) / MAX_STRETCH))
      if (sigma > 0.002) {
        const ux = svx / spd, uy = svy / spd
        for (let i = 0; i < N; i++) {
          const vr_ = ux * rx[i] + uy * ry[i]
          const vn = ux * nx[i] + uy * ny[i]
          uT[i] = sigma * (2 * vr_ * vn - (rx[i] * nx[i] + ry[i] * ny[i]))
        }
      } else {
        for (let i = 0; i < N; i++) uT[i] = 0
      }

      /* 3. body spring + skin springs, in small fixed steps so the stiff springs stay stable at any frame rate */
      const n = Math.min(8, Math.ceil(dt / 0.0055))
      const ddt = dt / n
      const kU = 700 - 400 * lqS            // skin stiffness: stiff when wrapping a button, soft when free
      const cU = 2 * (0.52 + 0.38 * (1 - lqS)) * Math.sqrt(kU) // well damped: ripples die out instead of piling up into lumps
      const nu = 45 * (0.4 + 0.6 * lqS)      // viscosity: neighbouring points drag each other, which irons out jagged ripples
      const kap = Math.min(5000, (WAVE_SPEED * WAVE_SPEED) / (sp * sp)) * (0.25 + 0.75 * lqS)
      const inertia = 0.012 * lqS
      const lo = -0.35 * half, hi = 1.5 * half + 8
      const free = Math.max(0, half - RC)   // how far from the centre the dot can float before it touches the skin
      const reach = free + MAX_PUSH         // how far the rope lets the dot get from the centre
      const capU = MAX_PUSH + 1.5           // the skin is never asked to bulge more than this
      const rc2 = RC * RC
      const freeMode = I.dead && I.contact  // the free droplet (not wrapping anything, not gliding)
      uP.set(u)
      for (let s = 0; s < n; s++) {
        // body
        const ex = I.tx - out.x, ey = I.ty - out.y
        let g = I.kw
        if (I.dead) {
          const dist = Math.hypot(ex, ey)
          if (dist > free) g = I.kb * ((dist - free) / dist) + I.kw
        } else g = I.kb
        bax = ex * g - bvx * I.cb; bay = ey * g - bvy * I.cb
        bvx += bax * ddt; bvy += bay * ddt
        out.x += bvx * ddt; out.y += bvy * ddt

        // rope: once the dot is further than the skin can bulge, it tows the droplet, so the dot never leaves it
        // and the skin never has to stretch into a long finger. A big jump (re-entering the window) just flies over.
        let near = false
        if (freeMode) {
          const dx = I.px - out.x, dy = I.py - out.y
          const d = Math.hypot(dx, dy)
          if (tow) { if (d > reach + ROPE_BREAK) tow = false } else if (d <= reach + 6) tow = true
          if (tow && d > reach) {
            const c = ((d - reach) * (1 - Math.exp(-ddt * ROPE_RATE))) / d
            out.x += dx * c; out.y += dy * c
          }
          near = tow
        } else tow = false

        // skin
        for (let i = 0; i < N; i++) {
          const a = (i + NM) & NM, b = (i + 1) & NM
          const lap = u[a] + u[b] - 2 * u[i]
          const vis = vu[a] + vu[b] - 2 * vu[i]
          ac[i] = -kU * (u[i] - uT[i]) - cU * vu[i] + kap * lap + nu * vis - inertia * (bax * nx[i] + bay * ny[i])
        }
        for (let i = 0; i < N; i++) vu[i] += ac[i] * ddt
        for (let i = 0; i < N; i++) {
          const before = u[i]
          let v = before + vu[i] * ddt
          if (v < lo) { v = lo; if (vu[i] < 0) vu[i] = 0 } else if (v > hi) { v = hi; if (vu[i] > 0) vu[i] = 0 }
          u[i] = v
        }

        // the dot is solid: it pushes the skin out of its way (the skin wraps it in a thin film of liquid).
        // Only while the droplet is free and has the dot on its rope: a button outline is never deformed.
        if (I.contact && near) {
          const qx = I.px - out.x, qy = I.py - out.y
          let any = false
          for (let i = 0; i < N; i++) {
            const dx = qx - rx[i], dy = qy - ry[i]
            const along = dx * nx[i] + dy * ny[i]
            const perp2 = dx * dx + dy * dy - along * along
            let req = NEG
            if (perp2 < rc2) {
              req = along + Math.sqrt(rc2 - perp2)
              if (req > capU) req = capU
              any = true
            }
            rq[i] = req
            exq[i] = req > NEG ? req - uT[i] : NEG
          }
          if (any) {
            // The bulge is eased into the calm skin on both sides: every point is also lifted a little by its neighbours' push
            // (smooth fall-off, measured from where the skin would be anyway), so the bulge has no corner and no step at its edge.
            for (let i = 0; i < N; i++) {
              let best = rq[i]
              for (let k = 1; k <= SKIRT; k++) {
                const a = exq[(i + k) & NM], b = exq[(i - k + N) & NM]
                const m = a > b ? a : b
                if (m > 0) { const v = uT[i] + m * skirt[k]; if (v > best) best = v }
              }
              if (best > u[i]) { u[i] = best; if (vu[i] < 0) vu[i] = 0 }
            }
            // one gentle smoothing pass (never below what the dot needs): irons out any corner a fast change of direction leaves behind
            for (let i = 0; i < N; i++) ac[i] = 0.25 * u[(i + NM) & NM] + 0.5 * u[i] + 0.25 * u[(i + 1) & NM]
            for (let i = 0; i < N; i++) u[i] = ac[i] > rq[i] ? ac[i] : rq[i] > NEG ? rq[i] : ac[i]
          }
        }
      }
      // how much the skin moved in the last step decides whether the outline needs redrawing / the droplet can sleep
      for (let i = 0; i < N; i++) { const a = Math.abs(u[i] - uP[i]); if (a > maxDu) maxDu = a }
      // the real speed of the droplet (used for the travel stretch)
      if (dt > 1e-4) {
        const k = 1 - Math.exp(-dt * 14)
        svx += ((out.x - x0) / dt - svx) * k
        svy += ((out.y - y0) / dt - svy) * k
      }
    } else {
      bvx = bvy = bax = bay = 0
    }

    if (restChanged || maxDu > 0.002 || force) flags |= 2
    if (force || Math.abs(out.x - lbx) > 0.004 || Math.abs(out.y - lby) > 0.004) { flags |= 1; lbx = out.x; lby = out.y }
    force = false

    // Settled? Then stop simulating until something asks for movement again
    if (!flags && Math.hypot(bvx, bvy) < 0.02 && Math.abs(vw) + Math.abs(vh) + Math.abs(vrho) < 0.02 &&
      Math.abs(I.tw * I.f - w * I.f) < 0.02 && Math.abs(I.th * I.f - h * I.f) < 0.02 && Math.abs(rhoT - rho) < 0.002 &&
      Math.hypot(I.tx - out.x, I.ty - out.y) < (I.dead ? 0.02 : 0.05)) {
      asleep = true
      bvx = bvy = svx = svy = 0
      vw = vh = vrho = 0
      for (let i = 0; i < N; i++) vu[i] = 0
      sig[0] = I.px; sig[1] = I.py; sig[2] = I.tx; sig[3] = I.ty
      sig[4] = I.tw * I.f; sig[5] = I.th * I.f; sig[6] = I.tr
      sig[7] = I.contact ? 1 : 0; sig[8] = I.dead ? 1 : 0; sig[9] = I.lq
    }
    return flags
  }

  const f2 = (v: number) => Math.round(v * 100) / 100

  /** The skin as one smooth closed curve (centred on the droplet, so moving the droplet never rewrites it) */
  const path = () => {
    let A = 0
    for (let i = 0; i < N; i++) { X[i] = rx[i] + nx[i] * u[i]; Y[i] = ry[i] + ny[i] * u[i] }
    for (let i = 0; i < N; i++) { const j = (i + 1) & NM; A += X[i] * Y[j] - X[j] * Y[i] }
    A /= 2
    // a liquid keeps its volume: when a bulge grows the rest of the skin slims down a little (and the other way round)
    let k = 1
    if (A > 1 && area0 > 1) k = Math.min(1.15, Math.max(0.85, 1 + VOLUME * lqS * (Math.sqrt(area0 / A) - 1)))
    if (k !== 1) for (let i = 0; i < N; i++) { X[i] *= k; Y[i] *= k }
    let d = `M${f2(X[0])} ${f2(Y[0])}`
    for (let i = 0; i < N; i++) {
      const i0 = (i + NM) & NM, i2 = (i + 1) & NM, i3 = (i + 2) & NM
      d += `C${f2(X[i] + (X[i2] - X[i0]) / 6)} ${f2(Y[i] + (Y[i2] - Y[i0]) / 6)} ${f2(X[i2] - (X[i3] - X[i]) / 6)} ${f2(Y[i2] - (Y[i3] - Y[i]) / 6)} ${f2(X[i2])} ${f2(Y[i2])}`
    }
    return d + 'Z'
  }

  const drive: Drive = { px: 0, py: 0, tx: 0, ty: 0, tw: BASE, th: BASE, tr: BASE / 2, f: 1, kb: 0, kw: 0, cb: 0, dead: false, sw: 20, sz: 1, lq: 1, contact: false, snap: 0 }
  return { out, drive, update, path, reset, anchor }
}
/* ENGINE-END */

/** Is this element really on screen (connected, not display:none, not visibility:hidden, not fully transparent)? */
const isAlive = (el: HTMLElement) => {
  if (!el.isConnected) return false
  const cv = (el as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility
  if (typeof cv === 'function') {
    return cv.call(el, { checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })
  }
  return true
}

export default function CustomCursor({ enabled = true }: { enabled?: boolean }) {
  const lite = useLiteMode()
  const lens = useRef<HTMLDivElement>(null)
  const ring = useRef<SVGSVGElement>(null)
  const ringPath = useRef<SVGPathElement>(null)
  const dot = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = document.documentElement

    // When lite mode is active, completely disable custom cursor and magnetic effects
    if (lite || !enabled) {
      root.classList.remove('has-cursor')
      document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
        gsap.to(el, { x: 0, y: 0, scale: 1, duration: 0.3, overwrite: 'auto' })
      })
      return
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const r = ring.current!, d = dot.current!, rp = ringPath.current!
    // "any-" also covers a mouse that is plugged into a touch device (a primary pointer that is coarse must not switch the cursor off)
    // The answer is cached: asking the browser on every single mouse event is slow
    const mqHover = window.matchMedia('(hover: hover) and (pointer: fine)')
    const mqAny = window.matchMedia('(any-hover: hover) and (any-pointer: fine)')
    let desktop = false
    const calcDesktop = () => { desktop = window.innerWidth >= CURSOR_MIN_WIDTH && (mqHover.matches || mqAny.matches) }
    calcDesktop()
    const isMobile = () => !desktop
    let hasMouse = !isMobile()

    const eng = createLiquid()
    const I = eng.drive

    const ptr = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    let shown = false
    let lensTextActive = false
    let locked: HTMLElement | null = null // element the ring currently wraps
    let lockedRadius = 0
    let membraneCollapsed = false
    const membraneScale = { value: 1 }
    const setMembraneCollapsed = (collapsed: boolean, immediate = false) => {
      membraneCollapsed = collapsed
      gsap.killTweensOf(membraneScale)
      const scale = collapsed ? 0 : 1
      if (lens.current) lens.current.style.opacity = shown && lensTextActive && !collapsed ? '1' : '0'
      if (immediate || reduced) {
        membraneScale.value = scale
        rp.setAttribute('transform', `scale(${scale})`)
        return
      }
      gsap.to(membraneScale, {
        value: scale,
        duration: 0.42,
        ease: 'power3.inOut',
        onUpdate: () => rp.setAttribute('transform', `scale(${membraneScale.value})`),
      })
    }
    let grow = false
    let growSince = 0 // ticker time when the pointer landed on a card
    let timer = 0
    let magnet: HTMLElement | null = null
    let magX: ((v: number) => unknown) | null = null
    let magY: ((v: number) => unknown) | null = null
    let scrollRaf = 0
    let lastTarget: Element | null = null
    let moved = false
    let modeDirty = false // the outer circle mode was changed in the settings panel: look again at what is under the pointer
    let dotDirty = false
    let pressed = false
    let press = 1 // smoothed press factor (1 -> PRESS_SCALE)
    let isGliding = false
    let checkAt = 0 // ticker time of the last "is the target still under the pointer?" check
    let rejEl: Element | null = null, rejAt = 0 // a big element that was just checked and is not wrapped: do not measure it again every frame

    // Cached DOM lookups: re-query at most every `ttl` ms instead of every frame
    const qc = new Map<string, { el: Element | null; t: number }>()
    const q = <T extends Element>(sel: string, ttl = 800): T | null => {
      const hit = qc.get(sel)
      const now = performance.now()
      if (hit && now - hit.t < ttl && (!hit.el || hit.el.isConnected)) return hit.el as T | null
      const el = document.querySelector<T>(sel)
      qc.set(sel, { el, t: now })
      return el
    }

    /* ── what the pointer is over ──
       The section boxes are measured only when the page moved (scroll / resize) or every quarter second,
       never on every mouse event. Testing the pointer against those saved boxes costs nothing. */
    const zone = { viewer: false, work: false, skills: false, lineX: null as number | null }
    const zr = { viewer: false, work: null as DOMRect | null, skills: null as DOMRect | null, line: null as DOMRect | null }
    let zoneDirty = true
    let zoneAt = 0
    const inside = (b: DOMRect, pad = 0) => ptr.x >= b.left - pad && ptr.x <= b.right + pad && ptr.y >= b.top - pad && ptr.y <= b.bottom + pad
    const measureZone = () => {
      zr.viewer = !!q('[data-project-viewer-open="true"]', 120)
      zr.work = q<HTMLElement>('#work')?.getBoundingClientRect() ?? null
      zr.skills = !zr.viewer ? q<HTMLElement>('[data-skills-section], #skills, [data-step="skills"]')?.getBoundingClientRect() ?? null : null
      zr.line = !zr.viewer ? q<HTMLElement>('[data-cursor-line]')?.getBoundingClientRect() ?? null : null
    }
    const refreshZone = () => {
      zone.viewer = zr.viewer
      zone.work = !!zr.work && inside(zr.work)
      zone.skills = !zr.viewer && !!zr.skills && inside(zr.skills, 20)
      zone.lineX = null
      if (!zr.viewer && !zone.work && zr.line) {
        const lb = zr.line
        if (ptr.y >= lb.top - 16 && ptr.y <= lb.bottom + 16) zone.lineX = lb.left + lb.width / 2
      }
    }

    // The system cursor is hidden only while the custom one is really on screen, so there is never a moment with no cursor at all
    const show = (on: boolean) => {
      shown = on
      if (!on) {
        lensTextActive = false
        setMembraneCollapsed(false, true)
      }
      if (lens.current) lens.current.style.opacity = on && lensTextActive && !membraneCollapsed ? '1' : '0'
      r.style.opacity = on ? '1' : '0'
      d.style.opacity = on ? '1' : '0'
      root.classList.toggle('has-cursor', on)
    }

    const textAtPointer = (target: Element | null) => {
      if (!target || target.closest('a, button, [role="button"], input, textarea, select, [contenteditable="true"]')) {
        return false
      }

      const textBlocks = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dt, dd'
      let scope: Element | null = target
      while (scope && scope !== document.body) {
        const hasDirectText = Array.from(scope.childNodes).some(
          (node) => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim(),
        )
        const isTextBlock = scope.matches(textBlocks)
        if (hasDirectText || isTextBlock) {
          const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
          let node: Node | null
          while ((node = walker.nextNode())) {
            if (!node.textContent?.trim()) continue
            const range = document.createRange()
            range.selectNodeContents(node)
            const isHit = Array.from(range.getClientRects()).some(
              (rect) =>
                ptr.x >= rect.left &&
                ptr.x <= rect.right &&
                ptr.y >= rect.top &&
                ptr.y <= rect.bottom,
            )
            range.detach()
            if (isHit) return true
          }
          if (isTextBlock) return false
        }
        if (scope.matches('section, article, main')) return false
        scope = scope.parentElement
      }
      return false
    }

    const refreshLens = (target: Element | null) => {
      lensTextActive = textAtPointer(target)
      if (lens.current) lens.current.style.opacity = shown && lensTextActive && !membraneCollapsed ? '1' : '0'
    }

    /* ── lock / release ── */
    const lock = (el: HTMLElement) => {
      window.clearTimeout(timer); timer = 0 // hovering a target cancels any pending return
      if (locked === el) return
      locked = el
      const isExpCard = el.hasAttribute('data-experience-card')
      const cs = getComputedStyle(el)
      const b = el.getBoundingClientRect()
      const raw = cs.borderTopLeftRadius
      const px = raw.endsWith('%') ? (parseFloat(raw) / 100) * Math.min(b.width, b.height) : parseFloat(raw) || 0
      lockedRadius = isExpCard ? px : Math.max(px + PAD, 10)
      r.classList.remove('is-grow')
      r.classList.add('is-locked')
      r.classList.toggle('is-card-locked', isExpCard)
    }
    const release = () => {
      timer = 0
      if (!locked) return
      locked = null
      r.classList.remove('is-locked', 'is-card-locked')
      r.classList.toggle('is-grow', grow)
    }
    const scheduleRelease = () => {
      if (locked && !timer) {
        const isExpCard = locked.hasAttribute('data-experience-card')
        timer = window.setTimeout(release, isExpCard ? 40 : GRACE_MS)
      }
    }
    /** Small controls are wrapped by the ring. Anything big (except experience cards) would give a huge ring, so it is skipped. */
    const wrappable = (el: HTMLElement) => {
      if (el.hasAttribute('data-experience-card')) return true
      if (el === rejEl && performance.now() - rejAt < 500) return false
      const b = el.getBoundingClientRect()
      const ok = b.width <= MAX_WRAP_W && b.height <= MAX_WRAP_H
      if (!ok) { rejEl = el; rejAt = performance.now() }
      return ok
    }
    const gliding = () =>
      isGliding || root.hasAttribute('data-nav-gliding') || root.hasAttribute('data-nav-highlight-dragging')

    /* ── magnetic pull (elements with [data-magnetic]) ── */
    /* Invisible walls between neighbouring top-bar buttons, so their magnetic pull never moves one into another:
       - Theme | Options (side by side): Theme never pulls right, Options never pulls left;
         while the list is open Options also never pulls down into it.
       - the Options list (stacked): a row never pulls up into the one above it, nor down into the one below it.
       Everything else (away from the neighbour, the free axis) stays free. */
    type Wall = { left?: boolean; right?: boolean; up?: boolean; down?: boolean }
    const wallOf = (el: HTMLElement): Wall | null => {
      const row = el.parentElement
      if (!row) return null
      if (row.classList.contains('header-toggle-pair') && row.childElementCount > 1) {
        const first = row.firstElementChild === el
        const last = row.lastElementChild === el
        const w: Wall = { right: first, left: last, down: last && el.getAttribute('aria-expanded') === 'true' }
        return w.right || w.left ? w : null
      }
      if (row.classList.contains('hcx-item')) return { up: true, down: !!row.nextElementSibling }
      return null
    }
    const releaseMagnet = (el: HTMLElement) => {
      magX = magY = null
      // a walled button settles without the elastic overshoot, which would swing it across the wall
      const walled = !!wallOf(el)
      gsap.to(el, { x: 0, y: 0, scale: 1, duration: walled ? 0.6 : 0.9, ease: walled ? 'power3.out' : 'elastic.out(1,0.35)', overwrite: 'auto' })
    }
    const updateMagnet = () => {
      if (gliding()) {
        if (magnet) { releaseMagnet(magnet); magnet = null }
        return
      }
      const el = lastTarget?.closest<HTMLElement>('[data-magnetic]') ?? null
      if (el !== magnet) {
        if (magnet) releaseMagnet(magnet)
        magnet = el
        if (magnet) {
          gsap.killTweensOf(magnet, 'x,y')
          gsap.to(magnet, { scale: 1.04, duration: 0.4, ease: 'power3.out' })
          // quickTo re-uses one tween instead of creating a new one on every mouse move
          magX = gsap.quickTo(magnet, 'x', { duration: 0.5, ease: 'power3.out' })
          magY = gsap.quickTo(magnet, 'y', { duration: 0.5, ease: 'power3.out' })
        }
      }
      if (magnet && magX && magY) {
        const b = magnet.getBoundingClientRect()
        const cx = b.left + b.width / 2 - Number(gsap.getProperty(magnet, 'x'))
        const cy = b.top + b.height / 2 - Number(gsap.getProperty(magnet, 'y'))
        let dx = (ptr.x - cx) * 0.3
        let dy = (ptr.y - cy) * 0.3
        const wall = wallOf(magnet)
        if (wall) {
          if (wall.right) dx = Math.min(0, dx) // may not move toward the button on its right
          if (wall.left) dx = Math.max(0, dx) // may not move toward the button on its left
          if (wall.down) dy = Math.min(0, dy) // may not move toward the button below it
          if (wall.up) dy = Math.max(0, dy) // may not move toward the button above it
        }
        magX(dx)
        magY(dy)
      }
    }

    const setGrow = (on: boolean) => {
      if (on === grow) return
      grow = on
      if (on) growSince = gsap.ticker.time // restart the delay for every new card
      if (!locked) r.classList.toggle('is-grow', on)
    }

    const evaluate = (t: Element | null) => {
      if (gliding()) {
        if (locked) release()
        setGrow(false)
        return
      }
      // Outer circle "Max" mode: the circle is never collapsed, whatever is under the pointer
      const collapse = getCursorMode() !== 'max' && !!t?.closest(COLLAPSE) && !t?.closest(PRESERVE_CURSOR)
      if (collapse !== membraneCollapsed) {
        eng.anchor(ptr.x, ptr.y)
        r.style.transform = `translate3d(${ptr.x}px, ${ptr.y}px, 0)`
        setMembraneCollapsed(collapse)
      }
      if (collapse) {
        if (locked) release()
        setGrow(false)
        return
      }
      const el = t?.closest<HTMLElement>(OUTLINE) ?? null
      // Buttons / links are wrapped by the ring. Big cards ([data-cursor]) are skipped here and only make the ring grow.
      if (el && !el.matches(GROW)) {
        if (el === locked) { window.clearTimeout(timer); timer = 0; setGrow(false); return }
        if (wrappable(el)) { lock(el); setGrow(false); return }
      }
      scheduleRelease() // not over a target: start the grace window (only if the ring is wrapping something)
      setGrow(!!t?.closest(GROW))
    }

    /* ── glide (navigation blur) ── */
    const onGlideStart = () => {
      isGliding = true
      release()
      if (membraneCollapsed) eng.anchor(ptr.x, ptr.y)
      setMembraneCollapsed(false)
      if (lens.current) lens.current.style.opacity = '0'
      if (magnet) { releaseMagnet(magnet); magnet = null }
      setGrow(false)
      r.classList.remove('is-grow')
    }
    const onGlideEnd = () => {
      isGliding = false
      zoneDirty = true
      // Re-evaluate what is under the cursor once the target section is reached and the blur is gone
      lastTarget = document.elementFromPoint(ptr.x, ptr.y)
      refreshLens(lastTarget)
      evaluate(lastTarget)
    }

    /* ── events (they only note what happened; all the work is done once per frame in tick) ── */
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (shown) show(false)
        return
      }
      hasMouse = true
      if (!desktop) {
        if (shown) show(false)
        return
      }
      ptr.x = e.clientX; ptr.y = e.clientY
      if (!shown) { eng.reset(ptr.x, ptr.y); show(true) } // first move: appear at the pointer, no fly-in
      lastTarget = e.target as Element | null
      dotDirty = true
      moved = true
    }
    // When the page scrolls under a still pointer, no pointer event fires: re-test what is under it.
    const scrollEval = () => {
      zoneDirty = true
      if (gliding() || scrollRaf || !shown || !hasMouse || isMobile()) return
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0
        lastTarget = document.elementFromPoint(ptr.x, ptr.y)
        refreshLens(lastTarget)
        evaluate(lastTarget)
      })
    }
    const onScroll = throttle(scrollEval, 60)
    const onResize = () => {
      calcDesktop()
      zoneDirty = true
      const active = hasMouse && !isMobile()
      if (!active && shown) {
        show(false)
        release()
        if (magnet) { releaseMagnet(magnet); magnet = null }
      }
    }
    const onDown = (e: PointerEvent) => { if (e.pointerType !== 'touch' && e.button === 0) pressed = true }
    const onUp = () => { pressed = false }
    const onLeaveDoc = () => {
      show(false)
      pressed = false
      window.clearTimeout(timer); release()
      if (magnet) { releaseMagnet(magnet); magnet = null }
    }
    const onModeChange = () => { modeDirty = true }

    /* ── the ring: one loop, once per frame ── */
    const tick = (time: number, dtMs: number) => {
      if (!shown) return
      if (locked && !locked.isConnected) release() // element removed from the page
      const dt = Math.min(dtMs / 1000, 0.05)

      // The dot is always exactly on the pointer (written once per frame, however many mouse events came in)
      if (dotDirty) {
        dotDirty = false
        const position = `translate3d(${ptr.x}px, ${ptr.y}px, 0)`
        d.style.transform = position
        if (lens.current) lens.current.style.transform = position
        if (membraneCollapsed) r.style.transform = position
      }

      // A different outer circle mode was picked: the circle must expand or contract right away, not on the next mouse move
      if (modeDirty) {
        modeDirty = false
        evaluate(lastTarget)
      }

      if (moved) {
        moved = false
        refreshLens(lastTarget)
        updateMagnet()
        evaluate(lastTarget)
      }

      // A few times a second, look again at what is really under the (still) pointer. Pages change under a resting mouse
      // (a panel fades out, a section slides away, a button disappears) and no mouse event tells us. Without this the ring
      // could stay wrapped around something that is gone, as an empty outline.
      if (time - checkAt > RECHECK_EVERY) {
        checkAt = time
        if (!gliding()) {
          if (locked && !isAlive(locked)) {
            release()
            setGrow(false)
          } else {
            const t = document.elementFromPoint(ptr.x, ptr.y)
            if (t !== lastTarget) {
              lastTarget = t
              refreshLens(t)
              updateMagnet()
              evaluate(t)
            }
          }
        }
      }

      if (zoneDirty || time - zoneAt > 0.25) {
        zoneDirty = false
        zoneAt = time
        measureZone()
      }
      refreshZone()

      const glidingNow = gliding()
      let tx = ptr.x, ty = ptr.y, tw = BASE, th = BASE, tr = BASE / 2
      let linePull = false

      if (glidingNow) {
        // While the page glides and blurs, the cursor is a calm, non-interactive ring
        if (locked) release()
        if (magnet) { releaseMagnet(magnet); magnet = null }
        setGrow(false)
      } else if (locked) {
        const b = locked.getBoundingClientRect() // live rect: follows magnet pull, tilt and scrolling
        const pad = locked.hasAttribute('data-experience-card') ? 0 : PAD
        tx = b.left + b.width / 2; ty = b.top + b.height / 2
        tw = b.width + pad * 2; th = b.height + pad * 2
        tr = lockedRadius
      } else {
        tw = th = grow ? GROW_SIZE : BASE
        tr = tw / 2
        // Near the timeline's division line the ring is gently pulled onto it
        if (zone.lineX !== null) {
          const dx = ptr.x - zone.lineX
          const absDx = Math.abs(dx)
          const PROXIMITY = 80
          if (absDx < PROXIMITY) {
            linePull = true
            tx = ptr.x - dx * Math.pow(1 - absDx / PROXIMITY, 1.35) * 0.9
          }
        }
      }

      const isCardLocked = !!locked && locked.hasAttribute('data-experience-card')
      const isButtonLocked = !!locked && !isCardLocked
      const skills = !glidingNow && zone.skills
      const sm = glidingNow ? 1 : skills ? 0.6 : isCardLocked ? 0.35 : 1 // slower in the skills section / when morphing into a card border

      press += ((pressed && !glidingNow ? PRESS_SCALE : 1) - press) * (1 - Math.exp(-dt * 22 * (reduced ? 8 : 1)))

      // "Click" hint over cards: fast press-in, springy release. Applied after smoothing so it stays quick and crisp.
      let tap = 1
      if (!glidingNow && grow && !locked && !reduced) {
        const e = time - growSince - HINT_DELAY
        if (e >= 0) {
          const p = e % HINT_EVERY
          if (p < TAP_DUR) {
            if (p < TAP_DOWN) {
              const k = p / TAP_DOWN
              tap = 1 - TAP_DEPTH * (1 - Math.pow(1 - k, 3)) // fast ease-out down
            } else {
              const k = (p - TAP_DOWN) / (TAP_DUR - TAP_DOWN)
              const c1 = 1.7, c3 = c1 + 1
              const back = 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2) // springy overshoot
              tap = 1 - TAP_DEPTH + TAP_DEPTH * back
            }
          }
        }
      }

      /* How the droplet should behave right now */
      I.px = ptr.x; I.py = ptr.y
      I.tx = tx; I.ty = ty; I.tw = tw; I.th = th; I.tr = tr
      I.f = tap * press
      // Reduced motion always follows instantly. "Efficiency" mode uses the same physics-free follow, at a calmer rate.
      I.snap = reduced ? 96 : getCursorMode() === 'efficiency' ? EFFICIENCY_FOLLOW : 0
      if (glidingNow) {
        // calm, rigid, quick
        I.kb = 630; I.kw = 0; I.cb = 50; I.dead = false; I.sw = 25; I.sz = 1; I.lq = 0; I.contact = false
      } else if (isButtonLocked) {
        // wraps a button: a crisp outline that snaps on with a tiny liquid settle. The dot never deforms it (contact off),
        // otherwise a pointer near the edge of the button would pinch bumps and sharp tails into the outline.
        I.kb = 1300; I.kw = 0; I.cb = 61; I.dead = false; I.sw = 32; I.sz = 0.9; I.lq = 0.12; I.contact = false
      } else if (isCardLocked) {
        // slowly morphs into the card's border
        I.kb = 58; I.kw = 0; I.cb = 15; I.dead = false; I.sw = 7.6; I.sz = 1; I.lq = 0; I.contact = false
      } else if (linePull) {
        I.kb = 630; I.kw = 0; I.cb = 45; I.dead = false; I.sw = 22; I.sz = 0.8; I.lq = 0.5; I.contact = false
      } else {
        // free droplet: the dot floats inside it, and drags it once it touches the skin
        const s2 = skills ? sm * sm : 1
        I.kb = 1500 * s2; I.kw = 150 * s2; I.cb = 42 * (skills ? sm : 1)
        I.dead = true; I.sw = 22 * sm; I.sz = 0.7; I.lq = 1; I.contact = true
      }

      const flags = eng.update(dt, I)
      // Position: transform only (compositor), written only when the droplet actually moved
      if (flags & 1 && !membraneCollapsed) {
        r.style.transform = `translate3d(${eng.out.x.toFixed(2)}px, ${eng.out.y.toFixed(2)}px, 0)`
      }
      // Outline: rewritten only when the shape actually changed (a still or gliding droplet costs nothing)
      if (flags & 2) rp.setAttribute('d', eng.path())
    }
    gsap.ticker.add(tick)

    const offMode = subscribeCursorMode(onModeChange)
    window.addEventListener('nav-glide-start', onGlideStart)
    window.addEventListener('nav-glide-end', onGlideEnd)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    window.addEventListener('pointercancel', onUp, { passive: true })
    window.addEventListener('blur', onUp)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    mqHover.addEventListener('change', calcDesktop)
    mqAny.addEventListener('change', calcDesktop)
    root.addEventListener('pointerleave', onLeaveDoc)
    return () => {
      gsap.ticker.remove(tick)
      offMode()
      window.clearTimeout(timer)
      cancelAnimationFrame(scrollRaf)
      window.removeEventListener('nav-glide-start', onGlideStart)
      window.removeEventListener('nav-glide-end', onGlideEnd)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('blur', onUp)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      mqHover.removeEventListener('change', calcDesktop)
      mqAny.removeEventListener('change', calcDesktop)
      root.removeEventListener('pointerleave', onLeaveDoc)
      root.classList.remove('has-cursor')
      r.classList.remove('is-grow', 'is-locked', 'is-card-locked')
      show(false)
      if (magnet) {
        releaseMagnet(magnet)
        magnet = null
      }
      document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
        gsap.to(el, { x: 0, y: 0, scale: 1, duration: 0.3, overwrite: 'auto' })
      })
    }
  }, [enabled, lite])

  // Rendered straight into <body>: no parent with a transform / filter can ever move or hide the cursor
  return createPortal(
    <>
      <style>{CURSOR_CSS}</style>
      <div ref={lens} className="pc-lens" aria-hidden="true" />
      <svg ref={ring} className="pc-ring" aria-hidden="true" width="1" height="1" style={lite ? { ...RING_STYLE, display: 'none' } : RING_STYLE}>
        <path ref={ringPath} d="" transform="scale(1)" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="1" />
      </svg>
      <div ref={dot} className="pc-dot" aria-hidden="true" style={lite ? { ...DOT_STYLE, display: 'none' } : DOT_STYLE}>
        <i className="pc-dot-i" style={DOT_INNER_STYLE} />
      </div>
    </>,
    document.body,
  )
}
